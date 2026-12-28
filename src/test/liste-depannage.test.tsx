import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const FERMES = [
  { id: "f-breton", nom: "GAEC LE BRETON", commune: "Vire", adresse: "1 rue du Lait, 14500 Vire", secteur: "" },
  { id: "f-vesquerie", nom: "DE LA VESQUERIE", commune: "Sartilly", adresse: "La Vesquerie, 50530 Sartilly", secteur: "" },
];
const etat = vi.hoisted(() => ({ supprimer: vi.fn(), ajouter: vi.fn(), modifier: vi.fn(), lierFerme: vi.fn(), cocher: vi.fn(), naviguer: vi.fn(), equipements: [] as { id: string; nom: string; fermeId: string }[], rappels: [] as { id: string; equipementId: string; description: string; auteur: string; date: string }[], prisParId: null as string | null, fermeId: null as string | null, contenu: "Ferme Martin — bras bloqué", ecriture: true, fait: false, pathname: "/a-faire", inspection: false }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({ options, useSearch: () => ({}), useNavigate: () => etat.naviguer }),
  Link: () => null,
  useLocation: () => etat.pathname,
  useParams: () => ({}),
  useNavigate: () => etat.naviguer,
}));
vi.mock("@/lib/store", () => ({ useStore: () => ({ profil: { id: "victor", nomComplet: "Victor Deshayes", role: "tech", inspection: etat.inspection }, fermes: FERMES, equipements: etat.equipements, tousEquipements: etat.equipements, rappels: etat.rappels }) }));
vi.mock("@/lib/preferences", () => ({ usePreferences: () => ({ preferences: {} }) }));
vi.mock("@/lib/chat", () => ({ useChat: () => ({ totalNonLus: 0 }) }));
vi.mock("@/components/chat", () => ({ PastilleNonLus: () => null }));
vi.mock("@/lib/a-faire", () => ({ useAFaire: () => ({
  charge: true, disponible: true, ecriture: etat.ecriture, couleurs: {},
  lignes: [{ id: "depannage-1", contenu: etat.contenu, fait: etat.fait, faitPar: "Victor", faitParId: "victor", faitLe: null, creePar: "Victor", creeLe: "2026-12-22", prisParId: etat.prisParId, prisPar: etat.prisParId ? "Victor" : "", prisLe: null, fermeId: etat.fermeId }],
  ajouter: etat.ajouter, modifier: etat.modifier, lierFerme: etat.lierFerme, cocher: etat.cocher, prendre: vi.fn(), supprimer: etat.supprimer, effacerCochees: vi.fn(),
}) }));
import { BarreBasse } from "@/components/barre-basse";
import { Route } from "@/routes/_authenticated/a-faire";
const Liste = Route.options.component as ComponentType;

beforeEach(() => {
  etat.ecriture = true; etat.fait = false; etat.pathname = "/a-faire"; etat.inspection = false;
  etat.supprimer.mockReset().mockResolvedValue(undefined);
  etat.ajouter.mockReset().mockResolvedValue(undefined);
  etat.modifier.mockReset().mockResolvedValue(undefined);
  etat.lierFerme.mockReset().mockResolvedValue(undefined);
  etat.cocher.mockReset().mockResolvedValue(undefined);
  etat.naviguer.mockReset();
  etat.equipements = [];
  etat.rappels = [];
  window.localStorage.clear();
  etat.prisParId = null; etat.fermeId = null; etat.contenu = "Ferme Martin — bras bloqué";
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe("Plus de la barre basse", () => {
  it("donne directement la saisie d'une ligne sans demander de ferme", () => {
    render(<><Liste /><BarreBasse /></>);
    const champ = screen.getByRole("textbox", { name: "Dépannage à faire" });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un dépannage" }));
    expect(champ).toHaveFocus();
    expect(champ.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "instant" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.change(champ, { target: { value: "Vérifier le bras" } });
    fireEvent.submit(champ.closest("form")!);
    expect(etat.ajouter).toHaveBeenCalledExactlyOnceWith("Vérifier le bras", null);
  });

  it("garde la nouvelle intervention sur les autres écrans", () => {
    etat.pathname = "/chronologie";
    render(<BarreBasse />);
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle intervention" }));
    expect(screen.getByRole("dialog", { name: "Nouvelle intervention" })).toBeInTheDocument();
    expect(screen.getByText("Sur quelle ferme ?")).toBeInTheDocument();
  });

  it("ne propose pas le plus en inspection Super-Admin", () => {
    etat.inspection = true;
    etat.ecriture = false;
    render(<><Liste /><BarreBasse /></>);
    expect(screen.queryByRole("button", { name: "Ajouter un dépannage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Dépannage à faire" })).not.toBeInTheDocument();
  });
});

describe("Modification d'un dépannage", () => {
  it("le crayon rouvre le texte et Enregistrer modifie uniquement cette ligne", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Modifier « Ferme Martin — bras bloqué »" }));
    const dialogue = screen.getByRole("dialog", { name: "Modifier le dépannage" });
    const champ = within(dialogue).getByRole("textbox", { name: "Texte du dépannage" });
    expect(champ).toHaveValue("Ferme Martin — bras bloqué");
    fireEvent.change(champ, { target: { value: "Ferme Martin — bras bloqué + vérifier le câble" } });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Enregistrer" }));
    expect(etat.modifier).toHaveBeenCalledExactlyOnceWith("depannage-1", "Ferme Martin — bras bloqué + vérifier le câble");
    expect(etat.cocher).not.toHaveBeenCalled();
    expect(etat.lierFerme).not.toHaveBeenCalled();
  });

  it("Annuler ne modifie rien et le crayon disparaît en lecture seule", () => {
    const { unmount } = render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Modifier « Ferme Martin — bras bloqué »" }));
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(etat.modifier).not.toHaveBeenCalled();
    unmount();
    etat.ecriture = false;
    render(<Liste />);
    expect(screen.queryByRole("button", { name: /Modifier «/ })).not.toBeInTheDocument();
  });
});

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

describe("Reconnaissance de la ferme dans la Liste dépannage", () => {
  it("détecte la ferme pendant la frappe et l'enregistre avec la ligne", () => {
    render(<Liste />);
    const champ = screen.getByRole("textbox", { name: "Dépannage à faire" });
    fireEvent.change(champ, { target: { value: "Lebreton vapeur" } });
    expect(screen.getByText("Ferme détectée : GAEC LE BRETON")).toBeInTheDocument();
    fireEvent.submit(champ.closest("form")!);
    expect(etat.ajouter).toHaveBeenCalledExactlyOnceWith("Lebreton vapeur", "f-breton");
  });
  it("la croix ignore la ferme détectée : la ligne part sans ferme", () => {
    render(<Liste />);
    const champ = screen.getByRole("textbox", { name: "Dépannage à faire" });
    fireEvent.change(champ, { target: { value: "Le Breton bras bloqué" } });
    fireEvent.click(screen.getByRole("button", { name: "Ignorer la ferme détectée" }));
    expect(screen.queryByText(/Ferme détectée/)).not.toBeInTheDocument();
    fireEvent.submit(champ.closest("form")!);
    expect(etat.ajouter).toHaveBeenCalledExactlyOnceWith("Le Breton bras bloqué", null);
  });
  it("propose de lier en un clic une ancienne ligne dont le texte nomme une ferme", () => {
    etat.contenu = "Robot 1 pb camera vesquerie";
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Lier « Robot 1 pb camera vesquerie » à la ferme DE LA VESQUERIE" }));
    expect(etat.lierFerme).toHaveBeenCalledExactlyOnceWith("depannage-1", "f-vesquerie");
  });
  it("affiche la ferme liée avec son bouton Y aller, et la tournée de mes dépannages", () => {
    etat.fermeId = "f-vesquerie"; etat.prisParId = "victor";
    render(<Liste />);
    expect(screen.getByRole("button", { name: "Y aller — DE LA VESQUERIE" })).toBeInTheDocument();
    const tournee = screen.getByRole("link", { name: "Y aller — Ma tournée (1)" });
    expect(tournee).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=La%20Vesquerie%2C%2050530%20Sartilly&travelmode=driving");
  });
  it("pas de bouton tournée sans dépannage pris à mon nom", () => {
    etat.fermeId = "f-vesquerie";
    render(<Liste />);
    expect(screen.queryByText(/Ma tournée/)).not.toBeInTheDocument();
  });
});

describe("Case Fait : passerelle vers la fiche d'intervention", () => {
  const CASE = "Marquer fait « Ferme Martin — bras bloqué »";
  const QUESTION = "Voulez-vous créer une fiche d'intervention ?";
  it("pose la question sans rien cocher ; Annuler laisse la ligne à faire", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    const dialogue = screen.getByRole("dialog", { name: QUESTION });
    expect(within(dialogue).getByText("« Ferme Martin — bras bloqué »")).toBeInTheDocument();
    expect(etat.cocher).not.toHaveBeenCalled();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(etat.cocher).not.toHaveBeenCalled();
  });
  it("« Non, juste marquer fait » coche la ligne sans ouvrir de formulaire", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    fireEvent.click(screen.getByRole("button", { name: "Non, juste marquer fait" }));
    expect(etat.cocher).toHaveBeenCalledExactlyOnceWith("depannage-1", true);
    expect(etat.naviguer).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("« Oui » sur une ferme à un seul robot : coche, attribue et ouvre le formulaire pré-rempli", () => {
    etat.fermeId = "f-breton";
    etat.equipements = [{ id: "robot-1", nom: "Robot 1", fermeId: "f-breton" }];
    window.localStorage.setItem("traitetrack:brouillon:robot-1", JSON.stringify({ type: "preventif", probleme: "Ancien brouillon", date: "2026-11-02" }));
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    expect(within(screen.getByRole("dialog", { name: QUESTION })).getByText("GAEC LE BRETON")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Oui, créer la fiche" }));
    expect(etat.cocher).toHaveBeenCalledExactlyOnceWith("depannage-1", true, true);
    expect(etat.naviguer).toHaveBeenCalledExactlyOnceWith({ to: "/equipements/$equipementId/intervention", params: { equipementId: "robot-1" } });
    const brouillon = JSON.parse(window.localStorage.getItem("traitetrack:brouillon:robot-1") ?? "{}");
    expect(brouillon).toMatchObject({ type: "depannage", technicien: "Victor Deshayes", probleme: "Ferme Martin — bras bloqué\n\nAncien brouillon" });
    expect(brouillon.date).not.toBe("2026-11-02");
  });
  it("« Oui » sur une ferme à plusieurs robots : ouvre directement le formulaire sur le robot 1, sans demander le robot", () => {
    etat.fermeId = "f-breton";
    etat.equipements = [{ id: "robot-2", nom: "Robot 2", fermeId: "f-breton" }, { id: "robot-1", nom: "Robot 1", fermeId: "f-breton" }];
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, créer la fiche" }));
    expect(etat.cocher).toHaveBeenCalledExactlyOnceWith("depannage-1", true, true);
    expect(screen.queryByRole("dialog", { name: "Nouvelle intervention" })).not.toBeInTheDocument();
    expect(etat.naviguer).toHaveBeenCalledExactlyOnceWith({ to: "/equipements/$equipementId/intervention", params: { equipementId: "robot-1" } });
    expect(JSON.parse(window.localStorage.getItem("traitetrack:brouillon:robot-1") ?? "{}")).toMatchObject({ type: "depannage", probleme: "Ferme Martin — bras bloqué" });
  });
  it("« Oui » sur une ferme sans équipement : ouvre la fiche hors robot", () => {
    etat.fermeId = "f-breton";
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, créer la fiche" }));
    expect(etat.naviguer).toHaveBeenCalledExactlyOnceWith({ to: "/fermes/$fermeId/intervention", params: { fermeId: "f-breton" } });
  });
  it("« + » ailleurs : après le choix de la ferme, le formulaire s'ouvre sans demander le robot", () => {
    etat.pathname = "/chronologie";
    etat.equipements = [{ id: "robot-1", nom: "Robot 1", fermeId: "f-breton" }, { id: "robot-2", nom: "Robot 2", fermeId: "f-breton" }];
    render(<BarreBasse />);
    fireEvent.click(screen.getByRole("button", { name: "Nouvelle intervention" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Nouvelle intervention" })).getByRole("button", { name: /GAEC LE BRETON/ }));
    expect(etat.naviguer).toHaveBeenCalledExactlyOnceWith({ to: "/equipements/$equipementId/intervention", params: { equipementId: "robot-1" } });
  });
  it("« Oui » sans ferme reconnue : demande la ferme", () => {
    render(<Liste />);
    fireEvent.click(screen.getByRole("checkbox", { name: CASE }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, créer la fiche" }));
    expect(within(screen.getByRole("dialog", { name: "Nouvelle intervention" })).getByText(/Sur quelle ferme \?/)).toBeInTheDocument();
  });
  it("décocher garde la confirmation « Remettre à faire »", () => {
    etat.fait = true;
    render(<Liste />);
    fireEvent.click(screen.getByRole("button", { name: "Faits (1)" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Remettre à faire « Ferme Martin — bras bloqué »" }));
    expect(screen.getByRole("alertdialog", { name: "Remettre ce dépannage dans la liste ?" })).toBeInTheDocument();
    expect(etat.cocher).not.toHaveBeenCalled();
  });
});

describe("« Tant que tu y es » dans la Liste dépannage", () => {
  const ROBOT = { id: "vms-1", nom: "VMS 1", fermeId: "f-breton" };
  const RAPPEL = { id: "rappel-1", equipementId: "vms-1", description: "Changer le joint vérin bras", auteur: "Paul", date: "2026-12-01" };

  it("affiche sous le dépannage les rappels des robots de la ferme liée, lus en direct", () => {
    etat.fermeId = "f-breton";
    etat.equipements = [ROBOT];
    etat.rappels = [RAPPEL];
    const { rerender } = render(<Liste />);
    const encart = screen.getByRole("note", { name: "Tant que tu y es" });
    expect(encart).toHaveTextContent("Tant que tu y es :");
    expect(encart).toHaveTextContent("VMS 1 : Changer le joint vérin bras");

    // Un collègue termine le rappel : l'encart disparaît, sans rien toucher à la ligne.
    etat.rappels = [];
    rerender(<Liste />);
    expect(screen.queryByRole("note", { name: "Tant que tu y es" })).not.toBeInTheDocument();
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("vaut aussi pour une ferme seulement reconnue dans le texte, et prévient pendant la frappe", () => {
    etat.contenu = "Le Breton : bras bloqué";
    etat.equipements = [ROBOT];
    etat.rappels = [RAPPEL];
    render(<Liste />);
    expect(screen.getByRole("note", { name: "Tant que tu y es" })).toHaveTextContent("VMS 1 : Changer le joint vérin bras");
    fireEvent.change(screen.getByRole("textbox", { name: "Dépannage à faire" }), { target: { value: "Vesquerie alarme" } });
    expect(screen.queryByText(/rappel prochaine visite/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Dépannage à faire" }), { target: { value: "Le Breton alarme vide" } });
    expect(screen.getByText("1 rappel prochaine visite sur VMS 1")).toBeInTheDocument();
  });

  it("ne montre rien pour une ferme sans rappel ni échéance", () => {
    etat.fermeId = "f-vesquerie";
    etat.equipements = [ROBOT];
    etat.rappels = [RAPPEL];
    render(<Liste />);
    expect(screen.queryByRole("note", { name: "Tant que tu y es" })).not.toBeInTheDocument();
  });
});
