import { describe, expect, it } from "vitest";
import { aRecommander, formatDate, formatTemps } from "@/lib/traite";

describe("affichage secrétariat", () => {
  it("affiche la durée pour un dépannage", () => {
    expect(formatTemps({ type: "depannage", dureeMinutes: 95 })).toBe("1 h 35");
    expect(formatTemps({ type: "depannage", dureeMinutes: 45 })).toBe("45 min");
  });

  it('affiche "Préventif" pour une maintenance préventive', () => {
    expect(formatTemps({ type: "preventive", dureeMinutes: null })).toBe("Préventif");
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
