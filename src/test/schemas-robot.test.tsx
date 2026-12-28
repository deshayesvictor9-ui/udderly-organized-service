import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SchemasRobot } from "@/components/schemas-robot";
import { documentsDuRobot } from "@/lib/documents-robots";
import type { FichierDocument } from "@/lib/documents-regles";
vi.mock("@/components/ligne-document", () => ({
  useOuvertureDocument: () => ({ dialogue: null }),
  LigneDocument: ({ fichier }: { fichier: FichierDocument }) => <li>{fichier.nom}</li>,
}));
afterEach(cleanup);
it("navigue par dossiers uniquement dans les fichiers filtrés pour le robot et cherche dans tous ses dossiers", () => {
  const fichiers = [
    "V300/2021-2022/Schéma bras.pdf",
    "V300/2023-2024/Autre année.pdf",
    "Classic/Classic.pdf",
    "V300/Manuel.pdf",
  ].map((chemin) => ({
    cle: chemin,
    chemin,
    nom: chemin.split("/").at(-1)!,
    taille: 1,
    date: null,
  }));
  render(
    <SchemasRobot
      modele="VMS V300"
      documents={documentsDuRobot(fichiers, {
        modele: "VMS V300",
        generation: null,
        miseEnRoute: "2021-01-01",
      })}
    />,
  );
  expect(screen.queryByText("Schéma bras.pdf")).toBeNull();
  expect(screen.queryByText("Classic")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "V300 2 fichiers" }));
  expect(screen.getByText("Manuel.pdf")).toBeTruthy();
  expect(screen.queryByText("2023-2024")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "2021-2022 1 fichier" }));
  expect(screen.getByText("Schéma bras.pdf")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "MANUEL" } });
  expect(screen.getByText("Manuel.pdf")).toBeTruthy();
  expect(screen.queryByText("Autre année.pdf")).toBeNull();
});
