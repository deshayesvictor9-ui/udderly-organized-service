import { describe, expect, it } from "vitest";
import { octetsRapportPdf } from "@/lib/rapport-pdf";
import { aRecommander, champsDepuisDictee, donneesRapport, filtrerLignes, textePieces, type Intervention, type LigneSecretariat, formatDate, formatTemps, idEquipementDepuisScan, pannesRecurrentes, urlEquipement } from "@/lib/traite";

describe("affichage secrétariat", () => {
  it("affiche la durée pour un dépannage", () => {
    expect(formatTemps({ type: "depannage", dureeMinutes: 95 })).toBe("1 h 35");
    expect(formatTemps({ type: "depannage", dureeMinutes: 45 })).toBe("45 min");
  });

  it('affiche "Préventif" pour une maintenance préventive', () => {
    expect(formatTemps({ type: "preventif", dureeMinutes: null })).toBe("Préventif");
  });

  it("signale une intervention dès qu'une pièce est à recommander", () => {
    const piece = { reference: "1", designation: "", quantite: 1 };
    expect(aRecommander({ pieces: [{ ...piece, aRecommander: false }, { ...piece, aRecommander: true }] })).toBe(true);
    expect(aRecommander({ pieces: [{ ...piece, aRecommander: false }] })).toBe(false);
    expect(aRecommander({ pieces: [] })).toBe(false);
  });

  it("formate les dates en français", () => {
    expect(formatDate("2026-12-02")).toBe("2 déc. 2026");
  });
});

describe("détecteur de pannes récurrentes", () => {
  const piece = (reference: string) => ({ reference, designation: "", quantite: 1, aRecommander: false });

  it("signale une pièce posée 2 fois en 90 jours, avec dates et techniciens", () => {
    const interventions = [
      { date: "2026-10-08", technicien: "Sophie Lambert", pieces: [piece("98765432"), piece("45120078")] },
      { date: "2026-12-02", technicien: "Julien Morel", pieces: [piece("98765432")] },
    ];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([
      {
        reference: "98765432",
        nombre: 2,
        remplacements: [
          { date: "2026-12-02", technicien: "Julien Morel" },
          { date: "2026-10-08", technicien: "Sophie Lambert" },
        ],
      },
    ]);
  });

  it("normalise les références : majuscules et sans espaces", () => {
    const interventions = [
      { date: "2026-12-02", technicien: "A", pieces: [piece("ab 12-c")] },
      { date: "2026-11-20", technicien: "B", pieces: [piece(" AB12-C ")] },
    ];
    const [r] = pannesRecurrentes(interventions, "2026-12-16");
    expect(r?.reference).toBe("AB12-C");
    expect(r?.nombre).toBe(2);
  });

  it("ignore les poses de plus de 90 jours", () => {
    const interventions = [
      { date: "2026-12-02", technicien: "A", pieces: [piece("98765432")] },
      { date: "2026-09-01", technicien: "B", pieces: [piece("98765432")] },
    ];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([]);
  });

  it("ne signale rien pour une pièce posée une seule fois, même en plusieurs exemplaires", () => {
    const interventions = [{ date: "2026-12-02", technicien: "A", pieces: [{ ...piece("30014455"), quantite: 4 }] }];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([]);
  });
});

describe("QR code d'équipement", () => {
  const id = "3f2b8c1e-9a4d-4e7b-8c2f-1a2b3c4d5e6f";

  it("le scan retrouve l'équipement encodé dans l'étiquette", () => {
    expect(idEquipementDepuisScan(urlEquipement("https://exemple.app", id))).toBe(id);
  });

  it("refuse un code qui n'est pas une étiquette d'équipement", () => {
    expect(idEquipementDepuisScan("https://exemple.app/fermes/" + id)).toBeNull();
    expect(idEquipementDepuisScan("3017620422003")).toBeNull();
  });
});

const DEPANNAGE: Intervention = {
  id: "i1",
  equipementId: "e1",
  date: "2026-12-02",
  type: "depannage",
  technicien: "Julien Morel",
  dureeMinutes: 95,
  probleme: "Echecs de branchement",
  travaux: "Remplacement du capteur",
  remarques: "",
  pieces: [
    { reference: "98765432", designation: "Capteur de position bras", quantite: 1, aRecommander: true },
    { reference: "45120078", designation: "", quantite: 2, aRecommander: false },
  ],
  saisiCodial: false,
};
const PREVENTIF: Intervention = {
  ...DEPANNAGE,
  id: "i2",
  type: "preventif",
  technicien: "Sophie Lambert",
  dureeMinutes: 60,
  probleme: "",
  travaux: "Entretien semestriel",
  remarques: "Compresseur bruyant",
  pieces: [],
  saisiCodial: true,
};

function textePdf(octets: ArrayBuffer): string {
  return new TextDecoder("latin1").decode(octets);
}

describe("rapport PDF", () => {
  const equipement = { nom: "Robot 1", numeroSerie: "RT-2021-004587", notes: "NOTEPRIVEEEQUIPE a ne jamais imprimer" };
  const ferme = { nom: "GAEC des Trois Chenes", commune: "Plouigneau" };

  it("ne contient jamais les notes entre techs", () => {
    const d = donneesRapport("Concession Ouest", DEPANNAGE, equipement, ferme);
    expect(JSON.stringify(d)).not.toContain("NOTEPRIVEEEQUIPE");
    const pdf = textePdf(octetsRapportPdf(d));
    expect(pdf).toContain("RT-2021-004587");
    expect(pdf).not.toContain("NOTEPRIVEEEQUIPE");
  });

  it("dépannage : temps passé, problème et travaux ; pas de remarques maintenance", () => {
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", DEPANNAGE, equipement, ferme)));
    expect(pdf).toContain("1 h 35");
    expect(pdf).toContain("Echecs de branchement");
    expect(pdf).toContain("Remplacement du capteur");
    expect(pdf).not.toContain("MAINTENANCE");
  });

  it("maintenance préventive : pas de temps passé, travaux et remarques", () => {
    const d = donneesRapport("Concession Ouest", PREVENTIF, equipement, ferme);
    expect(d.dureeMinutes).toBeNull();
    const pdf = textePdf(octetsRapportPdf(d));
    expect(pdf).not.toContain("TEMPS PASS");
    expect(pdf).toContain("Entretien semestriel");
    expect(pdf).toContain("Compresseur bruyant");
  });

  it("tient sur une seule page A4 même avec beaucoup de texte et de pièces", () => {
    const long = { ...DEPANNAGE, probleme: "Alarme bras de traite. ".repeat(40), travaux: "Remplacement et essai. ".repeat(60),
      pieces: Array.from({ length: 14 }, (_, n) => ({ reference: `REF${n}`, designation: "Piece", quantite: 1, aRecommander: n % 2 === 0 })) };
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", long, equipement, ferme)));
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});

describe("secrétariat", () => {
  it("copie les pièces : référence, quantité, désignation et mention à recommander", () => {
    expect(textePieces(DEPANNAGE)).toBe("98765432 x 1 - Capteur de position bras [À RECOMMANDER]\n45120078 x 2");
  });

  const lignes: LigneSecretariat[] = [
    { i: DEPANNAGE, equipement: "Robot 1", ferme: "GAEC des Trois Chênes", fermeId: "f1" },
    { i: PREVENTIF, equipement: "Tank à lait", ferme: "EARL du Val Fleuri", fermeId: "f2" },
  ];
  const aucun = { q: "", ferme: "", tech: "", nonSaisis: false, aCommander: false };
  const ids = (f: Partial<typeof aucun>) => filtrerLignes(lignes, { ...aucun, ...f }).map((l) => l.i.id);

  it("filtre par ferme, technicien, non saisis et pièces à recommander", () => {
    expect(ids({})).toEqual(["i1", "i2"]);
    expect(ids({ ferme: "f2" })).toEqual(["i2"]);
    expect(ids({ tech: "Julien Morel" })).toEqual(["i1"]);
    expect(ids({ nonSaisis: true })).toEqual(["i1"]);
    expect(ids({ aCommander: true })).toEqual(["i1"]);
    expect(ids({ ferme: "f2", nonSaisis: true })).toEqual([]);
  });

  it("recherche sans tenir compte des accents ni de la casse, y compris dans les pièces", () => {
    expect(ids({ q: "chenes" })).toEqual(["i1"]);
    expect(ids({ q: "TANK" })).toEqual(["i2"]);
    expect(ids({ q: "4512" })).toEqual(["i1"]);
  });
});

describe("dictée vocale", () => {
  it("remplit un dépannage : temps en heures et minutes, références sans espaces", () => {
    const c = champsDepuisDictee({
      type: "depannage",
      duration_minutes: 95,
      problem_description: " Fuite sur le bras. ",
      work_done: "Remplacement du flexible.",
      maintenance_remarks: "à ignorer",
      parts: [
        { part_ref: "98 765 432", part_name: "Flexible", quantity: 2, to_reorder: true },
        { part_ref: "A1", part_name: "", quantity: 0, to_reorder: false },
      ],
    });
    expect(c).toEqual({
      type: "depannage",
      heures: "1",
      minutes: "35",
      probleme: "Fuite sur le bras.",
      travaux: "Remplacement du flexible.",
      remarques: "",
      pieces: [
        { reference: "98765432", designation: "Flexible", quantite: 2, aRecommander: true },
        { reference: "A1", designation: "", quantite: 1, aRecommander: false },
      ],
    });
  });

  it("ne garde jamais de temps passé pour une maintenance préventive", () => {
    const c = champsDepuisDictee({
      type: "preventif",
      duration_minutes: 60,
      problem_description: "x",
      work_done: "Entretien annuel.",
      maintenance_remarks: "Manchons à prévoir.",
      parts: [],
    });
    expect(c).toMatchObject({ type: "preventif", heures: "", minutes: "", probleme: "", remarques: "Manchons à prévoir.", pieces: [] });
  });

  it("refuse une réponse inexploitable", () => {
    expect(champsDepuisDictee(null)).toBeNull();
    expect(champsDepuisDictee({ type: "autre" })).toBeNull();
  });
});
