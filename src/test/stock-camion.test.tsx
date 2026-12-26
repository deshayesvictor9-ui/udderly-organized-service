import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ recevoir: vi.fn(), annuler: vi.fn(), ajuster: vi.fn(), retirer: vi.fn(), ecriture: true, recherche: {} as Record<string, unknown> }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({ options, useSearch: () => etat.recherche, useNavigate: () => vi.fn() }),
}));
vi.mock("@/lib/store", () => ({
  useStore: () => ({ profil: { id: "victor", nomComplet: "Victor Deshayes", role: "tech", superAdmin: false, inspection: null }, catalogue: [] }),
  useRecherchePieces: () => ({ resultats: [], actif: false, chargement: false }),
}));

import { ContexteStockCamion, type ValeurStockCamion } from "@/lib/stock-camion";
import { clePiece, commandesVoulues, filtrerStock, phraseReception, planCommandes, posesHorsEmprunt, stockApres, type CommandeCamion, type LigneStock } from "@/lib/stock-regles";
import { Route } from "@/routes/_authenticated/stock-camion";
import { basculerMenu, deplacerMenu, menuVisible, navPreferencesDe, ongletsAutorises, reglageBarre, reglageMenu } from "@/lib/traite";

const Page = Route.options.component as ComponentType;
const commande = (plus: Partial<CommandeCamion> = {}): CommandeCamion => ({ id: "c1", reference: "92745101", designation: "Électrovanne", quantite: 2, recue: false, creeLe: "2026-12-20T10:00:00Z", recueLe: null, fermeNom: "GAEC LE BRETON", ...plus });
const ligneStock = (plus: Partial<LigneStock> = {}): LigneStock => ({ id: "s1", reference: "AB12", designation: "Joint", quantite: 3, majLe: "2026-12-20T10:00:00Z", ...plus });
const refus = () => Promise.reject(new Error("non"));
const valeur = (plus: Partial<ValeurStockCamion> = {}): ValeurStockCamion => ({ charge: true, disponible: true, ecriture: etat.ecriture, attente: [], recues: [], stock: [], aRecevoir: 0, recevoir: etat.recevoir, annulerReception: etat.annuler, ajouter: refus, ajuster: etat.ajuster, retirer: etat.retirer, ...plus });
const afficher = (v: ValeurStockCamion) =>
  render(
    <ContexteStockCamion.Provider value={v}>
      <Page />
    </ContexteStockCamion.Provider>,
  );
const aucune = () => null;

beforeEach(() => {
  etat.ecriture = true;
  etat.recherche = {};
  for (const f of [etat.recevoir, etat.annuler, etat.ajuster, etat.retirer]) f.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("Stock camion : règles", () => {
  it("la clé d'une pièce est sa fiche catalogue, sinon sa référence normalisée, sinon son nom normalisé", () => {
    expect(clePiece({ partId: "id-1", reference: "ab 12", designation: "Joint" })).toBe("id-1");
    expect(clePiece({ partId: null, reference: "ab 12", designation: "Joint" })).toBe("ref:AB12");
    expect(clePiece({ reference: "", designation: "  Électrovanne   3 voies " })).toBe("name:electrovanne 3 voies");
  });

  it("seules les pièces « À commander » partent en « à recevoir », une ligne par pièce même posée sur deux robots", () => {
    const pieces = [
      { reference: "AB12", designation: "Joint", quantite: 2, aRecommander: true },
      { reference: "ab 12", designation: "Joint", quantite: 1, aRecommander: true },
      { reference: "CD34", designation: "Vérin", quantite: 1, aRecommander: false },
    ];
    expect(commandesVoulues(pieces, aucune)).toEqual([{ cle: "ref:AB12", partId: null, reference: "AB12", designation: "Joint", quantite: 3 }]);
  });

  it("rejouer l'envoi ne crée aucun doublon ; une pièce « À commander » ajoutée ensuite crée seulement la ligne manquante ; une pièce reçue n'est jamais touchée", () => {
    const voulues = commandesVoulues([{ reference: "AB12", designation: "Joint", quantite: 3, aRecommander: true }], aucune);
    const existantes = [{ id: "a", cle: "ref:AB12", quantite: 3, recue: false }];
    expect(planCommandes(existantes, voulues)).toEqual({ ajouter: [], modifier: [], retirer: [] });
    const apres = commandesVoulues([{ reference: "AB12", designation: "Joint", quantite: 3, aRecommander: true }, { reference: "EF56", designation: "Capteur", quantite: 1, aRecommander: true }], aucune);
    expect(planCommandes(existantes, apres).ajouter.map((p) => p.cle)).toEqual(["ref:EF56"]);
    const recue = [{ id: "r", cle: "ref:AB12", quantite: 3, recue: true }];
    expect(planCommandes(recue, voulues)).toEqual({ ajouter: [], modifier: [], retirer: [] });
    expect(planCommandes(recue, [])).toEqual({ ajouter: [], modifier: [], retirer: [] });
  });

  it("une pose sort du camion sauf la part empruntée à un collègue, et le stock ne passe jamais sous 0", () => {
    const pieces = [{ reference: "AB12", designation: "Joint", quantite: 3 }, { reference: "CD34", designation: "Vérin", quantite: 1 }];
    expect(posesHorsEmprunt(pieces, [{ reference: "ab12", quantite: 1 }, { reference: "CD34", quantite: 1 }], aucune).map((p) => [p.cle, p.quantite])).toEqual([["ref:AB12", 2]]);
    expect(stockApres(1, -3)).toBe(0);
    expect(stockApres(2, 3)).toBe(5);
  });

  it("« En stock » masque les ruptures, « Tout voir » les montre, la recherche porte sur la référence et la désignation", () => {
    const lignes = [ligneStock(), ligneStock({ id: "s2", reference: "CD34", designation: "Vérin", quantite: 0 })];
    expect(filtrerStock(lignes, "", false).map((l) => l.id)).toEqual(["s1"]);
    expect(filtrerStock(lignes, "", true).map((l) => l.id)).toEqual(["s1", "s2"]);
    expect(filtrerStock(lignes, "verin", true).map((l) => l.id)).toEqual(["s2"]);
    expect(filtrerStock(lignes, "ab 12", true).map((l) => l.id)).toEqual(["s1"]);
  });
});

describe("Mes onglets & menu : règles", () => {
  const tech = { role: "tech" as const, superAdmin: false };

  it("« Stock camion » est activé par défaut, proposé pour la barre du bas, et Paramètres ne peut jamais être masqué", () => {
    const menu = reglageMenu(null, tech);
    expect(menu.find((l) => l.id === "stock-camion")?.visible).toBe(true);
    expect(menuVisible(menu)).toContain("stock-camion");
    expect(ongletsAutorises(tech)).toContain("stock-camion");
    expect(ongletsAutorises(tech, menuVisible(menu))).toContain("stock-camion");
    expect(basculerMenu(menu, "parametres").find((l) => l.id === "parametres")?.visible).toBe(true);
    expect(reglageMenu({ masques: ["parametres"] }, tech).find((l) => l.id === "parametres")?.visible).toBe(true);
    expect(navPreferencesDe(menu, tech)).toBeNull();
  });

  it("activer, masquer et réordonner sont gardés puis relus à l'identique, et appliqués à la barre du bas", () => {
    let menu = reglageMenu(null, tech);
    menu = basculerMenu(menu, "chronologie");
    menu = deplacerMenu(menu, "messages", -1);
    const garde = navPreferencesDe(menu, tech);
    expect(garde?.actifs).toEqual([]);
    expect(garde?.masques).toEqual(["chronologie"]);
    expect(reglageMenu(JSON.parse(JSON.stringify(garde)), tech)).toEqual(menu);
    const visibles = menuVisible(menu);
    expect(visibles.indexOf("messages")).toBeLessThan(visibles.indexOf("astreinte"));
    expect(ongletsAutorises(tech, visibles)).toContain("stock-camion");
    // « Chronologie » masquée quitte la barre d'origine, complétée sans jamais la faire revenir.
    expect(reglageBarre(null, tech, visibles).onglets).toEqual(["fermes", "preventifs", "messages"]);
    expect(reglageBarre({ onglets: ["chronologie", "stock-camion", "fermes", "messages"] }, tech, visibles).onglets).toEqual(["stock-camion", "fermes", "messages"]);
  });

  it("active aussi le stock avec les anciens réglages, mais conserve un masquage explicite", () => {
    expect(reglageMenu({ ordre: ["messages"], actifs: [], masques: [] }, tech).find((l) => l.id === "stock-camion")?.visible).toBe(true);
    const masque = basculerMenu(reglageMenu(null, tech), "stock-camion");
    const prefs = navPreferencesDe(masque, tech);
    expect(prefs?.masques).toEqual(["stock-camion"]);
    expect(reglageMenu(prefs, tech).find((l) => l.id === "stock-camion")?.visible).toBe(false);
    expect(reglageMenu(null, tech).find((l) => l.id === "stock-camion")?.visible).toBe(true);
  });

  it("les droits du rôle passent avant le réglage gardé, et un nouvel onglet prend sa place d'origine", () => {
    const ancien = { ordre: ["stats", "super-admin", "messages", "a-redonner", "fermes", "preventifs", "a-faire", "compresseurs", "optitraite", "chronologie", "astreinte", "parametres"] };
    // Stats et Super-Admin sont ignorés pour un technicien ; « Stock camion », absent de l'ancien réglage, se range après « Pièces à redonner ».
    expect(reglageMenu(ancien, tech).map((l) => l.id)).toEqual(["messages", "a-redonner", "stock-camion", "fermes", "preventifs", "a-faire", "compresseurs", "optitraite", "chronologie", "documents", "agenda", "astreinte", "parametres"]);
    expect(reglageMenu(null, tech).map((l) => l.id)).not.toContain("secretariat");
    expect(reglageMenu(null, { role: "secretaire", superAdmin: false }).slice(0, 2).map((l) => l.id)).toEqual(["fermes", "secretariat"]);
    expect(reglageMenu(null, { role: "tech", superAdmin: true }).map((l) => l.id)).toEqual(expect.arrayContaining(["stats", "secretariat", "super-admin"]));
  });
});

describe("Page « Pièces reçues / Stock camion »", () => {
  it("« Reçue » ne valide jamais seul : la confirmation en deux temps est obligatoire", () => {
    afficher(valeur({ attente: [commande()], aRecevoir: 1 }));
    const ligne = within(screen.getByRole("list", { name: "Pièces à recevoir" })).getByRole("listitem");
    expect(ligne.textContent).toContain("2 × 92745101 — Électrovanne");
    expect(ligne.textContent).toContain("GAEC LE BRETON");
    fireEvent.click(within(ligne).getByRole("button", { name: "Reçue" }));
    expect(etat.recevoir).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog").textContent).toContain(phraseReception(commande()));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(etat.recevoir).not.toHaveBeenCalled();
    fireEvent.click(within(ligne).getByRole("button", { name: "Reçue" }));
    fireEvent.click(screen.getByRole("button", { name: "Valider — Mis dans mon camion" }));
    expect(etat.recevoir).toHaveBeenCalledExactlyOnceWith("c1");
  });

  it("l'historique permet d'annuler une réception, seulement après confirmation", () => {
    afficher(valeur({ recues: [commande({ recue: true, recueLe: "2026-12-22T08:00:00Z" })] }));
    fireEvent.click(screen.getByRole("button", { name: /Historique — Pièces reçues \(1\)/ }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler la réception" }));
    expect(etat.annuler).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Annuler la réception" }));
    expect(etat.annuler).toHaveBeenCalledExactlyOnceWith("c1");
  });

  it("« Mon stock camion » : − et + ajustent d'une unité, la corbeille demande confirmation, les ruptures n'apparaissent qu'avec « Tout voir »", () => {
    etat.recherche = { vue: "stock" };
    const stock = [ligneStock(), ligneStock({ id: "s2", reference: "CD34", designation: "Vérin", quantite: 0 })];
    const { unmount } = afficher(valeur({ stock }));
    const liste = screen.getByRole("list", { name: "Pièces de mon camion" });
    expect(within(liste).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 1 : Joint" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer 1 : Joint" }));
    expect(etat.ajuster.mock.calls).toEqual([["s1", 1], ["s1", -1]]);
    fireEvent.click(screen.getByRole("button", { name: "Retirer du camion : Joint" }));
    expect(etat.retirer).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Retirer du camion" }));
    expect(etat.retirer).toHaveBeenCalledExactlyOnceWith("s1");
    unmount();
    etat.recherche = { vue: "stock", tout: true };
    afficher(valeur({ stock }));
    expect(within(screen.getByRole("list", { name: "Pièces de mon camion" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Retirer 1 : Vérin" })).toHaveProperty("disabled", true);
  });

  it("en lecture seule Super-Admin, aucune action n'est proposée", () => {
    etat.ecriture = false;
    etat.recherche = { vue: "stock" };
    afficher(valeur({ stock: [ligneStock()], attente: [commande()] }));
    expect(screen.getByText("Mode Super-Admin : consultation seule.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ajouter une pièce" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ajouter 1 : Joint" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retirer du camion : Joint" })).toBeNull();
  });
});
