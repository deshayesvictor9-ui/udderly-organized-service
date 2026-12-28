import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { enregistrer, doublon } = vi.hoisted(() => ({ enregistrer: vi.fn(), doublon: vi.fn() }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ enregistrerPieceCatalogue: enregistrer, chercherDoublonPiece: doublon }) }));
vi.mock("@/components/camera-scanner", () => ({ CameraScanner: ({ onScan }: { onScan: (code: string) => boolean }) => <button onClick={() => onScan("SCAN123")}>Simuler un scan</button> }));
vi.mock("@/lib/donnees", () => ({ CodeBarresDejaPris: class extends Error {} }));
import { PieceCatalogueDialog } from "@/components/piece-catalogue-dialog";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Saisie unique des pièces en intervention", () => {
  it("enregistre la même valeur pour la référence et le code-barres avec une seule saisie", async () => {
    render(<PieceCatalogueDialog open onOpenChange={() => {}} nouvelle={{ reference: "", designation: "Joint" }} />);
    expect(screen.queryByLabelText("Code-barres", { exact: true })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Référence / Code-barres"), { target: { value: " AB12 " } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au catalogue et à l'intervention" }));
    await waitFor(() => expect(enregistrer).toHaveBeenCalledWith({ codeBarres: "AB12", reference: "AB12", designation: "Joint", anciennesRefs: "" }));
  });

  it("pré-remplit le scan inconnu et transmet les deux valeurs identiques même hors ligne", async () => {
    enregistrer.mockRejectedValueOnce(new Error("Sans réseau"));
    const horsLigne = vi.fn();
    render(<PieceCatalogueDialog open onOpenChange={() => {}} codeInconnu="901234" onHorsLigne={horsLigne} />);
    expect(screen.getByLabelText("Référence / Code-barres")).toHaveValue("901234");
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au catalogue et à l'intervention" }));
    await waitFor(() => expect(horsLigne).toHaveBeenCalledWith(expect.objectContaining({ codeBarres: "901234", reference: "901234" })));
  });

  it("un nouveau scan remplit le champ unique", async () => {
    render(<PieceCatalogueDialog open onOpenChange={() => {}} nouvelle={{ reference: "", designation: "" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Scanner le code-barres du sachet" }));
    fireEvent.click(screen.getByRole("button", { name: "Simuler un scan" }));
    expect(screen.getByLabelText("Référence / Code-barres")).toHaveValue("SCAN123");
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au catalogue et à l'intervention" }));
    await waitFor(() => expect(enregistrer).toHaveBeenCalledWith(expect.objectContaining({ codeBarres: "SCAN123", reference: "SCAN123" })));
  });

  it("préserve les valeurs distinctes d'une pièce déjà au catalogue", async () => {
    render(<PieceCatalogueDialog open onOpenChange={() => {}} piece={{ id: "p1", codeBarres: "901234", reference: "AB12", designation: "Joint", anciennesRefs: "" }} />);
    expect(screen.getByLabelText("Code-barres")).toHaveValue("901234");
    expect(screen.getByLabelText("Référence pièce")).toHaveValue("AB12");
    fireEvent.click(screen.getByRole("button", { name: /^Enregistrer$/ }));
    await waitFor(() => expect(enregistrer).toHaveBeenCalledWith(expect.objectContaining({ id: "p1", codeBarres: "901234", reference: "AB12" })));
  });

  it("signale une référence déjà au catalogue sans écraser son nom, et propose d'ouvrir la fiche", async () => {
    doublon.mockResolvedValueOnce({ id: "p1", codeBarres: "AB12", reference: "AB12", designation: "Joint d'origine", anciennesRefs: "" });
    render(<PieceCatalogueDialog open onOpenChange={() => {}} nouvelle={{ reference: "ab 12", designation: "Autre nom" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au catalogue et à l'intervention" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Joint d'origine");
    expect(enregistrer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la fiche existante" }));
    expect(screen.getByLabelText("Désignation")).toHaveValue("Joint d'origine");
  });
});
