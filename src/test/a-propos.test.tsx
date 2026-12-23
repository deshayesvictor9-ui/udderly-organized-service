import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OngletAPropos } from "@/components/parametres/onglet-a-propos";
import { lireVersionVue, MISE_A_JOUR } from "@/lib/nouveautes";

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
});
