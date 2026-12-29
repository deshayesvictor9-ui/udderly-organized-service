import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LigneSecretariat } from "@/lib/traite";

const copies = vi.hoisted(() => vi.fn(async (_texte: string) => undefined));
vi.mock("@/lib/store", () => ({ useStore: () => ({ tousEquipements: [] }) }));
vi.mock("@/components/bouton-pdf", () => ({ BoutonPdf: () => null }));
vi.mock("@/components/photos", () => ({ PhotosIntervention: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ResumeSecretariat } from "@/components/resume-secretariat";

const piece = (reference: string, aRecommander: boolean) => ({ reference, designation: "Manchon de traite", quantite: 4, aRecommander, sousGarantie: false, equipementId: null, garantieAuto: false, posePrecedente: null });
const ligne = (aCommander: boolean) =>
  ({
    ferme: "GAEC des Prés",
    fermeId: "f1",
    equipement: "Robot 1",
    i: { id: "i1", date: "2026-12-29", type: "depannage", technicien: "Tech", probleme: "Panne", travaux: "", remarques: "", pieces: [piece("92711901", aCommander), piece("REF 2", false)], photos: [], equipementId: null, equipementIds: [], dureeMinutes: 30, heureDebut: "", heureFin: "", astreinte: false, saisiCodial: false, clientPresent: null, autreLibelle: "" },
  }) as unknown as LigneSecretariat;

function ouvrir(aCommander: boolean) {
  Object.assign(navigator, { clipboard: { writeText: copies } });
  render(<ResumeSecretariat ligne={ligne(aCommander)} onFermer={() => undefined} onDemanderCodial={() => undefined} lectureSeule />);
}

afterEach(() => {
  cleanup();
  copies.mockClear();
});

describe("copie depuis le résumé Secrétariat", () => {
  it("copie la référence seule, sans quantité ni désignation", async () => {
    ouvrir(true);
    fireEvent.click(screen.getByRole("button", { name: "Copier la référence 92711901" }));
    await waitFor(() => expect(copies).toHaveBeenCalledWith("92711901"));
    fireEvent.click(screen.getByRole("button", { name: "Copier la référence REF 2" }));
    await waitFor(() => expect(copies).toHaveBeenLastCalledWith("REF 2"));
  });

  it("ne copie jamais une liste vide quand rien n'est à commander", () => {
    ouvrir(false);
    const bouton = screen.getByRole("button", { name: "Copier les pièces à commander" });
    expect((bouton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(bouton);
    expect(copies).not.toHaveBeenCalled();
  });
});
