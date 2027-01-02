// Planning PDF importé : nettoyage de la réponse de l'IA et porte d'entrée du webhook.
import { afterEach, describe, expect, it, vi } from "vitest";
import { normaliserAnalyse, normaliserHeure, normaliserType, libelleRole, reperes } from "@/lib/planning-regles";

const etat = vi.hoisted(() => ({ lectures: [] as string[] }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => { etat.lectures.push(table); throw new Error("aucune lecture attendue"); } },
}));

const refs = {
  techniciens: reperes([{ id: "u-chris", nom: "Christophe Groult" }, { id: "u-leroy", nom: "Aurélien Leroy" }, { id: "u-desv", nom: "Aurélien Desvages" }], "T"),
  fermes: reperes([{ id: "f-bois", nom: "GAEC DU BOIS LACTE" }, { id: "f-gaec", nom: "GAEC DUPONT" }, { id: "f-earl", nom: "EARL DUPONT" }], "F"),
};
const bloc = (autre: Record<string, string> = {}) => ({ date: "2027-01-04", heureDebut: "8am", heureFin: "5:30pm", couleur: "", technicienNom: "Christophe", technicienId: "T1", titre: "Entretien du Bois Lacté", fermeId: "F1", type: "entretien", ...autre });
const analyser = (evenements: unknown[], autre: Record<string, unknown> = {}) => normaliserAnalyse({ semaineDebut: "2027-01-04", legende: [], bandeaux: [], evenements, ...autre }, refs);
const creneaux = (r: ReturnType<typeof analyser>) => (r.ok ? r.analyse.evenements : []);

afterEach(() => vi.unstubAllEnvs());

describe("heures 12 h → 24 h", () => {
  it("convertit les horaires AM/PM et les formes françaises", () => {
    expect(["8am", "5:30pm", "12pm", "12am", "11:45 AM", "8 h 30", "17h", "09:00"].map(normaliserHeure)).toEqual(["08:00", "17:30", "12:00", "00:00", "11:45", "08:30", "17:00", "09:00"]);
    expect(["", "25:00", "13pm", "midi", null].map(normaliserHeure)).toEqual([null, null, null, null, null]);
  });
});

describe("normalisation de la réponse de l'IA", () => {
  it("date, heures, technicien et ferme de la concession", () => {
    expect(creneaux(analyser([bloc()]))).toEqual([{ jour: "2027-01-04", heureDebut: "08:00", heureFin: "17:30", technicienId: "u-chris", technicienNom: "Christophe Groult", titre: "Entretien du Bois Lacté", fermeId: "f-bois", type: "entretien", couleur: null }]);
  });

  it("lit les en-têtes américains M/D et écarte ce qui sort de la semaine", () => {
    expect(creneaux(analyser([bloc({ date: "1/5" }), bloc({ date: "2027-01-12" })])).map((c) => c.jour)).toEqual(["2027-01-05"]);
  });

  it("retire les doublons mais garde les deux techniciens d'un binôme", () => {
    const r = analyser([bloc(), bloc(), bloc({ technicienId: "T2", technicienNom: "Aurélien Leroy" })]);
    expect(creneaux(r).map((c) => c.technicienId)).toEqual(["u-leroy", "u-chris"]);
  });

  it("ne rapproche rien d'inconnu ni d'ambigu", () => {
    const [c] = creneaux(analyser([bloc({ technicienId: "T9", technicienNom: "Aurélien", titre: "Contrat Dupont", fermeId: "F2" })]));
    expect(c).toMatchObject({ technicienId: null, technicienNom: "Aurélien", fermeId: null });
  });

  it("la couleur de la légende départage le technicien", () => {
    const r = analyser([bloc({ couleur: "#795548", technicienId: "T1" })], { legende: [{ technicienNom: "Aurélien Leroy", technicienId: "T2", couleur: "#795548" }], bandeaux: [{ couleur: "#795548", technicienNom: "", technicienId: "", role: "ASTREINTE + DEPANNAGE" }] });
    expect(creneaux(r)[0]).toMatchObject({ technicienId: "u-leroy", couleur: "#795548" });
    expect(r.ok && r.analyse.bandeaux).toEqual([{ technicienId: "u-leroy", technicienNom: "Aurélien Leroy", role: "ASTREINTE + DEPANNAGE", couleur: "#795548" }]);
    expect(libelleRole("ASTREINTE + DEPANNAGE")).toBe("Astreinte + Dépannage");
  });

  it("déduit le type du titre quand l'IA ne le dit pas", () => {
    expect(["Prépa MER Foresterie", "Récup pièces", "Dépannage X", "Réunion"].map((t) => normaliserType("autre", t))).toEqual(["prepa_mer", "recup", "depannage", "autre"]);
  });

  it("refuse un PDF sans créneau : la semaine déjà importée n'est pas vidée", () => {
    expect(analyser([])).toEqual({ ok: false, erreur: "vide" });
    expect(normaliserAnalyse({ evenements: [] }, refs)).toEqual({ ok: false, erreur: "semaine" });
  });
});

describe("webhook d'import", () => {
  const appel = async (entete?: string) => {
    const { repondreImportPlanning } = await import("@/lib/planning.server");
    return repondreImportPlanning(new Request("https://app.test/api/import-planning", { method: "POST", headers: entete ? { authorization: entete } : {}, body: "{}" }));
  };

  it("répond 401 sans jeton valide, avant toute lecture", async () => {
    expect((await appel("Bearer n-importe")).status).toBe(401); // jeton serveur absent
    vi.stubEnv("PLANNING_IMPORT_TOKEN", "jeton-de-test-non-reel");
    expect((await appel()).status).toBe(401);
    expect((await appel("Bearer autre")).status).toBe(401);
    expect((await appel("Bearer jeton-de-test-non-reel")).status).toBe(400); // jeton bon, corps incomplet
    expect(etat.lectures).toEqual([]);
  });
});
