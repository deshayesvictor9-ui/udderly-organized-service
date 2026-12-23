import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/traite";
const compte = vi.hoisted(() => ({ role: "admin" as Role }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ profil: { role: compte.role } }) }));
import { OngletAPropos } from "@/components/parametres/onglet-a-propos";
import { lireVersionVue, MISE_A_JOUR } from "@/lib/nouveautes";
afterEach(cleanup);
beforeEach(() => { compte.role = "admin"; });

describe("Paramètres → À propos", () => {
  it("montre le créateur et la version, et rouvre la fenêtre des nouveautés à la demande", () => {
    render(<OngletAPropos userId="u-test" />);
    expect(screen.getByText("Créé et développé par Victor D.")).toBeTruthy();
    expect(screen.getByText(`v${MISE_A_JOUR.version}`)).toBeTruthy();
    expect(screen.queryByText("Dernière mise à jour")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Voir les dernières nouveautés" }));
    expect(screen.getByText("Dernière mise à jour")).toBeTruthy();
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(MISE_A_JOUR.points.length);

    fireEvent.click(screen.getByRole("button", { name: "OK, compris" }));
    expect(screen.queryByText("Dernière mise à jour")).toBeNull();
    expect(lireVersionVue("u-test")).toBe(MISE_A_JOUR.version);
  });
  it("ouvre l’historique de dix mises à jour sans marquer la dernière comme lue", () => {
    localStorage.clear();
    render(<OngletAPropos userId="u-historique" />);
    fireEvent.click(screen.getByRole("button", { name: "Voir les 10 dernières mises à jour" }));
    const historique = screen.getByRole("dialog", { name: "Les 10 dernières mises à jour" });
    expect(within(historique).getAllByRole("listitem")).toHaveLength(10);
    expect(within(historique).getByText(MISE_A_JOUR.titre)).toBeTruthy();
    fireEvent.click(within(historique).getByRole("button", { name: "Fermer l’historique" }));
    expect(lireVersionVue("u-historique")).toBeNull();
  });
  it.each([ ["tech", "émulateur PS5"], ["admin", "mise à jour temps"], ["secretaire", "mise à jour temps"] ] as const)("affiche le titre adapté au rôle %s dans les nouveautés et l’historique", (role, titre) => {
    compte.role = role;
    render(<OngletAPropos userId={`u-${role}`} />);
    fireEvent.click(screen.getByRole("button", { name: "Voir les dernières nouveautés" }));
    let dialogue = screen.getByRole("dialog", { name: "Dernière mise à jour" });
    expect(within(dialogue).getByRole("heading", { name: titre })).toBeTruthy();
    if (role !== "tech") expect(dialogue.textContent).not.toContain("PS5");
    fireEvent.click(within(dialogue).getByRole("button", { name: "Voir les 10 dernières mises à jour" }));
    dialogue = screen.getByRole("dialog", { name: "Les 10 dernières mises à jour" });
    expect(within(dialogue).getByRole("heading", { name: titre })).toBeTruthy();
    if (role !== "tech") expect(dialogue.textContent).not.toContain("PS5");
  });
});
