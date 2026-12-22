import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({ useStore: () => ({ catalogue: [] }), useRecherchePieces: () => ({ resultats: [], actif: false, chargement: false }) }));
vi.mock("@/lib/preferences", () => ({ usePreferences: () => ({ preferences: { recommanderParDefaut: false } }) }));
vi.mock("@/components/qr-dialogs", () => ({ ScanPieceDialog: () => null }));
vi.mock("@/components/piece-catalogue-dialog", () => ({ PieceCatalogueDialog: () => null }));

import { SelecteurPieces } from "@/components/pieces-intervention";
import type { ContextePieces, Piece } from "@/lib/traite";

afterEach(cleanup);

const vms = [
  { id: "vms1", nom: "VMS 1", miseEnRoute: null },
  { id: "vms2", nom: "VMS 2", miseEnRoute: null },
];
const historique = [{ id: "a", date: "2026-04-12", equipementId: "vms1", pieces: [{ reference: "AB12", designation: "", quantite: 1, aRecommander: false }] }];

function Essai({ robots }: { robots: typeof vms }) {
  const [pieces, setPieces] = useState<Piece[]>([{ reference: "AB12", designation: "Joint", quantite: 1, aRecommander: false }]);
  const contexte: ContextePieces = { robots, autre: false, date: "2026-12-22", historique };
  return <SelecteurPieces pieces={pieces} onChange={setPieces} garantie={false} contexte={contexte} />;
}

describe("Pièces d'une intervention", () => {
  it("signale la pièce de moins d'un an sur son robot et met le badge à jour quand le robot change", () => {
    render(<Essai robots={vms} />);
    expect(screen.getByText("Pièce < 1 an • Garantie")).toBeInTheDocument();
    expect(screen.getByText("Déjà posée le 12/04/2026 sur VMS 1")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Garantie" })).toBeChecked();

    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Robot de la pièce 1" })).getByRole("radio", { name: "VMS 2" }));
    expect(screen.queryByText("Pièce < 1 an • Garantie")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Garantie" })).not.toBeChecked();
  });

  it("laisse décocher la garantie à la main, et ajoute la même référence sur l'autre robot", () => {
    render(<Essai robots={vms} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Garantie" }));
    expect(screen.getByText("Pièce < 1 an (garantie décochée)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ajouter la pièce 1 sur un autre robot" }));
    expect(within(screen.getByRole("radiogroup", { name: "Robot de la pièce 2" })).getByRole("radio", { name: "VMS 2" })).toBeChecked();
    expect(screen.queryByRole("button", { name: /sur un autre robot/ })).not.toBeInTheDocument();
  });

  it("avec un seul robot coché, rattache la pièce à ce robot sans rien demander", () => {
    render(<Essai robots={[vms[0]!]} />);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getByText("VMS 1")).toBeInTheDocument();
    expect(screen.getByText("Pièce < 1 an • Garantie")).toBeInTheDocument();
  });
});
