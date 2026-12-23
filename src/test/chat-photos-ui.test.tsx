import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fonctions = vi.hoisted(() => ({ envoyer: vi.fn(), preparer: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock("@/lib/chat", () => ({ useChat: () => ({ userId: "moi", envoyer: fonctions.envoyer }), useFil: () => ({ messages: [], charge: true, erreur: null }) }));
vi.mock("@/lib/images", () => ({ preparerPhoto: fonctions.preparer }));
import { FilDiscussion } from "@/components/chat";
const salon = { id: "general", type: "general" as const, autreId: null, titre: "Chat Général", dernier: null, nonLus: 0 };
beforeEach(() => {
  fonctions.envoyer.mockReset().mockResolvedValue(undefined);
  fonctions.preparer.mockReset().mockResolvedValue(new Blob(["jpeg"], { type: "image/jpeg" }));
  vi.stubGlobal("URL", { createObjectURL: () => "blob:photo", revokeObjectURL: vi.fn() });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("Photos dans une conversation", () => {
  it("compresse avant l'envoi et permet une photo sans texte", async () => {
    render(<FilDiscussion salon={salon} sousTitre="Toute l'équipe" />);
    const envoyer = screen.getByRole("button", { name: "Envoyer" });
    expect(envoyer).toBeDisabled();
    const originale = new File(["photo originale"], "photo.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("Photos à joindre"), { target: { files: [originale] } });
    await waitFor(() => expect(screen.getByAltText("Photo jointe 1")).toBeInTheDocument());
    expect(fonctions.preparer).toHaveBeenCalledWith(originale);
    expect(envoyer).not.toBeDisabled();
    fireEvent.click(envoyer);
    await waitFor(() => expect(fonctions.envoyer).toHaveBeenCalledWith("general", "", [expect.any(Blob)]));
    await waitFor(() => expect(screen.queryByAltText("Photo jointe 1")).not.toBeInTheDocument());
  });
  it("conserve la sélection si l'envoi échoue et permet de la retirer", async () => {
    fonctions.envoyer.mockRejectedValue(new Error("Réseau coupé"));
    render(<FilDiscussion salon={salon} sousTitre="Toute l'équipe" />);
    fireEvent.change(screen.getByLabelText("Photos à joindre"), { target: { files: [new File(["photo"], "p.jpg")] } });
    await waitFor(() => expect(screen.getByAltText("Photo jointe 1")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Retirer la photo 1" })).not.toBeDisabled());
    expect(screen.getByAltText("Photo jointe 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retirer la photo 1" }));
    expect(screen.queryByAltText("Photo jointe 1")).not.toBeInTheDocument();
  });
});