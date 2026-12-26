import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ ajouter: vi.fn(), redonner: vi.fn(), remettre: vi.fn(), ecriture: true }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({ options, useSearch: () => ({}), useNavigate: () => vi.fn() }),
}));
vi.mock("@/lib/store", () => ({
  useStore: () => ({ profil: { id: "victor", nomComplet: "Victor Deshayes", role: "tech", inspection: null }, catalogue: [] }),
  useRecherchePieces: () => ({ resultats: [], actif: false, chargement: false }),
}));
vi.mock("@/lib/preferences", () => ({ usePreferences: () => ({ preferences: { recommanderParDefaut: false } }) }));
vi.mock("@/components/scan-piece-dialog", () => ({ ScanPieceDialog: () => null }));
vi.mock("@/components/piece-catalogue-dialog", () => ({ PieceCatalogueDialog: () => null }));

import { SelecteurPieces } from "@/components/pieces-intervention";
import { ContexteARedonner, type ValeurARedonner } from "@/lib/a-redonner";
import { Route } from "@/routes/_authenticated/a-redonner";
import { avecEmprunts, colleguesPret, empruntsDe, filtrerARedonner, libellePieceARedonner, nombreARedonner, phraseRestitution, piecesAEnregistrer, planEmprunts, type ContextePieces, type Piece, type PieceARedonner } from "@/lib/traite";

const Page = Route.options.component as ComponentType;
const EQUIPE = [
  { id: "sophie", nom: "Sophie Bureau", couleur: null, role: "secretaire" as const },
  { id: "victor", nom: "Victor Deshayes", couleur: null, role: "tech" as const },
  { id: "aurelien", nom: "Aurélien Martin", couleur: null, role: "tech" as const },
];
const ligne = (plus: Partial<PieceARedonner> = {}): PieceARedonner => ({ id: "l1", emprunteurId: "victor", emprunteur: "Victor Deshayes", preteurId: "aurelien", preteur: "Aurélien Martin", reference: "92745101", designation: "Électrovanne", quantite: 2, rendue: false, creeLe: "2026-12-20T10:00:00Z", rendueLe: null, interventionId: "i1", fermeNom: "GAEC LE BRETON", ...plus });
const refus = () => Promise.reject(new Error("non"));
const valeur = (lignes: PieceARedonner[]): ValeurARedonner => ({ charge: true, disponible: true, ecriture: etat.ecriture, lignes, equipe: EQUIPE, couleurs: {}, aRendre: 0, ajouter: etat.ajouter, redonner: etat.redonner, remettre: etat.remettre });

beforeEach(() => {
  etat.ecriture = true;
  etat.ajouter.mockReset().mockResolvedValue(undefined);
  etat.redonner.mockReset().mockResolvedValue(undefined);
  etat.remettre.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("Pièces empruntées : règles", () => {
  const piece = (plus: Partial<Piece>): Piece => ({ reference: "AB12", designation: "Joint", quantite: 1, aRecommander: true, ...plus });

  it("une pièce empruntée posée sur deux robots donne une seule ligne à redonner, quantités additionnées", () => {
    const preteur = { id: "aurelien", nom: "Aurélien Martin" };
    expect(empruntsDe([piece({ equipementId: "vms1", empruntA: preteur, quantite: 2 }), piece({ equipementId: "vms2", empruntA: preteur }), piece({ reference: "ZZ9" }), piece({ reference: " ", empruntA: preteur })])).toEqual([
      { reference: "AB12", designation: "Joint", quantite: 3, preteurId: "aurelien" },
    ]);
  });

  it("une modification ne crée pas de doublon, retire l'emprunt annulé et ne touche jamais une pièce déjà redonnée", () => {
    const existantes = [
      { id: "a", reference: "AB12", designation: "Joint", quantite: 1, preteurId: "aurelien", rendue: false },
      { id: "b", reference: "CD34", designation: "Vérin", quantite: 1, preteurId: "aurelien", rendue: false },
      { id: "c", reference: "EF56", designation: "Capteur", quantite: 1, preteurId: "aurelien", rendue: true },
    ];
    const plan = planEmprunts(existantes, [
      { reference: "ab 12", designation: "Joint", quantite: 2, preteurId: "aurelien" },
      { reference: "EF56", designation: "Capteur", quantite: 1, preteurId: "aurelien" },
      { reference: "GH78", designation: "", quantite: 1, preteurId: "paul" },
    ]);
    expect(plan.modifier).toEqual([{ id: "a", quantite: 2, designation: "Joint" }]);
    expect(plan.retirer).toEqual(["b"]);
    expect(plan.ajouter).toEqual([{ reference: "GH78", designation: "", quantite: 1, preteurId: "paul" }]);
    // Rejouer le même envoi ne change plus rien.
    expect(planEmprunts([{ id: "a", reference: "AB12", designation: "Joint", quantite: 1, preteurId: "aurelien", rendue: false }], [{ reference: "AB12", designation: "Joint", quantite: 1, preteurId: "aurelien" }])).toEqual({ ajouter: [], modifier: [], retirer: [] });
  });

  it("filtre « Je dois redonner » / « On me doit » et compte la pastille", () => {
    const lignes = [ligne(), ligne({ id: "l2", emprunteurId: "aurelien", preteurId: "victor" }), ligne({ id: "l3", rendue: true })];
    expect(filtrerARedonner(lignes, "je-dois", "victor").map((l) => l.id)).toEqual(["l1", "l3"]);
    expect(filtrerARedonner(lignes, "on-me-doit", "victor").map((l) => l.id)).toEqual(["l2"]);
    expect(filtrerARedonner(lignes, "tout", "victor")).toHaveLength(3);
    expect(nombreARedonner(lignes, "victor")).toBe(1);
  });

  it("écrit la pièce et la question de confirmation comme demandé", () => {
    expect(libellePieceARedonner(ligne())).toBe("2 × [92745101] Électrovanne");
    expect(libellePieceARedonner(ligne({ reference: "", designation: "Flexible" }))).toBe("2 × Flexible");
    expect(phraseRestitution(ligne())).toBe("Victor a bien redonné 2 × Électrovanne à Aurélien ?");
  });

  it("l'emprunt reste interne : il ne fait pas partie des pièces enregistrées sur le rapport (PDF, mail)", () => {
    const contexte: ContextePieces = { robots: [{ id: "vms1", nom: "VMS 1", miseEnRoute: null }], autre: false, date: "2026-12-22", historique: [] };
    expect(piecesAEnregistrer([piece({ empruntA: { id: "aurelien", nom: "Aurélien Martin" } })], contexte)[0]).not.toHaveProperty("empruntA");
  });

  it("propose les autres techniciens d'abord, jamais soi-même", () => {
    expect(colleguesPret(EQUIPE, "victor").map((m) => m.id)).toEqual(["aurelien", "sophie"]);
  });

  it("en modification, repose l'emprunt encore en attente sur la pièce, pas celui déjà redonné", () => {
    const pieces = avecEmprunts([piece({}), piece({ reference: "CD34" })], [ligne({ reference: "ab12" }), ligne({ reference: "CD34", rendue: true })]);
    expect(pieces[0]?.empruntA).toEqual({ id: "aurelien", nom: "Aurélien Martin" });
    expect(pieces[1]?.empruntA).toBeUndefined();
  });
});

describe("Icône « Pièce empruntée » dans une intervention", () => {
  function Essai({ suivi }: { suivi: (p: Piece[]) => void }) {
    const [pieces, setPieces] = useState<Piece[]>([{ reference: "AB12", designation: "Joint", quantite: 1, aRecommander: false }]);
    const contexte: ContextePieces = { robots: [{ id: "vms1", nom: "VMS 1", miseEnRoute: null }], autre: false, date: "2026-12-22", historique: [] };
    suivi(pieces);
    return (
      <ContexteARedonner.Provider value={valeur([])}>
        <SelecteurPieces pieces={pieces} onChange={setPieces} garantie={false} contexte={contexte} />
      </ContexteARedonner.Provider>
    );
  }

  it("note le collègue prêteur sur la pièce, affiche « Prêt : Aurélien », puis « Ma propre pièce » retire l'emprunt", async () => {
    let pieces: Piece[] = [];
    render(<Essai suivi={(p) => (pieces = p)} />);
    expect(screen.queryByText(/Prêt :/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pièce 1 empruntée à un collègue" }));
    const choix = await screen.findByRole("dialog");
    expect(within(choix).getByText("Empruntée à quel collègue ?")).toBeInTheDocument();
    expect(within(choix).queryByRole("button", { name: /Victor/ })).not.toBeInTheDocument();
    fireEvent.click(within(choix).getByRole("button", { name: /Aurélien Martin/ }));
    expect(pieces[0]?.empruntA).toEqual({ id: "aurelien", nom: "Aurélien Martin" });
    const badge = screen.getByRole("button", { name: "Pièce 1 empruntée à Aurélien Martin : changer ou retirer" });
    expect(badge).toHaveTextContent("Prêt : Aurélien");

    fireEvent.click(badge);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Annuler / Ma propre pièce" }));
    expect(pieces[0]?.empruntA).toBeNull();
    expect(empruntsDe(pieces)).toEqual([]);
  });
});

describe("Page « Pièces à redonner »", () => {
  const afficher = (lignes: PieceARedonner[]) =>
    render(
      <ContexteARedonner.Provider value={valeur(lignes)}>
        <Page />
      </ContexteARedonner.Provider>,
    );

  it("valide le nom tapé dans la recherche sans référence ni création au catalogue", async () => {
    afficher([]);
    fireEvent.click(screen.getByRole("button", { name: "Ajout manuel" }));
    const fenetre = within(screen.getByRole("dialog"));
    const bouton = fenetre.getByRole("button", { name: "Ajouter à redonner" });
    expect(bouton).toBeDisabled();
    fireEvent.change(fenetre.getByRole("combobox"), { target: { value: "  Flexible inconnu  " } });
    fireEvent.click(fenetre.getByRole("radio", { name: "Aurélien Martin" }));
    expect(bouton).toBeEnabled();
    fireEvent.click(bouton);
    expect(etat.ajouter).toHaveBeenCalledExactlyOnceWith({ reference: "", designation: "Flexible inconnu", quantite: 1, preteurId: "aurelien" });
    await screen.findByRole("heading", { name: "Pièces à redonner" });
  });

  it("effacer la recherche ne permet pas d'ajouter une pièce vide", () => {
    afficher([]);
    fireEvent.click(screen.getByRole("button", { name: "Ajout manuel" }));
    const fenetre = within(screen.getByRole("dialog"));
    fireEvent.change(fenetre.getByRole("combobox"), { target: { value: "Joint" } });
    fireEvent.click(fenetre.getByRole("radio", { name: "Aurélien Martin" }));
    fireEvent.click(fenetre.getByRole("button", { name: "Effacer la recherche" }));
    expect(fenetre.getByRole("button", { name: "Ajouter à redonner" })).toBeDisabled();
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("« Redonnée » ne valide jamais seul : il faut confirmer avec « Valider »", () => {
    afficher([ligne()]);
    expect(screen.getByText("2 × [92745101] Électrovanne")).toBeInTheDocument();
    expect(screen.getByText(/GAEC LE BRETON/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Redonnée" }));
    expect(etat.redonner).not.toHaveBeenCalled();
    const fenetre = screen.getByRole("alertdialog");
    expect(within(fenetre).getByText("Victor a bien redonné 2 × Électrovanne à Aurélien ?")).toBeInTheDocument();
    fireEvent.click(within(fenetre).getByRole("button", { name: "Annuler" }));
    expect(etat.redonner).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Redonnée" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Valider" }));
    expect(etat.redonner).toHaveBeenCalledExactlyOnceWith("l1");
  });

  it("l'historique demande une confirmation avant de remettre une pièce en attente", () => {
    afficher([ligne({ rendue: true, rendueLe: "2026-12-22T08:00:00Z" })]);
    fireEvent.click(screen.getByRole("button", { name: /Historique — Pièces redonnées \(1\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Remettre en attente" }));
    expect(etat.remettre).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remettre en attente" }));
    expect(etat.remettre).toHaveBeenCalledExactlyOnceWith("l1");
  });

  it("en consultation Super-Admin : aucun bouton d'action", () => {
    etat.ecriture = false;
    afficher([ligne()]);
    expect(screen.getByText("Mode Super-Admin : consultation seule.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Redonnée" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ajout manuel/ })).not.toBeInTheDocument();
  });
});
