import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({ useStore: () => ({ catalogue: [], catalogueCharge: true, chercherPieceScannee: vi.fn(), profil: { id: "u", role: "tech", superAdmin: false }, equipe: [] }) }));
vi.mock("@/components/recherche-pieces", () => ({ RecherchePieces: () => null }));
vi.mock("@/components/emprunt-piece", () => ({ EmpruntPiece: () => null }));
vi.mock("@/components/scan-piece-dialog", () => ({ ScanPieceDialog: () => null }));
vi.mock("@/components/piece-catalogue-dialog", () => ({ PieceCatalogueDialog: () => null }));

import { SelecteurPieces } from "@/components/pieces-intervention";
import { bilanFacturation, factureAEnregistrer, FACTURE_VIDE, toutEffectif, normaliserReference, piecesAEnregistrer, piecesDecidees, prixSousSeuil, reporterAjout, textePieces, voitPrixAFacturer, type ContextePieces, type Piece, type RegleFacturation, type SaisieEditable } from "@/lib/traite";

afterEach(cleanup);

const piece = (reference: string, plus: Partial<Piece> = {}): Piece => ({ reference, designation: reference, quantite: 1, aRecommander: false, ...plus });
const regle: RegleFacturation = { toutFacturer: false, dureeComptee: false, sousSeuil: new Set([normaliserReference("Joint")]) };
const robots = [{ id: "vms1", nom: "VMS 1", miseEnRoute: null }];
const contexte = (facturation: RegleFacturation): ContextePieces => ({ robots, autre: true, date: "2026-12-30", historique: [], facturation });
const statut = (p: Piece, facturation = regle) => piecesAEnregistrer([p], contexte(facturation))[0]!;

describe("règle « Garantie » ou « À facturer »", () => {
  it("seuil : connu, au-dessus de 0 et strictement sous 50 €", () => {
    expect([49.99, 50, 0, null, undefined].map(prixSousSeuil)).toEqual([true, false, false, false, false]);
  });

  it("garantie par défaut ; à facturer sous le seuil, hors robot ou en mode 100 %", () => {
    expect(statut(piece("Pompe", { equipementId: "vms1" }))).toMatchObject({ aFacturer: false, sousGarantie: true });
    expect(statut(piece("Joint", { equipementId: "vms1" }))).toMatchObject({ aFacturer: true, sousGarantie: false, garantieAuto: false });
    expect(statut(piece("Pompe", { equipementId: null })).aFacturer).toBe(true);
    expect(statut(piece("Pompe", { equipementId: "vms1" }), { ...regle, toutFacturer: true }).aFacturer).toBe(true);
  });

  it("le choix du technicien l'emporte, dans les deux sens, et la garantie remet le temps à zéro", () => {
    expect(statut(piece("Joint", { equipementId: "vms1", aFacturer: false, tempsFacturableMinutes: 20 }))).toMatchObject({ aFacturer: false, tempsFacturableMinutes: 0 });
    expect(statut(piece("Pompe", { equipementId: "vms1", aFacturer: true, tempsFacturableMinutes: 20 }))).toMatchObject({ aFacturer: true, tempsFacturableMinutes: 20 });
  });

  it("« Marquer fait » applique la même règle", () => {
    expect(piecesDecidees([piece("Joint"), piece("Pompe")], regle).map((p) => [p.aFacturer, p.sousGarantie])).toEqual([[true, false], [false, true]]);
  });
});

describe("total main-d'œuvre à facturer", () => {
  const pieces = [piece("Joint", { aFacturer: true, tempsFacturableMinutes: 20 }), piece("Pompe", { aFacturer: false, tempsFacturableMinutes: 0 })];

  it("3 h sur le robot, une pièce facturée en 20 min : 20 min seulement", () => {
    expect(bilanFacturation({ pieces, dureeMinutes: 180, toutFacturer: false, horsRobotFacture: null }).minutes).toBe(20);
  });

  it("ajoute le temps hors robot, saisi à part", () => {
    const horsRobot = { type: "HN" as const, precision: "", description: "Vanne", minutes: 45 };
    expect(bilanFacturation({ pieces, dureeMinutes: 180, toutFacturer: false, horsRobotFacture: horsRobot }).minutes).toBe(65);
  });

  it("mode 100 % : la durée totale, sans ajouter les temps par pièce", () => {
    expect(bilanFacturation({ pieces, dureeMinutes: 90, toutFacturer: true, horsRobotFacture: null }).minutes).toBe(90);
  });

  it("préventif 100 % sans temps passé : les temps par pièce", () => {
    expect(bilanFacturation({ pieces, dureeMinutes: null, toutFacturer: true, horsRobotFacture: null }).minutes).toBe(20);
  });

  it("interrupteur hors robot éteint : rien n'est enregistré", () => {
    const saisie = { ...FACTURE_VIDE, type: "OCC" as const, minutes: "30" };
    expect(factureAEnregistrer(saisie, false).horsRobot).toBeNull();
    expect(factureAEnregistrer({ ...saisie, horsRobot: true }, false).horsRobot).toMatchObject({ type: "OCC", minutes: 30 });
  });

  it("la copie pour Codial porte le total, et les anciens rapports restent comme avant", () => {
    expect(textePieces({ pieces, dureeMinutes: 180, toutFacturer: false, horsRobotFacture: null })).toContain("Total main-d'œuvre à facturer : 20 min");
    expect(textePieces({ pieces: [piece("Pompe")] })).toBe("Pompe x 1 - Pompe");
  });
});

it("prix des pièces à facturer : secrétariat et comptes autorisés, pas les autres techniciens", () => {
  expect(voitPrixAFacturer({ role: "secretaire", superAdmin: false })).toBe(true);
  expect(voitPrixAFacturer({ role: "admin", superAdmin: false })).toBe(true);
  expect(voitPrixAFacturer({ role: "tech", superAdmin: false, nomComplet: "Andy Viot" })).toBe(false);
});

describe("bouton sur la pièce", () => {
  function Saisie() {
    const [pieces, setPieces] = useState<Piece[]>([]);
    return (
      <>
        <SelecteurPieces pieces={pieces} onChange={setPieces} garantie={false} contexte={{ ...contexte(regle), autre: false }} />
        <output>{JSON.stringify(pieces)}</output>
      </>
    );
  }

  it("pièce sous le seuil : « À facturer », badge et temps ; repassée en garantie, le tiroir disparaît", () => {
    render(<Saisie />);
    fireEvent.click(screen.getByRole("button", { name: "Saisir à la main" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Référence de la pièce 1" }), { target: { value: "Joint" } });
    expect(screen.getByRole("radio", { name: "À facturer" })).toBeChecked();
    expect(screen.getByText("Prix < 50 € (hors garantie)")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Garantie" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "20 min" }));
    expect(screen.getByRole("status", { hidden: false, name: "" }).textContent).toContain('"tempsFacturableMinutes":20');
    fireEvent.click(screen.getByRole("radio", { name: "Garantie" }));
    expect(screen.queryByRole("button", { name: "20 min" })).not.toBeInTheDocument();
    expect(screen.getByRole("status", { hidden: false, name: "" }).textContent).toContain('"tempsFacturableMinutes":0');
  });
});

it("reprise après coupure avec un ajout : le temps, le choix et le hors robot du brouillon ne sont pas perdus", () => {
  // Envoi interrompu : le rapport est créé, ni les détails de facturation ni ceux de l'intervention ne le sont.
  const enregistre: SaisieEditable = { equipementIds: ["vms1"], autre: false, autreLibelle: "", type: "depannage", date: "2026-12-30", heures: "3", minutes: "0", compteRendu: "Joint changé", remarques: "", visite: null, heureDebut: "", heureFin: "", astreinte: false, pieces: [piece("Joint")], photosGardees: [], clientPresent: true };
  const facture = { ...FACTURE_VIDE, horsRobot: true, type: "HN" as const, minutes: "45" };
  const { saisie } = reporterAjout(enregistre, { ...enregistre, compteRendu: "Joint changé\nEssai fait", pieces: [piece("Joint", { aFacturer: true, tempsFacturableMinutes: 20 })], facture });
  expect(saisie.pieces).toHaveLength(1);
  expect(saisie.pieces[0]).toMatchObject({ aFacturer: true, tempsFacturableMinutes: 20 });
  expect(saisie.facture).toMatchObject({ horsRobot: true, type: "HN", minutes: "45" });
});


describe("retrait du mode 100 % des nouvelles saisies", () => {
  it("ne facture pas automatiquement toute la durée, même hors robot", () => {
    expect(toutEffectif(FACTURE_VIDE)).toBe(false);
    expect(bilanFacturation({ pieces: [], dureeMinutes: 120, toutFacturer: toutEffectif(FACTURE_VIDE), horsRobotFacture: { type: "HN", precision: "", description: "Lavage", minutes: 15 } }).minutes).toBe(15);
  });

  it("préserve le calcul d'un ancien rapport en mode 100 %", () => {
    expect(toutEffectif({ tout: true })).toBe(true);
    expect(toutEffectif({ tout: false })).toBe(false);
  });
});
