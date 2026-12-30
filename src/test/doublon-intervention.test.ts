import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const q: any = {};
    q.middleware = () => q;
    q.inputValidator = () => q;
    q.handler = (h: unknown) => h;
    return q;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/interventions.server", () => ({ completerIntervention: async () => ({ ok: true }), poserDetailsPieces: async () => ({ ok: true }), nommerFermeAstreinte: vi.fn() }));
vi.mock("@/lib/stock-camion.server", () => ({ envoiDejaTraite: async () => false, suivreIntervention: vi.fn() }));
vi.mock("@/lib/a-redonner.server", () => ({ synchroniserEmprunts: async () => true }));
vi.mock("@/lib/suppressions.server", () => ({ retirerPhotos: vi.fn() }));

import { ficheIdentique, type FichePourDoublon, type SaisieDoublon } from "@/lib/traite";
import { verifierDoublonIntervention } from "@/lib/interventions.functions";

const saisie: SaisieDoublon = { demande: "nouvelle-demande", fermeId: "ferme-1", equipementIds: ["robot-1"], autre: false, date: "2026-12-30", type: "depannage", compteRendu: "La houlle vapeur" };
const fiche: FichePourDoublon = { id: "fiche-1", requestId: "ancienne-demande", fermeId: "ferme-1", equipementId: "robot-1", equipementIds: ["robot-1"], autreLibelle: "", date: "2026-12-30", type: "depannage", probleme: "La houlle vapeur\n\nClient présent durant l'intervention : Non", travaux: "" };

describe("Reconnaissance d'une fiche identique", () => {
  it("compare le contenu sans la réponse « Client présent » et ignore le renvoi de la même demande", () => {
    expect(ficheIdentique(fiche, saisie)).toBe(true);
    expect(ficheIdentique({ ...fiche, requestId: saisie.demande }, saisie)).toBe(false);
  });

  it("distingue une autre ferme, un autre robot, un autre type ou un autre texte", () => {
    expect(ficheIdentique({ ...fiche, fermeId: "ferme-2" }, saisie)).toBe(false);
    expect(ficheIdentique({ ...fiche, equipementId: "robot-2", equipementIds: ["robot-2"] }, saisie)).toBe(false);
    expect(ficheIdentique({ ...fiche, type: "preventif" }, saisie)).toBe(false);
    expect(ficheIdentique({ ...fiche, probleme: "Autre panne" }, saisie)).toBe(false);
  });

  it("reconnaît une fiche hors robot et ne la confond pas avec une fiche sur robot", () => {
    const horsRobot = { ...fiche, equipementId: null, equipementIds: [], autreLibelle: null };
    expect(ficheIdentique(horsRobot, { ...saisie, equipementIds: [], autre: true })).toBe(true);
    expect(ficheIdentique(horsRobot, saisie)).toBe(false);
  });
});

describe("Vérification serveur des doublons", () => {
  it("retourne la fiche correspondante, sans retenir le même identifiant d'envoi", async () => {
    const ligne = { id: "fiche-1", request_id: "ancienne-demande", tech_name: "Andy Viot", created_at: "2026-12-30T10:00:00Z", ferme_id: "ferme-1", equipement_id: "robot-1", equipement_ids: ["robot-1"], other_equipment_label: "", date: "2026-12-30", type: "depannage", problem_description: "La houlle vapeur", work_done: "" };
    const q: any = {
      select: () => q,
      eq: () => q,
      gte: () => q,
      order: () => q,
      limit: async () => ({ data: [ligne, { ...ligne, id: "meme-envoi", request_id: "nouvelle-demande" }], error: null }),
    };
    const appel = verifierDoublonIntervention as unknown as (x: unknown) => Promise<{ id: string; technicien: string } | null>;
    expect(await appel({ data: saisie, context: { supabase: { from: () => q } } })).toEqual({ id: "fiche-1", technicien: "Andy Viot" });
  });
});
