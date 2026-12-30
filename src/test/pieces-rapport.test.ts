import { describe, expect, it, vi } from "vitest";
import { completerPiecesDuRapport, donneesRapport, type Intervention } from "@/lib/traite";
import { octetsRapportPdf } from "@/lib/rapport-pdf";

const piece = { reference: "90856402", designation: "", quantite: 2, aRecommander: true, equipementId: "e1", sousGarantie: true };
const article = { reference: "90856402", designation: "Raccord male 1/8", codeBarres: "90856402" };

describe("pièces du rapport PDF", () => {
  it("retrouve le nom avant chargement du catalogue et conserve le numéro et les autres champs", async () => {
    const chercher = vi.fn().mockResolvedValue(article);
    const pieces = await completerPiecesDuRapport([piece, { ...piece, equipementId: "e2" }], [], chercher);
    expect(chercher).toHaveBeenCalledExactlyOnceWith("90856402", "");
    expect(pieces).toEqual([{ ...piece, designation: article.designation }, { ...piece, equipementId: "e2", designation: article.designation }]);
    expect(piece.designation).toBe("");
  });

  it("utilise le catalogue déjà chargé et ne remplace jamais un nom saisi", async () => {
    const chercher = vi.fn();
    expect(await completerPiecesDuRapport([piece, { ...piece, designation: "Nom historique" }], [article], chercher))
      .toEqual([{ ...piece, designation: article.designation }, { ...piece, designation: "Nom historique" }]);
    expect(chercher).not.toHaveBeenCalled();
  });

  it("n'invente ni numéro ni nom quand la pièce est inconnue ou que le réseau échoue", async () => {
    const inconnue = { ...piece, reference: "Peradis 20 l" };
    expect(await completerPiecesDuRapport([inconnue], [], vi.fn().mockResolvedValue(null))).toEqual([inconnue]);
    expect(await completerPiecesDuRapport([piece], [], vi.fn().mockRejectedValue(new Error("hors ligne")))).toEqual([piece]);
    expect(await completerPiecesDuRapport([piece], [], vi.fn().mockResolvedValue({ ...article, reference: "AUTRE" }))).toEqual([piece]);
  });

  it.each([false, true])("génère les deux colonnes avec la référence et le nom, multi-robots : %s", async (plusieurs) => {
    const pieces = await completerPiecesDuRapport([piece], [], vi.fn().mockResolvedValue(article));
    const i: Intervention = { id: "rapport", equipementId: "e1", ...(plusieurs ? { equipementIds: ["e1", "e2"] } : {}), date: "2026-12-30", type: "depannage", technicien: "Technicien", dureeMinutes: 30, probleme: "Remplacement du raccord", travaux: "", remarques: "", pieces, saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null };
    const rapport = donneesRapport("Concession", i, { nom: "Robot 1", numeroSerie: "" }, { nom: "Ferme", commune: "" }, [{ id: "e1", nom: "Robot 1", numeroSerie: "" }, { id: "e2", nom: "Robot 2", numeroSerie: "" }]);
    expect(rapport.pieces[0]).toMatchObject({ reference: "90856402", designation: "Raccord male 1/8", quantite: 2 });
    const pdf = new TextDecoder("latin1").decode(octetsRapportPdf(rapport));
    expect(pdf).toContain("90856402");
    expect(pdf).toContain("Raccord male 1/8");
  });
});