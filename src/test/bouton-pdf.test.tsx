import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Intervention } from "@/lib/traite";

const mocks = vi.hoisted(() => ({ chercher: vi.fn(), remettre: vi.fn(), generer: vi.fn() }));
vi.mock("@/lib/store", () => ({
  useStore: () => ({ concession: { nom: "Concession", adresse: "", telephone: "" }, tousEquipements: [], fermes: [], logoUrl: null, catalogue: [], chercherDoublonPiece: mocks.chercher }),
  photosDuRapport: vi.fn(),
}));
vi.mock("@/lib/telechargement", () => ({ remettreFichier: mocks.remettre }));
vi.mock("@/lib/rapport-pdf", async (original) => {
  const reel = await original<typeof import("@/lib/rapport-pdf")>();
  return { ...reel, genererRapportPdf: mocks.generer.mockImplementation(reel.genererRapportPdf) };
});
import { BoutonPdf } from "@/components/bouton-pdf";

describe("PDF téléchargé au secrétariat", () => {
  it("attend la désignation trouvée en base même si le catalogue n'est pas chargé", async () => {
    mocks.chercher.mockResolvedValue({ reference: "90856402", designation: "Raccord male 1/8", codeBarres: "90856402" });
    const intervention: Intervention = { id: "rapport", equipementId: null, fermeId: "ferme", date: "2026-12-30", type: "depannage", technicien: "Technicien", dureeMinutes: 30, probleme: "Remplacement du raccord", travaux: "", remarques: "", pieces: [{ reference: "90856402", designation: "", quantite: 1, aRecommander: false }], saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null };
    render(<BoutonPdf intervention={intervention} />);
    fireEvent.click(screen.getByRole("button", { name: /^Télécharger \/ Partager PDF$/ }));
    await waitFor(() => expect(mocks.remettre).toHaveBeenCalledOnce());
    expect(mocks.generer).toHaveBeenCalledWith(expect.objectContaining({ pieces: [expect.objectContaining({ reference: "90856402", designation: "Raccord male 1/8" })] }));
    expect(mocks.remettre.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(intervention.pieces[0]?.designation).toBe("");
  });
});