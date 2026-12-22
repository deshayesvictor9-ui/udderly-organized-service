import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ supprimer: vi.fn(), ecriture: true, fait: false }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({ options, useSearch: () => ({}), useNavigate: () => vi.fn() }),
}));
vi.mock("@/lib/store", () => ({ useStore: () => ({ profil: { id: "victor" } }) }));
vi.mock("@/lib/a-faire", () => ({ useAFaire: () => ({
  charge: true, disponible: true, ecriture: etat.ecriture, couleurs: {},
  lignes: [{ id: "depannage-1", contenu: "Ferme Martin — bras bloqué", fait: etat.fait, faitPar: "Victor", faitParId: "victor", faitLe: null, creePar: "Victor", creeLe: "2026-12-22", prisParId: null, prisPar: "", prisLe: null }],
  ajouter: vi.fn(), cocher: vi.fn(), prendre: vi.fn(), supprimer: etat.supprimer, effacerCochees: vi.fn(),
}) }));
import { Route } from "@/routes/_authenticated/a-faire";
const Liste = Route.options.component as ComponentType;

beforeEach(() => { etat.ecriture = true; etat.fait = false; etat.supprimer.mockReset().mockResolvedValue(undefined); });
afterEach(cleanup);

describe("Confirmation de suppression d'un dépannage", () => {
  it("la croix ouvre une confirmation, Annuler ne supprime rien", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Supprimer « Ferme Martin — bras bloqué »" }));
    const dialogue = screen.getByRole("alertdialog", { name: "Supprimer ce dépannage ?" });
    expect(within(dialogue).getByText(/Ferme Martin — bras bloqué.*sera supprimé/)).toBeInTheDocument();
    expect(etat.supprimer).not.toHaveBeenCalled();
    fireEvent.click(within(dialogue).getByRole("button", { name: /^Annuler$/ }));
    expect(etat.supprimer).not.toHaveBeenCalled();
  });
  it("seule la confirmation explicite supprime la ligne choisie", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Supprimer « Ferme Martin — bras bloqué »" }));
    expect(etat.supprimer).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Supprimer$/ }));
    expect(etat.supprimer).toHaveBeenCalledExactlyOnceWith("depannage-1");
  });
  it("demande aussi confirmation pour un dépannage fait", () => {
    etat.fait = true;
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Faits (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer « Ferme Martin — bras bloqué »" }));
    expect(screen.getByRole("alertdialog", { name: "Supprimer ce dépannage ?" })).toBeInTheDocument();
    expect(etat.supprimer).not.toHaveBeenCalled();
  });
  it("n'offre pas de suppression en lecture seule", () => {
    etat.ecriture = false;
    render(<Liste />);
    expect(screen.queryByRole("button", { name: "Supprimer « Ferme Martin — bras bloqué »" })).not.toBeInTheDocument();
  });
});
