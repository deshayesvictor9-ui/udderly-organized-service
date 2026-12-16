import { describe, expect, it } from "vitest";
import { aRecommander, formatDate, formatTemps, idEquipementDepuisScan, pannesRecurrentes, urlEquipement } from "@/lib/traite";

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
