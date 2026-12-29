import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const scanTest = vi.hoisted(() => ({ chercher: vi.fn() }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ catalogue: [], catalogueCharge: false, chercherPieceScannee: scanTest.chercher }), useRecherchePieces: () => ({ resultats: [], actif: false, chargement: false }) }));
vi.mock("@/lib/preferences", () => ({ usePreferences: () => ({ preferences: { recommanderParDefaut: false } }) }));
vi.mock("@/components/scan-piece-dialog", () => ({ ScanPieceDialog: ({ open, onReference }: { open: boolean; onReference: (code: string) => void }) => open ? <button onClick={() => onReference("123456")}>Simuler code-barres</button> : null }));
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

const ouvrir = () => fireEvent.click(screen.getByRole("button", { name: "Modifier la pièce 1" }));
const robotsPiece = () => within(screen.getByRole("group", { name: "Robots de la pièce 1" }));

describe("Pièces d'une intervention", () => {
  it("reconnaît une pièce scannée avant le catalogue complet et augmente sa quantité au second scan", async () => {
    const piece = { id: "p", codeBarres: "123456", reference: "AB12", designation: "Joint", anciennesRefs: "" };
    scanTest.chercher.mockResolvedValue(piece);
    function EssaiScan() {
      const [pieces, setPieces] = useState<Piece[]>([]);
      return <><SelecteurPieces pieces={pieces} onChange={setPieces} garantie={false} /><p>Quantité scannée : {pieces[0]?.quantite ?? 0}</p></>;
    }
    render(<EssaiScan />);
    fireEvent.click(screen.getByRole("button", { name: "Scanner un sachet" }));
    fireEvent.click(screen.getByRole("button", { name: "Simuler code-barres" }));
    await screen.findByText("Quantité scannée : 1");
    expect(scanTest.chercher).toHaveBeenCalledWith("123456");
    fireEvent.click(screen.getByRole("button", { name: "Scanner un sachet" }));
    fireEvent.click(screen.getByRole("button", { name: "Simuler code-barres" }));
    await screen.findByText("Quantité scannée : 2");
  });

  it("affiche une pièce déjà saisie en petit, et « Valider la pièce » la replie de nouveau", () => {
    render(<Essai robots={vms} />);
    expect(screen.queryByRole("button", { name: "Valider la pièce" })).not.toBeInTheDocument();
    expect(screen.getByText("VMS 1")).toBeInTheDocument();

    ouvrir();
    fireEvent.click(screen.getByRole("button", { name: "Valider la pièce" }));
    expect(screen.queryByRole("button", { name: "Valider la pièce" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("rouvre une pièce validée d'un simple appui sur sa ligne", () => {
    render(<Essai robots={vms} />);
    fireEvent.click(screen.getByRole("button", { name: /^Pièce 1 : AB12/ }));
    expect(screen.getByRole("button", { name: "Valider la pièce" })).toBeInTheDocument();
  });

  it("pose la même pièce sur plusieurs robots à la fois, la garantie étant jugée robot par robot", () => {
    render(<Essai robots={vms} />);
    ouvrir();
    expect(screen.getByText("Pièce < 1 an • Garantie")).toBeInTheDocument();
    expect(screen.getByText("Déjà posée sur ce robot (VMS 1) le 12/04/2026 — vérifier garantie pièce ou panne récurrente")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Garantie" })).toBeChecked();

    fireEvent.click(robotsPiece().getByRole("checkbox", { name: "VMS 2" }));
    expect(robotsPiece().getByRole("checkbox", { name: "VMS 1" })).toBeChecked();
    expect(robotsPiece().getByRole("checkbox", { name: "VMS 2" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Garantie VMS 1" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Garantie VMS 2" })).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Valider la pièce" }));
    expect(screen.getByText("VMS 1 + VMS 2")).toBeInTheDocument();

    // Décocher le premier robot : la pièce ne reste que sur le second, sans pose récente.
    ouvrir();
    fireEvent.click(robotsPiece().getByRole("checkbox", { name: "VMS 1" }));
    expect(screen.queryByText("Pièce < 1 an • Garantie")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Garantie" })).not.toBeChecked();
    // Le dernier robot ne se décoche pas.
    fireEvent.click(robotsPiece().getByRole("checkbox", { name: "VMS 2" }));
    expect(robotsPiece().getByRole("checkbox", { name: "VMS 2" })).toBeChecked();
  });

  it("alerte sans bloquer, même pièce repliée, si la référence a été posée sur ce robot depuis moins de 12 mois", () => {
    render(<Essai robots={[vms[0]!]} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Déjà posée sur ce robot le 12/04/2026 — vérifier garantie pièce ou panne récurrente");
    expect(screen.queryByRole("button", { name: "Valider la pièce" })).not.toBeInTheDocument();
  });

  it("n'alerte pas pour un autre robot", () => {
    render(<Essai robots={[vms[1]!]} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("laisse décocher la garantie à la main", () => {
    render(<Essai robots={vms} />);
    ouvrir();
    fireEvent.click(screen.getByRole("checkbox", { name: "Garantie" }));
    expect(screen.getByText("Pièce < 1 an (garantie décochée)")).toBeInTheDocument();
  });

  it("avec un seul robot coché, rattache la pièce à ce robot sans rien demander", () => {
    render(<Essai robots={[vms[0]!]} />);
    ouvrir();
    expect(screen.queryByRole("group", { name: "Robots de la pièce 1" })).not.toBeInTheDocument();
    expect(screen.getByText("VMS 1")).toBeInTheDocument();
    expect(screen.getByText("Pièce < 1 an • Garantie")).toBeInTheDocument();
  });

  it("coche « À commander » d'office tant que le technicien ne l'a pas enlevé dans les Paramètres", async () => {
    const { lirePreferences } = await vi.importActual<typeof import("@/lib/preferences")>("@/lib/preferences");
    expect(lirePreferences(null).recommanderParDefaut).toBe(true);
    // Application GPS : pas encore choisie d'origine ; un choix inconnu est ignoré.
    expect(lirePreferences(null).gps).toBeNull();
    expect(lirePreferences(JSON.stringify({ v: 2, gps: "waze" })).gps).toBe("waze");
    expect(lirePreferences(JSON.stringify({ v: 2, gps: "autre" })).gps).toBeNull();
    // Un ancien réglage enregistré « décoché » n'était pas un choix : il passe à coché.
    expect(lirePreferences(JSON.stringify({ sombre: true, recommanderParDefaut: false })).recommanderParDefaut).toBe(true);
    // Décoché depuis les Paramètres après ce changement : respecté.
    expect(lirePreferences(JSON.stringify({ v: 2, recommanderParDefaut: false })).recommanderParDefaut).toBe(false);
  });
});

it("affiche et modifie les quantités réelles de deux robots sans les uniformiser", () => {
  function Quantites() {
    const [pieces,setPieces]=useState<Piece[]>([{reference:'AB12',designation:'Joint',quantite:2,aRecommander:false,equipementId:'vms1'},{reference:'AB12',designation:'Joint',quantite:1,aRecommander:false,equipementId:'vms2'}]);
    return <SelecteurPieces pieces={pieces} onChange={setPieces} garantie={false} contexte={{robots:vms,autre:false,date:'2026-12-29',historique:[]}} />;
  }
  render(<Quantites/>);
  expect(screen.getByText('VMS 1 : 2 · VMS 2 : 1')).toBeVisible();
  ouvrir();
  const a=screen.getByLabelText('Quantité VMS 1 de la pièce 1');
  const b=screen.getByLabelText('Quantité VMS 2 de la pièce 1');
  expect(a).toHaveValue(2); expect(b).toHaveValue(1);
  fireEvent.change(b,{target:{value:'3'}});
  expect(a).toHaveValue(2); expect(b).toHaveValue(3);
});
