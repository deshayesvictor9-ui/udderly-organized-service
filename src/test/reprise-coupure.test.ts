// @vitest-environment node
// Rapport ou conseil complété après une coupure, et délai réseau compté sur le silence et non sur la durée totale.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const q: Record<string, unknown> = {};
    q["middleware"] = () => q;
    q["inputValidator"] = () => q;
    q["handler"] = (h: unknown) => h;
    return q;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/stock-camion.server", () => ({ envoiDejaTraite: async () => false, suivreIntervention: vi.fn() }));
vi.mock("@/lib/a-redonner.server", () => ({ synchroniserEmprunts: async () => true }));
vi.mock("@/lib/suppressions.server", () => ({ retirerPhotos: vi.fn() }));
vi.mock("@/lib/a-faire.server", () => ({ accesAFaire: async () => ({ concessionId: "c", ecriture: true }) }));

import { creerConseil, type SaisieConseil } from "@/lib/conseil.server";
import { enregistrerIntervention } from "@/lib/interventions.functions";
import { bornerFetch } from "@/lib/reseau-borne";
import { reporterAjout, type AjoutEnAttente, type SaisieEditable } from "@/lib/traite";

afterEach(() => vi.useRealTimers());

const enregistree: SaisieEditable = {
  equipementIds: ["r1"], autre: false, autreLibelle: "", type: "depannage", date: "2026-12-29", heures: "1", minutes: "0",
  compteRendu: "Pulsateur changé", remarques: "", visite: null, heureDebut: "", heureFin: "", astreinte: false,
  pieces: [{ reference: "ABC", designation: "Joint", quantite: 1, aRecommander: false, equipementId: "r1" }], photosGardees: [], clientPresent: true,
};
const ajout = (plus: Partial<AjoutEnAttente> = {}): AjoutEnAttente => {
  const { type: _type, photosGardees: _photos, ...base } = enregistree;
  return { ...base, ...plus };
};

describe("Rapport complété après une coupure", () => {
  it("ajoute le texte et les pièces sans rien retirer de ce qui est enregistré", () => {
    const { saisie, reportes } = reporterAjout(enregistree, ajout({ compteRendu: "Vérin à surveiller", pieces: [{ reference: "DEF", designation: "Vanne", quantite: 2, aRecommander: true }] }));
    expect(saisie.compteRendu).toBe("Pulsateur changé\nVérin à surveiller");
    expect(saisie.pieces.map((p) => p.reference)).toEqual(["ABC", "DEF"]);
    expect(reportes).toEqual(["compte-rendu", "pièces"]);
    expect(reporterAjout(enregistree, ajout({ compteRendu: "Pulsateur changé\nEt le filtre" })).saisie.compteRendu).toBe("Pulsateur changé\nEt le filtre");
    expect(reporterAjout(enregistree, ajout()).reportes).toEqual([]);
  });

  const envoi = { creation: { p_request_id: "envoi", p_parts: [] }, suite: {}, pieces: [], emprunts: [] };
  const appeler = (supabase: unknown) => (enregistrerIntervention as unknown as (x: unknown) => Promise<Record<string, unknown>>)({ data: envoi, context: { userId: "tech", supabase } });
  const refus = (details?: string) => ({ data: null, error: { message: "RAPPORT_MODIFIE : déjà enregistré", details } });

  it("désigne le rapport déjà enregistré, d'après la base ou par l'identifiant d'envoi", async () => {
    const avecDetail = { rpc: async () => refus(JSON.stringify({ statut: "deja_enregistre", id: "rapport-1" })) };
    expect(await appeler(avecDetail)).toMatchObject({ ok: false, dejaEnregistre: "rapport-1" });
    // Script SQL pas encore relancé : pas de détail, le rapport est relu.
    const lecture = { select: () => lecture, eq: () => lecture, maybeSingle: async () => ({ data: { id: "rapport-2" }, error: null }) };
    expect(await appeler({ rpc: async () => refus(), from: () => lecture })).toMatchObject({ ok: false, dejaEnregistre: "rapport-2" });
  });
});

describe("Conseil de performance complété après une coupure", () => {
  const conseil: SaisieConseil = { demande: "d", fermeId: "f", equipementIds: ["r1"], autre: false, autreLibelle: "", date: "2026-12-29", dureeMinutes: 45, conseils: "Revoir le programme", technicien: "Dorian", photos: [] };
  const fiche = { id: "conseil-1", tech_id: "u", tech_name: "Dorian", date: "2026-12-29", type: "conseil_performance", duration_minutes: 45, problem_description: "Revoir le programme", photo_urls: [], ferme_id: "f", equipement_id: "r1", equipement_ids: ["r1"], other_equipment_label: null };
  const base = () => {
    const inserer = vi.fn();
    const table = (nom: string) => {
      const reponse = { profiles: { acces_onglet_conseil: null, peut_creer_conseil: true }, user_roles: { role: "tech" }, interventions: fiche }[nom];
      const q = { select: () => q, eq: () => q, insert: inserer, maybeSingle: async () => ({ data: reponse, error: null }) };
      return q;
    };
    return { inserer, supabase: { from: table, rpc: async () => ({ data: false, error: null }) } as never };
  };

  it("renvoi identique : « enregistré », sans seconde fiche", async () => {
    const { supabase, inserer } = base();
    expect(await creerConseil(supabase, "u", conseil)).toEqual({ ok: true, id: "conseil-1" });
    expect(inserer).not.toHaveBeenCalled();
  });

  it("renvoi complété : jamais un faux « enregistré », la fiche existante est désignée", async () => {
    const { supabase } = base();
    expect(await creerConseil(supabase, "u", { ...conseil, conseils: "Revoir le programme\nEt la détection" })).toMatchObject({ ok: false, dejaEnregistre: "conseil-1" });
  });
});

describe("Délai réseau compté sur le silence", () => {
  /** Réponse dont un paquet arrive toutes les `intervalle` ms, `paquets` fois, puis se termine (ou reste muette). */
  const serveur = (intervalle: number, paquets: number, termine = true) =>
    (async () =>
      new Response(
        new ReadableStream({
          start(c) {
            let envoyes = 0;
            const suite = () => {
              if (envoyes === paquets) {
                if (termine) c.close();
                return;
              }
              setTimeout(() => {
                envoyes++;
                c.enqueue(new TextEncoder().encode("x"));
                suite();
              }, intervalle);
            };
            suite();
          },
        }),
      )) as unknown as typeof fetch;

  async function lancer(faux: typeof fetch, avance: number) {
    vi.useFakeTimers();
    const resultat = bornerFetch(faux)("https://exemple.test").then((r) => r.text(), (e: Error) => e.name);
    await vi.advanceTimersByTimeAsync(avance);
    return resultat;
  }

  it("laisse finir un chargement lent mais vivant, au-delà de 10 secondes", async () => {
    expect(await lancer(serveur(8_000, 5), 41_000)).toBe("xxxxx");
  });
  it("coupe après 10 secondes sans rien recevoir", async () => {
    expect(await lancer(serveur(8_000, 2, false), 27_000)).toBe("TimeoutError");
  });
  it("coupe au plafond de 90 secondes même si des paquets arrivent encore", async () => {
    expect(await lancer(serveur(8_000, 100), 90_000)).toBe("TimeoutError");
  });
});


it("reprend le trajet ajouté après une coupure, sans toucher au temps sur place", () => {
  const { saisie } = reporterAjout(enregistree, ajout({ astreinte: true, trajetMinutes: 30 }));
  expect(saisie.trajetMinutes).toBe(30);
  expect(saisie.heures).toBe("1");
  expect(saisie.minutes).toBe("0");
});
