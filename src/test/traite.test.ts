import { describe, expect, it } from "vitest";
import { alerteRecurrente, aRecommander, formatDate, formatTemps } from "@/lib/traite";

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

describe("alerte panne récurrente", () => {
  const piece = (reference: string) => ({ reference, designation: "", quantite: 1, aRecommander: false });

  it("alerte quand la même pièce a été changée 2 fois en 90 jours", () => {
    const interventions = [
      { date: "2026-12-02", pieces: [piece("98765432")] },
      { date: "2026-10-08", pieces: [piece("98765432"), piece("45120078")] },
    ];
    expect(alerteRecurrente(interventions, "2026-12-16")).toBe(
      "Alerte : la pièce ref 98765432 a été changée 2 fois ces 90 derniers jours",
    );
  });

  it("n'alerte pas si le second changement date de plus de 90 jours", () => {
    const interventions = [
      { date: "2026-12-02", pieces: [piece("98765432")] },
      { date: "2026-09-01", pieces: [piece("98765432")] },
    ];
    expect(alerteRecurrente(interventions, "2026-12-16")).toBe("");
  });

  it("n'alerte pas pour une pièce changée une seule fois, même en plusieurs exemplaires", () => {
    expect(alerteRecurrente([{ date: "2026-12-02", pieces: [{ ...piece("30014455"), quantite: 4 }] }], "2026-12-16")).toBe("");
  });
});
