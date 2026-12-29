import { beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({
  appels: [] as { rpc: string; args: Record<string, unknown> }[],
  ecrits: [] as { table: string; valeurs: unknown }[],
  usage: new Map<string, number>(),
  quota: 20 as number | null,
  envoiMail: true,
  prefixe: "duval-services/",
  cas: [] as unknown[],
}));

// Requête chaînée minimale : chaque filtre est accepté, le résultat dépend de la table.
function requete(table: string, resultat: () => unknown) {
  const q: Record<string, unknown> = {};
  for (const f of ["select", "eq", "order", "limit", "range", "delete"]) q[f] = () => q;
  for (const f of ["insert", "update", "upsert"]) q[f] = (valeurs: unknown) => (etat.ecrits.push({ table, valeurs }), q);
  const fin = async () => ({ data: resultat(), error: null, count: 0 });
  q["maybeSingle"] = fin;
  q["single"] = async () => ({ data: { id: "conversation-neuve" }, error: null });
  q["then"] = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => fin().then(ok, ko);
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) =>
      requete(table, () =>
        table === "concessions" ? { r2_prefix: etat.prefixe } : table === "concession_options" ? (etat.quota === null ? null : { envoi_mail_client: etat.envoiMail, quota_ia_jour: etat.quota }) : null,
      ),
    rpc: async (nom: string, args: Record<string, unknown>) => {
      etat.appels.push({ rpc: nom, args });
      // Même règle que la fonction de la base : compter seulement sous la limite.
      if (nom === "ia_consommer_question") {
        const cle = `${String(args["p_user"])}:${String(args["p_jour"])}`;
        const n = etat.usage.get(cle) ?? 0;
        if (n >= Number(args["p_limite"])) return { data: null, error: null };
        etat.usage.set(cle, n + 1);
        return { data: n + 1, error: null };
      }
      if (nom === "ia_rendre_question") {
        const cle = `${String(args["p_user"])}:${String(args["p_jour"])}`;
        etat.usage.set(cle, (etat.usage.get(cle) ?? 1) - 1);
      }
      return { data: nom === "ia_chercher_interventions" ? etat.cas : [], error: null };
    },
  },
}));

const brevo = vi.hoisted(() => vi.fn(async () => ({ ok: true as const })));
vi.mock("@/lib/rapport-mail.server", () => ({ envoyerParBrevo: brevo }));
// Les fonctions serveur sont réduites à leur traitement pour pouvoir les appeler directement.
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: () => ({}), client: () => ({}) }),
  createServerFn: () => {
    const chaine = { middleware: () => chaine, inputValidator: () => chaine, handler: (h: unknown) => h };
    return chaine;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { anonymiser, decouperPage, jourParis, messageAvecContexte, referencesNonVerifiees, sourcesCitees } from "@/lib/assistant-regles";
import { repondre, type Moteur } from "@/lib/assistant.server";
import { indexerPdf } from "@/lib/indexation.server";
import { enregistrerOptionsConcession } from "@/lib/options-concession.functions";
import { envoyerRapportMail } from "@/lib/rapport-mail.functions";

const A = "00000000-0000-0000-0000-00000000000a";

/** Client de l'appelant : sa concession, ses rôles, et les conversations que la base lui laisse voir. */
function appelant({ conversations = [] as string[], admin = false, superAdmin = false } = {}) {
  return {
    rpc: async (nom: string) => ({
      data:
        nom === "current_concession_id" ? A
        : nom === "etat_acces" ? { concession_id: A, role: admin ? "admin" : "tech", est_super_admin: superAdmin }
        : nom === "has_role" ? admin
        : superAdmin,
      error: null,
    }),
    from: (table: string) => {
      let id = "";
      const q = requete(table, () => (table === "ia_conversations" && conversations.includes(id) ? { id } : table === "ia_conversations" ? null : table === "interventions" ? { id: "i", ferme_id: "f", equipement_id: null } : table === "fermes" ? [{name:"GAEC du Pré",contact:"Jean Martin",address:"12 rue des Prés"}] : table === "profiles" ? [{full_name:"Victor Deshayes"}] : null));
      q["eq"] = (colonne: string, valeur: string) => {
        if (colonne === "id") id = valeur;
        return q;
      };
      return q;
    },
  } as never;
}

const moteur = () => ({ generer: vi.fn(async () => ({ ok: true as const, texte: "## 1. Diagnostic prioritaire\nContrôler le vérin [H1]", web: [] })), vectoriser: vi.fn(async () => null) }) satisfies Moteur;
const demande = { question: "Le bras ne monte plus", modele: null, conversationId: null };

beforeEach(() => {
  etat.appels = [];
  etat.ecrits = [];
  etat.usage = new Map();
  etat.quota = 20;
  etat.envoiMail = true;
  etat.cas = [];
  brevo.mockClear();
  vi.stubEnv("R2_ENDPOINT", "https://r2.example.com");
  vi.stubEnv("R2_BUCKET", "docs");
  vi.stubEnv("R2_ACCESS_KEY_ID", "a");
  vi.stubEnv("R2_SECRET_ACCESS_KEY", "b");
});

describe("assistant : cloisonnement par concession", () => {
  it("cherche uniquement dans la concession et le dossier que la base attribue à l'appelant", async () => {
    const r = await repondre(appelant(), "victor", demande, "cle", moteur());
    expect(r.ok).toBe(true);
    const recherches = etat.appels.filter((a) => a.rpc.startsWith("ia_chercher"));
    expect(recherches).toHaveLength(2);
    for (const a of recherches) expect(a.args["p_concession"]).toBe(A);
    expect(recherches.find((a) => a.rpc === "ia_chercher_documents")?.args["p_prefixe"]).toBe("duval-services/");
    const messages = etat.ecrits.find((e) => e.table === "ia_messages")?.valeurs as { concession_id: string; user_id: string }[];
    expect(messages.map((m) => [m.concession_id, m.user_id])).toEqual([[A, "victor"], [A, "victor"]]);
  });

  it("refuse la conversation d'un autre compte ou d'une autre concession, sans rien chercher ni compter", async () => {
    const ia = moteur();
    const r = await repondre(appelant({ conversations: ["la-mienne"] }), "victor", { ...demande, conversationId: "celle-du-voisin" }, "cle", ia);
    expect(r).toMatchObject({ ok: false });
    expect(etat.appels).toEqual([]);
    expect(ia.generer).not.toHaveBeenCalled();
  });

  it("ne transmet à l'IA ni le nom ni le téléphone de l'éleveur", async () => {
    etat.cas = [{ date_intervention: "2026-03-12", type_intervention: "depannage", modele: "VMS V300", generation: null, categorie: null, probleme: "Chez Fougeray (06 12 34 56 78) le bras bloque", travaux: "Vérin changé", remarques: "", pieces: [], ferme: "GAEC DU FOUGERAY" }];
    const ia = moteur();
    await repondre(appelant(), "victor", demande, "cle", ia);
    const [, , tours] = ia.generer.mock.calls[0] as unknown as [string, string, { texte: string }[]];
    const envoye = tours.map((t) => t.texte).join("\n");
    expect(envoye).toContain("Vérin changé");
    expect(envoye).not.toMatch(/fougeray/i);
    expect(envoye).not.toContain("06 12 34 56 78");
  });
});

describe("assistant : quota quotidien", () => {
  it("s'arrête à la limite réglée pour la concession", async () => {
    etat.quota = 2;
    const ia = moteur();
    expect((await repondre(appelant(), "victor", demande, "cle", ia)).ok).toBe(true);
    expect((await repondre(appelant(), "victor", demande, "cle", ia)).ok).toBe(true);
    const refus = await repondre(appelant(), "victor", demande, "cle", ia);
    expect(refus).toMatchObject({ ok: false, quota: { utilisees: 2, limite: 2 } });
    expect(ia.generer).toHaveBeenCalledTimes(2);
    // Le quota est personnel.
    expect((await repondre(appelant(), "aurelien", demande, "cle", ia)).ok).toBe(true);
  });

  it("vaut 20 par défaut", async () => {
    etat.quota = null;
    await repondre(appelant(), "victor", demande, "cle", moteur());
    expect(etat.appels.find((a) => a.rpc === "ia_consommer_question")?.args["p_limite"]).toBe(20);
  });

  it("rend la question quand l'IA ne répond pas", async () => {
    const ia = { generer: vi.fn(async () => ({ ok: false as const, erreur: "Gemini saturé" })), vectoriser: vi.fn(async () => null) };
    const r = await repondre(appelant(), "victor", demande, "cle", ia);
    expect(r).toMatchObject({ ok: false, quota: { utilisees: 0, limite: 20 } });
    expect(etat.usage.get(`victor:${jourParis()}`)).toBe(0);
  });

  it("change de jour à minuit, heure de Paris", () => {
    expect(jourParis(new Date("2026-12-28T22:59:00Z"))).toBe("2026-12-28");
    expect(jourParis(new Date("2026-12-28T23:00:00Z"))).toBe("2026-12-29");
  });
});

describe("indexation pour l'IA", () => {
  const ouvrir = vi.fn();
  const outils = { ouvrir, vectoriser: vi.fn(async () => null) };

  it("est réservée aux administrateurs", async () => {
    const r = await indexerPdf(appelant(), "tech", { cle: "duval-services/a.pdf", page: 1, forcer: false }, "cle", outils);
    expect(r).toEqual({ ok: false, erreur: "Réservé aux administrateurs." });
  });

  it("refuse un fichier hors du dossier de la concession", async () => {
    for (const cle of ["autre-concession/a.pdf", "duval-services/../autre/a.pdf"]) {
      const r = await indexerPdf(appelant({ admin: true }), "admin", { cle, page: 1, forcer: false }, "cle", outils);
      expect(r).toEqual({ ok: false, erreur: "Ce document n'est pas accessible." });
    }
    expect(ouvrir).not.toHaveBeenCalled();
    expect(etat.ecrits).toEqual([]);
  });
});

describe("réglages Super-Admin", () => {
  const appeler = <T>(fn: unknown, data: T, supabase: unknown) => (fn as (a: unknown) => Promise<{ ok: boolean; erreur?: string }>)({ data, context: { supabase, userId: "u" } });
  const rapport = { interventionId: "i", destinataire: "eleveur@exemple.fr", memoriser: false, rapport: {}, pdf: null, nomFichier: "r.pdf" };

  it("aucun e-mail client ne part quand le Super-Admin a coupé l'envoi", async () => {
    etat.envoiMail = false;
    const r = await appeler(envoyerRapportMail, rapport, appelant());
    expect(r).toMatchObject({ ok: false, erreur: expect.stringContaining("désactivé") });
    expect(brevo).not.toHaveBeenCalled();
  });

  it("un administrateur ne peut pas modifier ces réglages", async () => {
    const r = await appeler(enregistrerOptionsConcession, { envoiMail: false, quotaIa: 5 }, appelant({ admin: true }));
    expect(r).toEqual({ ok: false, erreur: "Réservé au Super-Admin." });
    expect(etat.ecrits).toEqual([]);
    expect((await appeler(enregistrerOptionsConcession, { envoiMail: false, quotaIa: 5 }, appelant({ superAdmin: true }))).ok).toBe(true);
    expect(etat.ecrits[0]?.valeurs).toMatchObject({ concession_id: A, envoi_mail_client: false, quota_ia_jour: 5 });
  });
});

describe("réponses fiables", () => {
  const passages = [{ chemin: "duval-services/V300/bras.pdf", nom: "Schéma bras", page: 4, contenu: "Vérin réf 92500001" }];
  const contexte = messageAvecContexte("bras ?", null, passages, []);

  it("ne liste comme sources que les repères réellement cités", () => {
    const s = sourcesCitees("Voir [D1] et [H3]. Purger le circuit [Général].", contexte, passages, [], []);
    expect(s.docs).toEqual([{ ref: "D1", chemin: "duval-services/V300/bras.pdf", nom: "Schéma bras", page: 4 }]);
    expect(s.cas).toEqual([]);
    expect(s.general).toBe(true);
  });

  it("signale une référence de pièce absente des sources", () => {
    expect(referencesNonVerifiees("Changer la 92500001 puis la 98765432.", contexte)).toEqual(["98765432"]);
  });

  it("garde le texte page par page en morceaux et ignore les pages sans texte", () => {
    expect(decouperPage("  12  ")).toEqual([]);
    const morceaux = decouperPage("Contrôler la pression du vérin. ".repeat(200));
    expect(morceaux.length).toBeGreaterThan(3);
    expect(morceaux.every((m) => m.length <= 1500)).toBe(true);
  });

  it("retire aussi les e-mails", () => {
    expect(anonymiser("écrire à jean@orange.fr", "EARL Martin")).toBe("écrire à [e-mail]");
  });
});

it("la question réellement envoyée au moteur est anonymisée", async () => {
  const ia = moteur();
  const r = await repondre(appelant(), "u", { ...demande, question: "Chez GAEC du Pré, Jean Martin, 12 rue des Prés, +33 (0)6 12 34 56 78, jean@example.fr : bras V300" }, "cle-test", ia);
  expect(r.ok).toBe(true);
  const tours = (ia.generer.mock.calls as unknown as [string, string, {texte:string}[]][])[0]?.[2] ?? [];
  const transmis = tours.map(t => t.texte).join(" ");
  expect(transmis).not.toMatch(/GAEC du Pré|Jean Martin|12 rue des Prés|jean@example.fr|612345678/);
  expect(transmis).toContain("bras V300");
});
