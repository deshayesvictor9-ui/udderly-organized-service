import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ ajouter: vi.fn(), modifier: vi.fn(), suites: vi.fn(), naviguer: vi.fn(), enregistre: null as unknown }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => etat.naviguer, useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/lib/store", () => ({
  useStore: () => ({
    profil: { id: "victor", nomComplet: "Victor Deshayes", inspection: null },
    fermes: [{ id: "ferme-1", nom: "GAEC", commune: "Vire", dernierKit: 4, dernierEntretien: null, prochainKit: 5 }],
    equipements: [{ id: "robot-1", fermeId: "ferme-1", nom: "Robot 1", modele: null, miseEnRoute: null }],
    get tousEquipements() { return this.equipements; },
    catalogue: [],
    rappels: [],
    ajouterIntervention: etat.ajouter,
    verifierDoublonIntervention: vi.fn().mockResolvedValue(null),
    modifierIntervention: etat.modifier,
    suitesReprise: etat.suites,
    envoyerPhoto: vi.fn(),
    marquerRappelFait: vi.fn(),
  }),
  useHistoriqueDe: () => ({ interventions: [] }),
  useRapportEnregistre: (id: string | null) => ({ data: id ? etat.enregistre : undefined, isError: false, isSuccess: id !== null }),
}));
vi.mock("@/lib/a-redonner", () => ({ useARedonner: () => ({ charge: true, disponible: false, lignes: [] }) }));
vi.mock("@/lib/photos-brouillon", () => ({ lirePhotosBrouillon: vi.fn().mockResolvedValue([]), garderPhotosBrouillon: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/dictee-vocale", () => ({ DicteeVocale: () => null, oublierDictee: vi.fn().mockResolvedValue(undefined), audiosGardes: vi.fn() }));
vi.mock("@/components/pieces-intervention", () => ({ SelecteurPieces: () => null }));
vi.mock("@/components/photos", () => ({ SelecteurPhotos: () => null, PhotosIntervention: () => null }));
vi.mock("@/components/page", () => ({ Page: ({ children }: { children: ReactNode }) => <main>{children}</main>, Retour: () => null, Introuvable: () => null }));

import { FormulaireIntervention } from "@/components/formulaire-intervention";
import { BoutonModifierIntervention } from "@/components/modifier-intervention";
import { RapportDejaEnregistre, type Intervention } from "@/lib/traite";

const rapport = (plus: Partial<Intervention> = {}): Intervention => ({
  id: "rapport-1", techId: "victor", equipementId: "robot-1", equipementIds: ["robot-1"], fermeId: "ferme-1", autreLibelle: "",
  date: "2026-12-22", type: "depannage", technicien: "Victor Deshayes", dureeMinutes: 60, probleme: "Pulsateur changé", travaux: "",
  clientPresent: true, remarques: "", pieces: [], saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null,
  ...plus,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00+01:00") });
  window.localStorage.clear();
  etat.ajouter.mockReset();
  etat.modifier.mockReset().mockResolvedValue(undefined);
  etat.suites.mockReset().mockResolvedValue(undefined);
  etat.naviguer.mockReset();
  etat.enregistre = rapport();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Rapport déjà enregistré avant la coupure", () => {
  it("propose de l'ouvrir, y reporte l'ajout sans écraser le texte, puis nettoie le brouillon", async () => {
    etat.ajouter.mockRejectedValue(new RapportDejaEnregistre("RAPPORT_MODIFIE", "rapport-1"));
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
    fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Joint à commander" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Heures" }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider l'intervention" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));

    const ouvrir = await screen.findByRole("button", { name: "Ouvrir le rapport enregistré" });
    expect(screen.getByText("Ce rapport a déjà été enregistré avant la coupure.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Valider l'intervention" })).not.toBeInTheDocument();
    fireEvent.click(ouvrir);

    const modification = await screen.findByRole("dialog", { name: "Modifier l'intervention" });
    expect(within(modification).getByRole("textbox", { name: "Compte-rendu / Travaux effectués" })).toHaveValue("Pulsateur changé\nJoint à commander");
    fireEvent.click(within(modification).getByRole("button", { name: "Valider" }));

    await waitFor(() => expect(etat.modifier).toHaveBeenCalledTimes(1));
    expect(etat.modifier.mock.calls[0]?.[0]).toMatchObject({ id: "rapport-1", compteRendu: "Pulsateur changé\nJoint à commander" });
    await waitFor(() => expect(localStorage.getItem("traitetrack:brouillon:robot-1")).toBeNull());
    expect(etat.ajouter).toHaveBeenCalledTimes(1);
  });
});

describe("Préventif sans numéro de visite", () => {
  it("s'ouvre sans numéro choisi et n'en enregistre aucun", async () => {
    render(<BoutonModifierIntervention intervention={rapport({ type: "preventif", dureeMinutes: null })} />);
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    const modification = await screen.findByRole("dialog", { name: "Modifier l'intervention" });
    expect(within(modification).getByRole("combobox", { name: /Numéro de visite/ })).toHaveValue("");
    fireEvent.change(within(modification).getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Faute corrigée" } });
    fireEvent.click(within(modification).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(etat.modifier).toHaveBeenCalledTimes(1));
    expect(etat.modifier.mock.calls[0]?.[0]).toMatchObject({ numeroVisite: null });
  });
});
