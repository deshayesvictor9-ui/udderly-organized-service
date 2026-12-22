import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EncartTantQueTuYEs } from "@/components/tant-que-tu-y-es";

afterEach(cleanup);

describe("Encart des rappels dans la Liste dépannage", () => {
  it("ne propose pas de passage opportuniste pour les échéances seules", () => {
    render(<EncartTantQueTuYEs infos={{ rappels: [], echeances: [
      { type: "preventif", libelle: "Préventif en retard" },
      { type: "optitraite", libelle: "Optitraite en retard" },
    ] }} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("affiche le rappel du robot sans les échéances d'entretien", () => {
    render(<EncartTantQueTuYEs infos={{ rappels: [
      { id: "a", equipementId: "r1", robot: "VMS 1", description: "Changer le joint" },
    ], echeances: [
      { type: "preventif", libelle: "Préventif en retard" },
      { type: "compresseur", libelle: "Compresseur en retard" },
      { type: "optitraite", libelle: "Optitraite en retard" },
    ] }} />);
    expect(screen.getByRole("note", { name: "Tant que tu y es" })).toBeTruthy();
    expect(screen.getByText("VMS 1 :")).toBeTruthy();
    expect(screen.getByText("Changer le joint", { exact: false })).toBeTruthy();
    expect(screen.queryByText(/en retard/)).toBeNull();
  });
});