import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ ajouter: vi.fn(), doublon: vi.fn(), naviguer: vi.fn(), historique: vi.fn(), clore: vi.fn(), blocage: vi.fn(), continuer: vi.fn(), rester: vi.fn(), bloque: false, routeurReel: false, facturation: false, role: "tech" as "tech" | "secretaire", nomProfil: "Victor Deshayes", dicte: null as unknown, rappels: [] as { id: string; equipementId: string; description: string; auteur: string; date: string }[] }));

vi.mock("@tanstack/react-router", async () => {
  const reel = await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  return { ...reel, useNavigate: () => etat.routeurReel ? reel.useNavigate() : etat.naviguer, useBlocker: (options: { shouldBlockFn: () => boolean; enableBeforeUnload: () => boolean; withResolver: true }) => {
    if (etat.routeurReel) return reel.useBlocker(options);
    etat.blocage(options);
    return { status: etat.bloque ? "blocked" : "idle", proceed: etat.continuer, reset: etat.rester };
  } };
});
vi.mock("@/lib/store", () => ({
  useStore: () => ({
    profil: { id: "victor", nomComplet: etat.nomProfil, role: etat.role, inspection: null },
    equipe: [
      { id: "victor", nomComplet: "Victor Deshayes", role: etat.role, actif: true },
      { id: "andy", nomComplet: "Andy Viot", role: "tech", actif: true },
      { id: "parti", nomComplet: "Ancien Parti", role: "tech", actif: false },
      { id: "elodie", nomComplet: "Élodie Malherbe", role: "secretaire", actif: true },
    ],
    fermes: [{ id: "ferme-1", nom: "Ferme des Trois Robots", commune: "Vire", dernierKit: null, dernierEntretien: null, prochainKit: null }],
    equipements: [
      { id: "robot-1", fermeId: "ferme-1", nom: "Robot 1", modele: null, miseEnRoute: null },
      { id: "robot-2", fermeId: "ferme-1", nom: "Robot 2", modele: null, miseEnRoute: null },
      { id: "robot-3", fermeId: "ferme-1", nom: "Robot 3", modele: null, miseEnRoute: null },
    ],
    get tousEquipements() { return this.equipements; },
    catalogue: [],
    get facturationDisponible() { return etat.facturation; },
    piecesSousSeuil: vi.fn().mockResolvedValue([]),
    ajouterIntervention: etat.ajouter,
    verifierDoublonIntervention: etat.doublon,
    envoyerPhoto: vi.fn(),
    rappels: etat.rappels,
    marquerRappelFait: etat.clore,
  }),
  useRapportEnregistre: () => ({ data: undefined, isError: false, isSuccess: false }),
  useHistoriqueDe: (ids: string[]) => {
    etat.historique(ids);
    return { interventions: [] };
  },
}));
vi.mock("@/lib/photos-brouillon", () => ({ lirePhotosBrouillon: vi.fn().mockResolvedValue([]), garderPhotosBrouillon: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/dictee-vocale", () => ({ DicteeVocale: ({ onChamps }: { onChamps: (c: unknown) => void }) => etat.dicte ? <button type="button" onClick={() => onChamps(etat.dicte)}>Simuler une dictée</button> : null, oublierDictee: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/components/pieces-intervention", () => ({ SelecteurPieces: () => null }));
vi.mock("@/components/photos", () => ({ SelecteurPhotos: () => null }));
vi.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  Retour: () => null,
  Introuvable: ({ quoi }: { quoi: string }) => <p>{quoi} introuvable</p>,
}));

import { FormulaireIntervention } from "@/components/formulaire-intervention";
import { champsDepuisDictee } from "@/lib/traite";
import { cleBrouillon as cle } from "@/lib/brouillon";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";

beforeEach(() => {
  // Un mardi à midi (heure de Paris) : la case « Astreinte » n'est pas cochée d'office à l'ouverture.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00+01:00") });
  window.localStorage.clear();
  etat.ajouter.mockReset().mockResolvedValue("intervention-1");
  etat.doublon.mockReset().mockResolvedValue(null);
  etat.naviguer.mockReset();
  etat.historique.mockReset();
  etat.clore.mockReset().mockResolvedValue(undefined);
  etat.rappels = [];
  etat.bloque = false;
  etat.routeurReel = false;
  etat.facturation = false;
  etat.role = "tech";
  etat.nomProfil = "Victor Deshayes";
  etat.dicte = null;
  etat.blocage.mockClear();
  etat.continuer.mockReset();
  etat.rester.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Envoi en cours", () => {
  it("verrouille toute la saisie tant que la requête n'est pas terminée, puis la rend après un échec", async () => {
    let echouer!: (e: Error) => void;
    etat.ajouter.mockImplementation(() => new Promise((_, refus) => { echouer = refus; }));
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
    const texte = screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" });
    fireEvent.change(texte, { target: { value: "Pulsateur changé" } });
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider l'intervention" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Oui/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Envoi…" })).toBeDisabled());
    for (const champ of [texte, screen.getByLabelText("Minutes"), screen.getByLabelText("Date"), screen.getByRole("checkbox", { name: "Robot 1" }), screen.getByRole("switch"), screen.getByRole("button", { name: "Vider le brouillon" })]) expect(champ).toBeDisabled();
    echouer(new Error("Failed to fetch"));
    await waitFor(() => expect(texte).toBeEnabled());
    expect(texte).toHaveValue("Pulsateur changé");
  });
});

describe("Mise à jour de l'application pendant une saisie", () => {
  it("enregistre le brouillon sur l'appareil avant de recharger", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: "v2" }))));
    const { mettreAJour } = await import("@/lib/nouvelle-version");
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
    fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Collecteur à revoir" } });
    // La sauvegarde automatique est effacée : seule la mise à l'abri peut la refaire avant le rechargement.
    localStorage.clear();
    let auRechargement: unknown = null;
    const recharger = vi.fn(() => { auRechargement = JSON.parse(localStorage.getItem("traitetrack:brouillon:robot-1") ?? "null"); });
    expect(await mettreAJour(recharger)).toBeNull();
    expect(recharger).toHaveBeenCalledTimes(1);
    expect(auRechargement).toMatchObject({ probleme: "Collecteur à revoir" });
    vi.unstubAllGlobals();
  });

  it("refuse de recharger si l'appareil garde une ancienne photo à la place de la nouvelle", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ version: "v2" }))));
    URL.createObjectURL = vi.fn(() => "blob:essai");
    const { lirePhotosBrouillon } = await import("@/lib/photos-brouillon");
    const { mettreAJour } = await import("@/lib/nouvelle-version");
    const image = new Blob(["x"]);
    // À l'écran : la photo « nouvelle ». Sur l'appareil, faute de place : toujours « ancienne ».
    vi.mocked(lirePhotosBrouillon).mockResolvedValueOnce([{ id: "nouvelle", image }]).mockResolvedValue([{ id: "ancienne", image }]);
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Valider l'intervention" })).toBeEnabled());
    const recharger = vi.fn();
    expect(await mettreAJour(recharger)).toMatch(/brouillon n'a pas pu être enregistré/);
    expect(recharger).not.toHaveBeenCalled();
    vi.mocked(lirePhotosBrouillon).mockResolvedValue([]);
    vi.unstubAllGlobals();
  });
});

describe("Choix du brouillon en quittant une intervention", () => {
  it("intercepte une vraie navigation, reprend le brouillon conservé puis le supprime à la sortie suivante", async () => {
    etat.routeurReel = true;
    const racine = createRootRoute({ component: () => <Outlet /> });
    const saisie = createRoute({ getParentRoute: () => racine, path: "/", component: () => <><button onClick={() => void routeur.navigate({ to: "/chronologie" })}>Quitter la saisie</button><FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" /></> });
    const accueil = createRoute({ getParentRoute: () => racine, path: "/chronologie", component: () => <><h1>Accueil de test</h1><button onClick={() => void routeur.navigate({ to: "/" })}>Reprendre la saisie</button></> });
    const routeur = createRouter({ routeTree: racine.addChildren([saisie, accueil]), history: createMemoryHistory({ initialEntries: ["/"] }) });
    render(<RouterProvider router={routeur} />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
    fireEvent.change(screen.getByLabelText("Compte-rendu / Travaux effectués"), { target: { value: "Joint à terminer" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitter la saisie" }));
    const dialogue = await screen.findByRole("dialog", { name: "Conserver le brouillon ?" });
    fireEvent.click(within(dialogue).getByRole("button", { name: "Continuer l’intervention" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByLabelText("Compte-rendu / Travaux effectués")).toHaveValue("Joint à terminer");
    fireEvent.click(screen.getByRole("button", { name: "Quitter la saisie" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Conserver le brouillon ?" })).getByRole("button", { name: "Oui, conserver le brouillon" }));
    await screen.findByRole("heading", { name: "Accueil de test" });
    fireEvent.click(screen.getByRole("button", { name: "Reprendre la saisie" }));
    await waitFor(() => expect(screen.getByLabelText("Compte-rendu / Travaux effectués")).toHaveValue("Joint à terminer"));
    fireEvent.click(screen.getByRole("button", { name: "Quitter la saisie" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Conserver le brouillon ?" })).getByRole("button", { name: "Non, supprimer le brouillon" }));
    await screen.findByRole("heading", { name: "Accueil de test" });
    expect(localStorage.getItem("traitetrack:brouillon:robot-1")).toBeNull();
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  async function quitterFormulaire() {
    const vue = render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
    const options = () => etat.blocage.mock.lastCall?.[0] as { shouldBlockFn: () => boolean };
    expect(options().shouldBlockFn()).toBe(false);
    fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "À compléter demain" } });
    expect(options().shouldBlockFn()).toBe(true);
    etat.bloque = true;
    vue.rerender(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    return screen.getByRole("dialog", { name: "Conserver le brouillon ?" });
  }

  it("Oui conserve le texte et rend le brouillon retrouvable sans enregistrer de fiche", async () => {
    const dialogue = await quitterFormulaire();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Oui, conserver le brouillon" }));
    await waitFor(() => expect(etat.continuer).toHaveBeenCalledTimes(1));
    const { listerBrouillons } = await import("@/lib/brouillon");
    expect(listerBrouillons().map((b) => b.equipementId)).toContain("robot-1");
    expect(JSON.parse(localStorage.getItem("traitetrack:brouillon:robot-1") ?? "null")).toMatchObject({ probleme: "À compléter demain", conserve: true });
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("Non supprime le texte et les photos avant d’autoriser la sortie", async () => {
    const dialogue = await quitterFormulaire();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Non, supprimer le brouillon" }));
    await waitFor(() => expect(etat.continuer).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem("traitetrack:brouillon:robot-1")).toBeNull();
    const { garderPhotosBrouillon } = await import("@/lib/photos-brouillon");
    expect(garderPhotosBrouillon).toHaveBeenLastCalledWith("traitetrack:brouillon:robot-1", []);
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("Continuer garde la saisie ouverte et n’enregistre pas d’intervention", async () => {
    const dialogue = await quitterFormulaire();
    fireEvent.click(within(dialogue).getByRole("button", { name: "Continuer l’intervention" }));
    expect(etat.rester).toHaveBeenCalledTimes(1);
    expect(etat.continuer).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Compte-rendu / Travaux effectués")).toHaveValue("À compléter demain");
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("retrouve aussi un brouillon conservé avec uniquement des photos ou des horaires", async () => {
    const { brouillonEnAttente } = await import("@/lib/traite");
    expect(brouillonEnAttente("robot-1", { type: "depannage", nombrePhotos: 1 })).not.toBeNull();
    expect(brouillonEnAttente("robot-1", { type: "depannage", heures: "1", conserve: true })).not.toBeNull();
    expect(brouillonEnAttente("robot-1", { type: "depannage", nombrePhotos: 0 })).toBeNull();
  });
});

async function formulairePret() {
  render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
  const robot1 = await screen.findByRole("checkbox", { name: "Robot 1" });
  await waitFor(() => expect(robot1).toBeChecked());
  const valider = screen.getByRole("button", { name: "Valider l'intervention" });
  await waitFor(() => expect(valider).toBeEnabled());
  return { robot1, valider };
}

function completer(valider: HTMLElement) {
  fireEvent.change(screen.getByRole("spinbutton", { name: "Heures" }), { target: { value: "1" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Contrôle commun des robots" } });
  fireEvent.click(valider);
}

describe("Nouvelle intervention sur plusieurs robots", () => {
  it("enregistre une seule fiche portant tous les robots cochés, le premier en robot principal", async () => {
    const { valider } = await formulairePret();
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 3" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));

    completer(valider);
    const question = await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" });
    fireEvent.click(within(question).getByRole("button", { name: "Oui" }));

    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-1", equipementIds: ["robot-1", "robot-2", "robot-3"], autreLibelle: "", probleme: "Contrôle commun des robots", clientPresent: true });
    expect(etat.naviguer).toHaveBeenCalledWith({ to: "/fermes/$fermeId", params: { fermeId: "ferme-1" } });
  });

  it("ouvert depuis un robot : il est pré-coché, peut être décoché, et « Autre » se combine avec des robots", async () => {
    const { robot1, valider } = await formulairePret();
    const autre = screen.getByRole("checkbox", { name: "Autre (hors robot)" });
    fireEvent.click(autre);
    expect(autre).toBeChecked();
    expect(robot1).toBeChecked();
    fireEvent.click(robot1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Précision hors robot/ }), { target: { value: "compresseur" } });

    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Non" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-2", equipementIds: ["robot-2"], autreLibelle: "compresseur", clientPresent: false });
  });

  it("« Autre » seul : aucune liste de robots, la ferme reste le rattachement", async () => {
    const { robot1, valider } = await formulairePret();
    fireEvent.click(robot1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Autre (hors robot)" }));
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: null, equipementIds: [], fermeId: "ferme-1", autreLibelle: "" });
  });

  it("exige au moins un robot ou « Autre » avant la question client", async () => {
    const { robot1, valider } = await formulairePret();
    fireEvent.click(robot1);
    completer(valider);
    expect(screen.getByText("Cochez au moins un robot ou « Autre (hors robot) ».")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(etat.ajouter).not.toHaveBeenCalled();
  });

  it("conserve le retour à la fiche du robot quand un seul est coché", async () => {
    const { valider } = await formulairePret();
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" })).getByRole("button", { name: "Oui" }));

    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementId: "robot-1", equipementIds: ["robot-1"], probleme: "Contrôle commun des robots" });
    await waitFor(() => expect(etat.naviguer).toHaveBeenCalledWith({ to: "/equipements/$equipementId", params: { equipementId: "robot-1" } }));
  });

  it("après une coupure, garde le brouillon et renvoie la même fiche avec le même identifiant d'envoi", async () => {
    etat.ajouter.mockRejectedValueOnce(new Error("Réseau coupé"));
    const { valider } = await formulairePret();
    fireEvent.click(screen.getByRole("checkbox", { name: "Robot 2" }));
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(valider).toBeEnabled());
    expect(etat.naviguer).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "Robot 2" })).toBeChecked();

    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(2));
    const [premier, second] = etat.ajouter.mock.calls.map((appel) => appel[0] as { demande: string; equipementIds: string[] });
    expect(second?.demande).toBe(premier?.demande);
    expect(second?.equipementIds).toEqual(["robot-1", "robot-2"]);
  });
});

describe("Fiche identique dans la dernière heure", () => {
  it("demande confirmation, permet de revenir puis d'enregistrer quand même", async () => {
    etat.doublon.mockResolvedValue({ id: "fiche-1", technicien: "Andy Viot" });
    const { valider } = await formulairePret();
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" })).getByRole("button", { name: "Oui" }));

    const alerte = await screen.findByRole("dialog", { name: "Une fiche identique existe déjà" });
    expect(etat.ajouter).not.toHaveBeenCalled();
    expect(etat.doublon).toHaveBeenCalledWith(expect.objectContaining({ fermeId: "ferme-1", equipementIds: ["robot-1"], compteRendu: "Contrôle commun des robots" }));
    fireEvent.click(within(alerte).getByRole("button", { name: "Non, revenir à la fiche" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Une fiche identique existe déjà" })).not.toBeInTheDocument());

    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Client présent durant l'intervention ?" })).getByRole("button", { name: "Oui" }));
    const confirmation = await screen.findByRole("dialog", { name: "Une fiche identique existe déjà" });
    fireEvent.click(within(confirmation).getByRole("button", { name: "Oui, enregistrer quand même" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.doublon).toHaveBeenCalledTimes(2);
  });
});

describe("« Tant que tu y es » dans la nouvelle intervention", () => {
  it("coché « Fait lors de cette visite » : ligne ajoutée au compte-rendu, robot coché, rappel clôturé seulement après l'enregistrement", async () => {
    etat.rappels = [{ id: "rappel-2", equipementId: "robot-2", description: "Changer le joint vérin bras", auteur: "Paul", date: "2026-12-01" }];
    const { valider } = await formulairePret();
    const bandeau = screen.getByRole("region", { name: /Tant que tu y es/ });
    expect(within(bandeau).getByText("Changer le joint vérin bras")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Robot 2" })).not.toBeChecked();

    const fait = within(bandeau).getByRole("checkbox", { name: /Fait lors de cette visite/ });
    fireEvent.click(fait);
    expect(fait).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Robot 2" })).toBeChecked();
    const compteRendu = screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" });
    expect(compteRendu).toHaveValue("Robot 2 : Changer le joint vérin bras — fait.");
    expect(etat.clore).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Heures" }), { target: { value: "1" } });
    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.clore).toHaveBeenCalledExactlyOnceWith("rappel-2"));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ equipementIds: ["robot-1", "robot-2"], probleme: "Robot 2 : Changer le joint vérin bras — fait." });
    expect(etat.ajouter.mock.invocationCallOrder[0]).toBeLessThan(etat.clore.mock.invocationCallOrder[0] ?? 0);
  });

  it("décoché : la ligne quitte le compte-rendu et le rappel reste sur le robot ; un envoi échoué ne clôt rien", async () => {
    etat.rappels = [{ id: "rappel-1", equipementId: "robot-1", description: "Graisser le bras", auteur: "Paul", date: "2026-12-01" }];
    etat.ajouter.mockRejectedValueOnce(new Error("Réseau coupé"));
    const { valider } = await formulairePret();
    const fait = screen.getByRole("checkbox", { name: /Fait lors de cette visite/ });
    fireEvent.click(fait);
    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(valider).toBeEnabled());
    expect(etat.clore).not.toHaveBeenCalled();

    fireEvent.click(fait);
    expect(fait).not.toBeChecked();
    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(2));
    expect(etat.clore).not.toHaveBeenCalled();
  });

  it("sans rappel sur la ferme, aucun bandeau", async () => {
    await formulairePret();
    expect(screen.queryByRole("region", { name: /Tant que tu y es/ })).not.toBeInTheDocument();
  });
});

describe("Heures de début et de fin : seulement pour l'astreinte", () => {
  it("ne les montre qu'une fois l'astreinte activée, sans champ de motif, et n'enregistre aucune heure hors astreinte", async () => {
    const { valider } = await formulairePret();
    // Un mardi : pas d'astreinte détectée.
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-22" } });
    expect(screen.queryByLabelText("Heure début")).not.toBeInTheDocument();
    const astreinte = screen.getByRole("switch", { name: "Intervention en astreinte" });
    fireEvent.click(astreinte);
    fireEvent.change(screen.getByLabelText("Heure début"), { target: { value: "19:00" } });
    fireEvent.change(screen.getByLabelText("Heure fin"), { target: { value: "20:30" } });
    expect(screen.queryByLabelText(/Motif/)).not.toBeInTheDocument();
    fireEvent.click(astreinte);
    expect(screen.queryByLabelText("Heure début")).not.toBeInTheDocument();

    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ astreinte: false, heureDebut: null, heureFin: null, dureeMinutes: 60, motifAstreinte: "Contrôle commun des robots" });
  });
});

describe("Astreinte cochée d'office et heures obligatoires", () => {
  it("ne coche pas sur l'heure de rédaction ; le choix manuel exige les heures tapées au clavier", async () => {
    vi.setSystemTime(new Date("2026-12-26T10:00:00+01:00"));
    const { valider } = await formulairePret();
    expect(screen.getByRole("switch", { name: "Intervention en astreinte" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: "Intervention en astreinte" }));

    completer(valider);
    expect(await screen.findByText(/Renseignez l'heure de début et l'heure de fin de l'astreinte/)).toBeInTheDocument();
    expect(screen.getByLabelText("Heure début")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(etat.ajouter).not.toHaveBeenCalled();

    const debut = screen.getByLabelText("Heure début");
    const fin = screen.getByLabelText("Heure fin");
    expect(debut).toHaveAttribute("type", "text");
    fireEvent.change(debut, { target: { value: "1830" } });
    expect(debut).toHaveValue("18:30");
    fireEvent.change(fin, { target: { value: "25" } });
    fireEvent.blur(fin);
    expect(screen.getByText(/Heure impossible/)).toBeInTheDocument();
    fireEvent.change(fin, { target: { value: "20" } });
    fireEvent.blur(fin);
    expect(fin).toHaveValue("20:00");

    fireEvent.click(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ astreinte: true, heureDebut: "18:30", heureFin: "20:00" });
  });

  it("ne coche pas un rapport rédigé le soir sans horaires d’astreinte", async () => {
    vi.setSystemTime(new Date("2026-12-22T17:00:00+01:00"));
    const { valider } = await formulairePret();
    const astreinte = screen.getByRole("switch", { name: "Intervention en astreinte" });
    expect(astreinte).not.toBeChecked();

    completer(valider);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Oui" }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledTimes(1));
    expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ astreinte: false, heureDebut: null, heureFin: null });
  });
});

describe("brouillons vides et heure de rédaction", () => {
  it("ignore un brouillon vide ancien et ne le sauvegarde pas à nouveau", async () => {
    localStorage.setItem("traitetrack:brouillon:robot-1", JSON.stringify({ date: "2020-01-01", pieces: [], conserve: true }));
    await formulairePret();
    expect(screen.getByLabelText("Date")).toHaveValue("2026-12-22");
    expect(localStorage.getItem("traitetrack:brouillon:robot-1")).toBeNull();
  });
  it("reprend 10 h–12 h sans astreinte malgré une rédaction à 18 h 30", async () => {
    vi.setSystemTime(new Date("2026-12-22T18:30:00+01:00"));
    localStorage.setItem("traitetrack:brouillon:robot-1", JSON.stringify({ date: "2026-12-22", probleme: "Contrôle de journée", heureDebut: "10:00", heureFin: "12:00", astreinte: true, astreintePrecochee: true }));
    await formulairePret();
    expect(screen.getByRole("switch", { name: "Intervention en astreinte" })).not.toBeChecked();
  });
});

describe("durée et date inhabituelles", () => {
  it.each([['Heures','90','12 heures'],['Date','2026-12-30','futur']])("demande confirmation de %s avant le dernier envoi", async (champ,valeur,motif) => {
    const confirmer=vi.spyOn(window,'confirm').mockReturnValue(false);
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1"/>);
    await waitFor(()=>expect(screen.getByRole('checkbox',{name:'Robot 1'})).toBeChecked());
    fireEvent.change(screen.getByLabelText('Compte-rendu / Travaux effectués'),{target:{value:'Vérin contrôlé'}});
    fireEvent.change(screen.getByLabelText('Minutes'),{target:{value:'30'}});
    fireEvent.change(screen.getByLabelText(champ),{target:{value:valeur}});
    fireEvent.click(screen.getByRole('button',{name:"Valider l'intervention"}));
    expect(confirmer).toHaveBeenCalledWith(expect.stringContaining(motif));
    expect(etat.ajouter).not.toHaveBeenCalled();
    confirmer.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button',{name:"Valider l'intervention"}));
    expect(await screen.findByRole('button',{name:/^Oui/})).toBeVisible();
    confirmer.mockRestore();
  });
});


it("conserve seulement le complément à facturer en bas, même avec Autre seul", async () => {
  etat.facturation = true;
  render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
  expect(screen.queryByRole("switch", { name: /100 %/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "Autre (hors robot)" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Robot 1" }));
  const ajout = screen.getByRole("switch", { name: "Ajouter un dépannage hors robot à facturer (HN / OCC / Autre)" });
  expect(ajout).not.toBeChecked();
  fireEvent.click(ajout);
  expect(screen.getByRole("radio", { name: "HN" })).toBeInTheDocument();
  expect(screen.getByRole("spinbutton", { name: "Temps passé hors robot (à facturer), en minutes" })).toBeInTheDocument();
});


it("ajoute le trajet facultatif à la saisie sans modifier le temps sur place et le garde en brouillon", async () => {
  render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Robot 1" })).toBeChecked());
  fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "60" } });
  fireEvent.click(screen.getByRole("switch", { name: "Intervention en astreinte" }));
  fireEvent.change(screen.getByLabelText("Heure début"), { target: { value: "1900" } });
  fireEvent.change(screen.getByLabelText("Heure fin"), { target: { value: "2000" } });
  fireEvent.click(screen.getByRole("button", { name: "Ajouter un temps de trajet (facultatif)" }));
  fireEvent.change(screen.getByLabelText("Temps de trajet aller / retour (minutes)"), { target: { value: "30" } });
  expect(screen.getByLabelText("Minutes")).toHaveValue(60);
  expect(screen.getByText(/Trajet ajouté : 0h30. Total astreinte : 1h30/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" }), { target: { value: "Pulsateur changé" } });
  await waitFor(() => expect(JSON.parse(localStorage.getItem("traitetrack:brouillon:robot-1") ?? "null")).toMatchObject({ trajetMinutes: 30 }));
  fireEvent.click(screen.getByRole("button", { name: "Valider l'intervention" }));
  fireEvent.click(await screen.findByRole("button", { name: /^Oui/ }));
  await waitFor(() => expect(etat.ajouter).toHaveBeenCalled());
  expect(etat.ajouter.mock.calls[0]?.[0]).toMatchObject({ dureeMinutes: 60, trajetMinutes: 30, heureDebut: "19:00", heureFin: "20:00" });
});

describe("Technicien", () => {
  const liste = () => screen.getByRole("combobox", { name: "Technicien" }) as HTMLSelectElement;
  const noms = () => [...liste().options].map((o) => o.textContent);

  it("pré-sélectionne le technicien connecté et ne propose que les comptes actifs de terrain, de A à Z", async () => {
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(liste().value).toBe("Victor Deshayes"));
    expect(noms()).toEqual(["Choisir un technicien…", "Andy Viot", "Victor Deshayes"]);
  });

  it("reprend le nom du compte connecté dans l'équipe si le profil porte encore un ancien nom", async () => {
    etat.nomProfil = "Dorian Hamel";
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(liste().value).toBe("Victor Deshayes"));
  });

  it("laisse le secrétariat choisir : rien n'est pré-sélectionné, même sur un brouillon à son nom", async () => {
    etat.role = "secretaire";
    window.localStorage.setItem(cle("robot-1"), JSON.stringify({ technicien: "Victor Deshayes", probleme: "Fiche papier" }));
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" })).toHaveValue("Fiche papier"));
    expect(liste().value).toBe("");
    expect(noms()).toEqual(["Choisir un technicien…", "Andy Viot"]);
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider l'intervention" }));
    expect(liste()).toHaveAttribute("aria-invalid", "true");
    expect(etat.ajouter).not.toHaveBeenCalled();
    fireEvent.change(liste(), { target: { value: "Andy Viot" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider l'intervention" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Oui/ }));
    await waitFor(() => expect(etat.ajouter).toHaveBeenCalledWith(expect.objectContaining({ technicien: "Andy Viot" })));
  });
});

describe("Dictée sur un préventif déjà commencé", () => {
  it("n'efface rien, garde le type préventif et ajoute le texte dicté à la suite", async () => {
    // L'IA classe à tort la dictée en dépannage et propose d'autres horaires.
    etat.dicte = champsDepuisDictee({
      type: "depannage", duration_minutes: 45, start_time: "14:00", end_time: "14:45",
      problem_description: "Fuite au bras.", work_done: "Flexible remplacé.", maintenance_remarks: "Prévoir des manchons.",
      parts: [{ part_ref: "B2", part_name: "Flexible", quantity: 1, to_reorder: false }],
    });
    const piece = { reference: "A1", designation: "Filtre", quantite: 2, aRecommander: false, equipementId: "robot-1" };
    window.localStorage.setItem(cle("robot-1"), JSON.stringify({
      type: "preventif", date: "2026-12-21", visite: 7, probleme: "Kit commencé.", remarques: "Déjà noté.", pieces: [piece],
      astreinte: true, heureDebut: "18:00", heureFin: "19:30", clientPresent: true,
    }));
    render(<FormulaireIntervention fermeId="ferme-1" equipementId="robot-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Simuler une dictée" }));

    expect(screen.getByRole("radio", { name: "Maintenance préventive" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("textbox", { name: "Compte-rendu / Travaux effectués" })).toHaveValue("Kit commencé.\nFuite au bras.\nFlexible remplacé.");
    expect(screen.getByRole("textbox", { name: /Remarques complémentaires/ })).toHaveValue("Déjà noté.\nPrévoir des manchons.");
    await waitFor(() => {
      const garde = JSON.parse(window.localStorage.getItem(cle("robot-1")) ?? "{}");
      expect(garde).toMatchObject({ type: "preventif", date: "2026-12-21", visite: 7, astreinte: true, heureDebut: "18:00", heureFin: "19:30", clientPresent: true, heures: "", minutes: "" });
      expect(garde.pieces).toEqual([piece, expect.objectContaining({ reference: "B2" })]);
    });
  });
});
