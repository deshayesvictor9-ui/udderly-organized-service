import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ ajouter: vi.fn(), naviguer: vi.fn(), historique: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => etat.naviguer }));
vi.mock("@/lib/store", () => ({
  useStore: () => ({
    profil: { id: "victor", nomComplet: "Victor Deshayes", inspection: null },
    fermes: [{ id: "ferme-1", nom: "Ferme des Trois Robots", commune: "Vire", dernierKit: null, dernierEntretien: null, prochainKit: null }],
    equipements: [
      { id: "robot-1", fermeId: "ferme-1", nom: "Robot 1", modele: null, miseEnRoute: null },
      { id: "robot-2", fermeId: "ferme-1", nom: "Robot 2", modele: null, miseEnRoute: null },
      { id: "robot-3", fermeId: "ferme-1", nom: "Robot 3", modele: null, miseEnRoute: null },
    ],
    catalogue: [],
    ajouterIntervention: etat.ajouter,
    envoyerPhoto: vi.fn(),
  }),
  useHistoriqueDe: (ids: string[]) => {
    etat.historique(ids);
    return { interventions: [] };
  },
}));
vi.mock("@/lib/photos-brouillon", () => ({ lirePhotosBrouillon: vi.fn().mockResolvedValue([]), garderPhotosBrouillon: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/dictee-vocale", () => ({ DicteeVocale: () => null }));
vi.mock("@/components/pieces-intervention", () => ({ SelecteurPieces: () => null }));
vi.mock("@/components/photos", () => ({ SelecteurPhotos: () => null }));
vi.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Retour: () => null,
  Introuvable: ({ quoi }: { quoi: string }) => <p>{quoi} introuvable</p>,
}));

import { FormulaireIntervention } from "@/components/formulaire-intervention";

beforeEach(() => {
  window.localStorage.clear();
  etat.ajouter.mockReset().mockResolvedValue("intervention-1");
  etat.naviguer.mockReset();
  etat.historique.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

async function formulairePret() {
  render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
  const robot1 = await screen.findByRole("checkbox", { name: "Robot 1" });
  await waitFor(() => expect(robot1).toBeChecked());
  const valider = screen.getByRole("button", { name: "Valider l'intervention" });
  await waitFor(() => expect(valider).toBeEnabled());
  return { robot1, valider };
}

function completer(valider: HTMLElement) {
  fireEvent.change(screen.getByRole("spinbutton", { name: "Heures" }), { target: { value: "1" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Contrôle commun des robots" } });
  fireEvent.click(valider);
}

describe("Nouvelle intervention sur plusieurs robots", () => {
  it("enregistre une seule fiche portant tous les robots cochés, le premier en robot principal", async () => {
    const { valider } = await formulairePret();
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 3" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));

    completer(valider);
    const question = await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" });
    fireEvent.click(within(question).getByRole("button", { name: "Oui" }));

    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-1", equipementIds: ["robot-1", "robot-2", "robot-3"], autreLibelle: "", probleme: "Contrôle commun des robots", clientPresent: true });
    expect(etat.naviguer).toHaveBeenCalledWith({ to: "/fermes/$fermeId", params: { fermeId: "ferme-1" } });
  });

  it("ouvert depuis un robot : il est pré-coché, peut être décoché, et « Autre » se combine avec des robots", async () => {
    const { robot1, valider } = await formulairePret();
    const autre = screen.getByRole("checkbox", { name: "Autre (hors robot)" });
    fireEvent.click(autre);
    expect(autre).toBeChecked();
    expect(robot1).toBeChecked();
    fireEvent.click(robot1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Précision hors robot/ }), { target: { value: "compresseur" } });

    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Non" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-2", equipementIds: ["robot-2"], autreLibelle: "compresseur", clientPresent: false });
  });

  it("« Autre » seul : aucune liste de robots, la ferme reste le rattachement", async () => {
    const { robot1, valider } = await formulairePret();
    fireEvent.click(robot1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Autre (hors robot)" }));
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: null, equipementIds: [], fermeId: "ferme-1", autreLibelle: "" });
  });

  it("exige au moins un robot ou « Autre » avant la question client", async () => {
    const { robot1, valider } = await formulairePret();
    fireEvent.click(robot1);
    completer(valider);
    expect(screen.getByText("Cochez au moins un robot ou « Autre (hors robot) ».")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("conserve le retour à la fiche du robot quand un seul est coché", async () => {
    const { valider } = await formulairePret();
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" })).getByRole("button", { name: "Oui" }));

    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-1", equipementIds: ["robot-1"], probleme: "Contrôle commun des robots" });
    await waitFor(() => expect(etat.naviguer).toHaveBeenCalledWith({ to: "/equipements/$equipementId", params: { equipementId: "robot-1" } }));
  });

  it("après une coupure, garde le brouillon et renvoie la même fiche avec le même identifiant d'envoi", async () => {
    etat.ajouter.mockRejectedValueOnce(new Error("Réseau coupé"));
    const { valider } = await formulairePret();
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(valider).toBeEnabled());
    expect(etat.naviguer).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Robot 2" })).toBeChecked();

    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(2));
    const [premier, second] = etat.ajouter.mock.calls.map((appel) => appel[0] as { demande: string; equipementIds: string[] });
    expect(second?.demande).toBe(premier?.demande);
    expect(second?.equipementIds).toEqual(["robot-1", "robot-2"]);
  });
});
