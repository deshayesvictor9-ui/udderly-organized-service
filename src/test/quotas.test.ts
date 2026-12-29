// @vitest-environment node
// Plafonds journaliers : 40 dictées par utilisateur, 50 mails de rapport par concession.
import { beforeEach, describe, expect, it, vi } from "vitest";

const base = vi.hoisted(() => ({
  compteurs: new Map<string, number>(),
  /** Code renvoyé par la base à la place du compteur ; vide : le script est en place. */
  erreur: "",
  appels: [] as string[],
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    // Même règle que les fonctions SQL (vérifiées à part dans quotas-sql.test.ts).
    rpc: async (nom: string, args: Record<string, unknown>) => {
      base.appels.push(nom);
      if (base.erreur) return { data: null, error: { code: base.erreur, message: "erreur simulée" } };
      const cle = `${nom.startsWith("dictee") ? String(args["p_user"]) : String(args["p_concession"])}:${String(args["p_jour"])}`;
      const n = base.compteurs.get(cle) ?? 0;
      if (nom.includes("rendre")) {
        base.compteurs.set(cle, Math.max(n - 1, 0));
        return { data: null, error: null };
      }
      if (n >= Number(args["p_limite"])) return { data: null, error: null };
      base.compteurs.set(cle, n + 1);
      return { data: n + 1, error: null };
    },
  },
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chaine = { middleware: () => chaine, inputValidator: () => chaine, handler: (h: unknown) => h };
    return chaine;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/acces-concession.server", () => ({ refusConcession: async () => null }));
vi.mock("@/lib/a-faire.server", () => ({ accesAFaire: async (s: { concession: string }) => ({ concessionId: s.concession, ecriture: true }) }));
vi.mock("@/lib/options-concession.server", () => ({ optionsDe: async () => ({ envoiMail: true }) }));
const gemini = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dictee.server", () => ({ analyserAvecGemini: gemini }));
const brevo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rapport-mail.server", () => ({ envoyerParBrevo: brevo }));

import { analyserDictee } from "@/lib/dictee";
import { analyserAudioIntervention } from "@/lib/dictee.functions";
import { LIMITE_DICTEE, PLAFOND_MAILS } from "@/lib/quotas";
import { envoyerRapportMail } from "@/lib/rapport-mail.functions";

type Reponse = { ok: boolean; erreur?: string };
const appeler = (fn: unknown, data: unknown, context: unknown) => (fn as (a: unknown) => Promise<Reponse>)({ data, context });

const dicter = (userId = "victor") => appeler(analyserAudioIntervention, { audio: "AAAA", mimeType: "audio/webm" }, { userId, supabase: {} });

function compte(concession: string) {
  const requete = (data: unknown) => {
    const q: Record<string, unknown> = {};
    for (const f of ["select", "eq"]) q[f] = () => q;
    q["maybeSingle"] = async () => ({ data, error: null });
    return q;
  };
  const lignes: Record<string, unknown> = {
    interventions: { id: "i", ferme_id: null, equipement_id: null, type: "depannage" },
    concessions: { secretary_email: "", name: "Concession" },
  };
  return { concession, from: (table: string) => requete(lignes[table] ?? null) };
}
const rapport = {
  concession: "Concession", date: "2026-12-29", type: "depannage", numeroVisite: null, technicien: "Victor", ferme: "Ferme", ville: "Ville",
  equipement: "Robot 1", dureeMinutes: null, probleme: "", travaux: "Essai", remarques: "", pieces: [],
};
const envoyer = (concession = "a") =>
  appeler(envoyerRapportMail, { interventionId: "i", destinataire: "eleveur@exemple.fr", memoriser: false, rapport, pdf: null, nomFichier: "r.pdf" }, { userId: "u", supabase: compte(concession) });

beforeEach(() => {
  base.compteurs.clear();
  base.erreur = "";
  base.appels.length = 0;
  gemini.mockReset().mockResolvedValue({
    ok: true,
    donnees: { type: "depannage", duration_minutes: 30, start_time: "", end_time: "", problem_description: "", work_done: "Pulsateur remplacé.", maintenance_remarks: "", parts: [] },
  });
  brevo.mockReset().mockResolvedValue({ ok: true });
});

describe("dictée vocale : 40 par jour et par utilisateur", () => {
  it("refuse la 41e sans appeler Gemini, sans toucher au compteur des collègues", async () => {
    for (let n = 0; n < 40; n++) expect((await dicter()).ok).toBe(true);
    expect(await dicter()).toEqual({ ok: false, erreur: LIMITE_DICTEE });
    expect(LIMITE_DICTEE).toBe("Limite journalière de dictée vocale atteinte (40/jour). Saisissez votre rapport au clavier.");
    expect(gemini).toHaveBeenCalledTimes(40);
    expect((await dicter("aurelien")).ok).toBe(true);
  });

  it("le technicien lit le message de limite, pas une erreur générique", async () => {
    // Lecture du fichier par le navigateur, absente de cet environnement de test.
    vi.stubGlobal("FileReader", class {
      result = "data:audio/webm;base64,AAAA";
      onload: (() => void) | null = null;
      readAsDataURL() {
        queueMicrotask(() => this.onload?.());
      }
    });
    const audio = new Blob([new Uint8Array(2048)], { type: "audio/webm" });
    await expect(analyserDictee(audio, async () => ({ ok: false, erreur: LIMITE_DICTEE }))).rejects.toThrow(LIMITE_DICTEE);
    vi.unstubAllGlobals();
  });

  it("rend l'appel quand Gemini échoue", async () => {
    gemini.mockResolvedValue({ ok: false, erreur: "ia_saturee" });
    expect(await dicter()).toEqual({ ok: false, erreur: "ia_saturee" });
    gemini.mockRejectedValue(new Error("coupure"));
    await expect(dicter()).rejects.toThrow("coupure");
    expect([...base.compteurs.values()]).toEqual([0]);
  });
});

describe("mails de rapport : 50 par jour et par concession", () => {
  it("refuse le 51e sans appeler Brevo, sans toucher au compteur des autres concessions", async () => {
    for (let n = 0; n < 50; n++) expect((await envoyer()).ok).toBe(true);
    expect(await envoyer()).toEqual({ ok: false, erreur: PLAFOND_MAILS });
    expect(PLAFOND_MAILS).toBe("Plafond journalier d'envoi de rapports atteint (50/jour) pour votre concession. Réessayez demain.");
    expect(brevo).toHaveBeenCalledTimes(50);
    expect((await envoyer("b")).ok).toBe(true);
  });

  it("rend l'envoi quand Brevo échoue", async () => {
    brevo.mockResolvedValue({ ok: false, erreur: "Brevo indisponible" });
    expect(await envoyer()).toEqual({ ok: false, erreur: "Brevo indisponible" });
    brevo.mockRejectedValue(new Error("coupure"));
    expect((await envoyer()).ok).toBe(false);
    expect([...base.compteurs.values()]).toEqual([0]);
  });
});

describe("compteur illisible", () => {
  it.each(["PGRST202", "42883"])("laisse passer tant que le script n'est pas lancé (%s)", async (code) => {
    base.erreur = code;
    expect((await dicter()).ok).toBe(true);
    expect((await envoyer()).ok).toBe(true);
    // Rien à rendre quand rien n'a été compté, même si le service échoue.
    gemini.mockResolvedValue({ ok: false, erreur: "ia_indisponible" });
    brevo.mockResolvedValue({ ok: false, erreur: "Brevo indisponible" });
    await dicter();
    await envoyer();
    expect(base.appels.filter((n) => n.includes("rendre"))).toEqual([]);
  });

  it("n'appelle aucun service payant sur une autre erreur de la base", async () => {
    base.erreur = "57014";
    expect(await dicter()).toEqual({ ok: false, erreur: "ia_indisponible" });
    expect((await envoyer()).ok).toBe(false);
    expect(gemini).not.toHaveBeenCalled();
    expect(brevo).not.toHaveBeenCalled();
  });
});
