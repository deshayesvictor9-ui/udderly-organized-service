// Robots et équipements : identité technique, documents, parc, notes et suppression.

import type { Equipement, Ferme } from "./commun";
import { SANS_SECTEUR, sansAccents } from "./commun";
import { generationDepuisDate } from "./generation";

/** Deux catégories seulement : la station de traite porte une carte d'identité technique. */
export const CATEGORIES = ["Station de traite", "Autre"] as const;

export type Categorie = (typeof CATEGORIES)[number];

/** Les deux familles de robots ; le V300 est proposé par défaut. */
export const MODELES = ["VMS V300", "VMS Classic"] as const;

export type Modele = (typeof MODELES)[number];

/** Tranches d'années de chaque modèle. */
export const GENERATIONS_PAR_MODELE = {
  "VMS Classic": ["2006-2011", "2012-2013", "2014-2015", "2016-2017"],
  "VMS V300": ["2018-2020 (Avant 2021)", "2021-2022", "2023-juin 2025", "Après juin 2025"],
} as const satisfies Record<Modele, readonly string[]>;

export type Generation = (typeof GENERATIONS_PAR_MODELE)[Modele][number];

export const GENERATIONS: readonly Generation[] = [...GENERATIONS_PAR_MODELE["VMS Classic"], ...GENERATIONS_PAR_MODELE["VMS V300"]];

export const ORIENTATIONS = ["Gauche (L)", "Droite (R)"] as const;

export type Orientation = (typeof ORIENTATIONS)[number];

/** Options cochables, sur un robot comme sur une ferme. */
export const OPTIONS_EQUIPEMENT = ["HN", "OCC", "MCA", "SBF Vapeur", "FRM"] as const;

export type OptionEquipement = (typeof OPTIONS_EQUIPEMENT)[number];

/** Option qu'un document peut exiger : une option cochée, ou la présence de portes intelligentes sur la ferme. */
export const PORTE_INTELLIGENTE = "Porte intelligente";

export const OPTIONS_DOC = [PORTE_INTELLIGENTE, ...OPTIONS_EQUIPEMENT] as const;

export type OptionDoc = (typeof OPTIONS_DOC)[number];

/** Noms proposés d'un appui pour une station de traite ; le champ reste libre. */
export const NOMS_RAPIDES = ["Robot 1", "Robot 2", "Robot 3", "Robot 4"] as const;

const dansListe = <T extends string>(liste: readonly T[], valeur: unknown): valeur is T => (liste as readonly unknown[]).includes(valeur);

/** Catégorie lue en base : l'ancien "Robot de traite" est une station de traite, tout le reste est "Autre". */
export function categorieDepuisBase(valeur: string): Categorie {
  return valeur === "Station de traite" || valeur === "Robot de traite" ? "Station de traite" : "Autre";
}

export const modeleDepuisBase = (valeur: unknown): Modele | null => (dansListe(MODELES, valeur) ? valeur : null);

export const generationDepuisBase = (valeur: unknown): Generation | null => (dansListe(GENERATIONS, valeur) ? valeur : null);

export const orientationDepuisBase = (valeur: unknown): Orientation | null => (dansListe(ORIENTATIONS, valeur) ? valeur : null);

export const optionDocDepuisBase = (valeur: unknown): OptionDoc | null => (dansListe(OPTIONS_DOC, valeur) ? valeur : null);

export function optionsDepuisBase(valeurs: readonly unknown[] | null | undefined): OptionEquipement[] {
  return OPTIONS_EQUIPEMENT.filter((o) => (valeurs ?? []).includes(o));
}

/** Tranches d'années proposées pour un modèle. */
export function generationsDuModele(modele: Modele): readonly Generation[] {
  return GENERATIONS_PAR_MODELE[modele];
}

/** L'année n'est gardée que si elle appartient au modèle choisi. */
export function generationPourModele(modele: Modele | null, generation: Generation | null): Generation | null {
  return modele && generation && dansListe(generationsDuModele(modele), generation) ? generation : null;
}

export type IdentiteTechnique = { modele: Modele | null; generation: Generation | null; orientation: Orientation | null; options: OptionEquipement[] };

/** Seule une station de traite garde une carte d'identité technique ; "Autre" n'en a jamais. */
export function identiteAEnregistrer(categorie: Categorie, identite: IdentiteTechnique): IdentiteTechnique {
  if (categorie !== "Station de traite") return { modele: null, generation: null, orientation: null, options: [] };
  return {
    modele: identite.modele,
    generation: generationPourModele(identite.modele, identite.generation),
    orientation: identite.orientation,
    options: optionsDepuisBase(identite.options),
  };
}

/** "VMS Classic • 2012-2013", "VMS V300", ou "" quand le modèle n'est pas renseigné. */
export function libelleModele(eq: Pick<Equipement, "modele" | "generation">): string {
  return [eq.modele, eq.generation].filter(Boolean).join(" • ");
}

export const CIBLES_DOC = ["Toutes", "Station de traite", "Autre"] as const;

export type CibleDoc = (typeof CIBLES_DOC)[number];

export const cibleDepuisBase = (valeur: unknown): CibleDoc => (dansListe(CIBLES_DOC, valeur) ? valeur : "Toutes");

export const MODELES_DOC = ["Tous", ...MODELES] as const;

export type ModeleDoc = (typeof MODELES_DOC)[number];

export const modeleDocDepuisBase = (valeur: unknown): ModeleDoc => (dansListe(MODELES_DOC, valeur) ? valeur : "Tous");

/** Années proposées pour un document selon le modèle ciblé ("Tous" : les deux groupes). */
export function generationsDuDoc(modele: ModeleDoc): readonly Generation[] {
  return modele === "Tous" ? GENERATIONS : generationsDuModele(modele);
}

/** Un PDF de la bibliothèque et les équipements auxquels il s'adresse. */
export type DocTechnique = {
  id: string;
  titre: string;
  /** Emplacement du fichier dans le dossier des documents. */
  chemin: string;
  categorieCible: CibleDoc;
  modeleCible: ModeleDoc;
  /** Vide = toutes les années. */
  generations: Generation[];
  /** null = aucune option requise. */
  optionRequise: OptionDoc | null;
};

type CibleDeDoc = Pick<DocTechnique, "categorieCible" | "modeleCible" | "generations" | "optionRequise">;

type OptionsFerme = Pick<Ferme, "portesIntelligentes" | "options">;

/** L'option exigée est-elle présente ? Portes : sur la ferme. Sinon : cochée sur le robot ou sur la ferme. */
function optionPresente(option: OptionDoc | null, optionsRobot: readonly OptionEquipement[], ferme: OptionsFerme | undefined): boolean {
  if (!option) return true;
  if (option === PORTE_INTELLIGENTE) return (ferme?.portesIntelligentes ?? 0) > 0;
  return optionsRobot.includes(option) || (ferme?.options.includes(option) ?? false);
}

/** Tranche d'années d'une date de mise en route (« 2021-05-10 ») ; null hors des années du modèle. */
export function generationDepuisMiseEnRoute(modele: Modele | null, date: string | null | undefined): Generation | null {
  return modele ? (generationDepuisDate(modele, date)?.generation ?? null) : null;
}

/** Documents qui concernent cet équipement : catégorie, modèle, années, puis option requise (robot ou ferme). */
export function docsPourEquipement<T extends CibleDeDoc>(
  docs: T[],
  eq: Pick<Equipement, "categorie" | "modele" | "generation" | "options"> & { miseEnRoute?: string | null | undefined },
  ferme: OptionsFerme | undefined,
): T[] {
  // Sans tranche choisie sur la fiche, la date de mise en route la donne.
  const generation = generationPourModele(eq.modele, eq.generation) ?? generationDepuisMiseEnRoute(eq.modele, eq.miseEnRoute) ?? eq.generation;
  return docs.filter(
    (d) =>
      (d.categorieCible === "Toutes" || d.categorieCible === eq.categorie) &&
      (d.modeleCible === "Tous" || d.modeleCible === eq.modele) &&
      (d.generations.length === 0 || (generation !== null && d.generations.includes(generation))) &&
      optionPresente(d.optionRequise, eq.options, ferme),
  );
}

/** Docs globales de la ferme : ni modèle ni année de robot visés, et l'option exigée est présente sur la ferme. */
export function docsPourFerme<T extends CibleDeDoc>(docs: T[], ferme: OptionsFerme): T[] {
  return docs.filter(
    (d) => d.categorieCible !== "Station de traite" && d.modeleCible === "Tous" && d.generations.length === 0 && optionPresente(d.optionRequise, [], ferme),
  );
}

/** Résumé en badges de la fiche ferme : "1x VMS Classic", "1x VMS V300", "2 Portes intelligentes", "HN"... */
export function resumeFerme(ferme: OptionsFerme, equipements: (Pick<Equipement, "categorie" | "modele"> & Partial<Pick<Equipement, "nom" | "options">>)[]): string[] {
  const stations = equipements.filter((e) => e.categorie === "Station de traite");
  const badges: string[] = [];
  for (const m of [...MODELES].reverse()) {
    const n = stations.filter((e) => e.modele === m).length;
    if (n > 0) badges.push(`${n}x ${m}`);
  }
  const sansModele = stations.filter((e) => e.modele === null).length;
  if (sansModele > 0) badges.push(`${sansModele}x Station de traite`);
  if (ferme.portesIntelligentes > 0) badges.push(`${ferme.portesIntelligentes} Porte${ferme.portesIntelligentes > 1 ? "s" : ""} intelligente${ferme.portesIntelligentes > 1 ? "s" : ""}`);
  return [...badges, ...optionsExploitation(ferme, equipements).map((o) => (o.partielle ? `${o.option} (${o.robots.length}/${o.total})` : o.option))];
}

/** Une option présente sur l'exploitation : sur quels robots, ou seulement dans l'ancienne saisie de la ferme. */
export type OptionExploitation = {
  option: OptionEquipement;
  /** Noms des robots qui l'ont ; vide : « hors robot », saisie sur la ferme et à reporter. */
  robots: string[];
  total: number;
  /** Une partie seulement des robots l'a. */
  partielle: boolean;
};

/**
 * Options d'une exploitation, dans l'ordre habituel et sans doublon : l'union des options de ses robots en service,
 * plus les anciennes options saisies sur la ferme qu'aucun robot ne porte. `equipements` : ceux de cette ferme.
 */
export function optionsExploitation(
  ferme: Pick<Ferme, "options">,
  equipements: readonly (Pick<Equipement, "categorie"> & Partial<Pick<Equipement, "nom" | "options">>)[],
): OptionExploitation[] {
  const robots = equipements
    .filter((e) => e.categorie === "Station de traite" && !estSupprime({ nom: e.nom ?? "" }))
    .sort((a, b) => (a.nom ?? "").localeCompare(b.nom ?? "", "fr", { numeric: true }));
  return OPTIONS_EQUIPEMENT.flatMap((option) => {
    const porteurs = robots.filter((r) => r.options?.includes(option)).map((r) => r.nom ?? "");
    if (porteurs.length === 0 && !ferme.options.includes(option)) return [];
    return [{ option, robots: porteurs, total: robots.length, partielle: porteurs.length > 0 && porteurs.length < robots.length }];
  });
}

/** Parc de robots d'une ferme, compté en direct sur ses stations de traite. */
export type ParcRobots = { total: number; v300: number; classic: number; sansModele: number };

export function parcRobots(equipements: readonly Pick<Equipement, "categorie" | "modele">[]): ParcRobots {
  const stations = equipements.filter((e) => e.categorie === "Station de traite");
  const v300 = stations.filter((e) => e.modele === "VMS V300").length;
  const classic = stations.filter((e) => e.modele === "VMS Classic").length;
  return { total: stations.length, v300, classic, sansModele: stations.length - v300 - classic };
}

/** "3 robots", "1 robot", "Aucun robot". */
export function libelleRobots(total: number): string {
  return total === 0 ? "Aucun robot" : `${total} robot${total > 1 ? "s" : ""}`;
}

/** Badges compacts par modèle : "2× V300", "1× Classic" (les deux côte à côte pour une ferme mixte). */
export function badgesRobots(parc: ParcRobots): string[] {
  return [
    ...(parc.v300 > 0 ? [`${parc.v300}× V300`] : []),
    ...(parc.classic > 0 ? [`${parc.classic}× Classic`] : []),
    ...(parc.sansModele > 0 ? [`${parc.sansModele}× modèle à préciser`] : []),
  ];
}

/** Filtres rapides de la liste des fermes. */
export const FILTRES_PARC = ["Toutes", "V300", "Classic", "Mixte"] as const;

export type FiltreParc = (typeof FILTRES_PARC)[number];

export const filtreParcDepuisUrl = (valeur: unknown): FiltreParc => (dansListe(FILTRES_PARC, valeur) ? valeur : "Toutes");

/** "V300" : uniquement des V300 ; "Classic" : uniquement des Classic ; "Mixte" : les deux modèles sur la même ferme. */
export function correspondAuFiltre(parc: ParcRobots, filtre: FiltreParc): boolean {
  if (filtre === "Toutes") return true;
  if (filtre === "Mixte") return parc.v300 > 0 && parc.classic > 0;
  return filtre === "V300" ? parc.v300 > 0 && parc.classic === 0 : parc.classic > 0 && parc.v300 === 0;
}

/** L'autre modèle, pour la bascule V300 ↔ Classic. */
export const autreModele = (modele: Modele | null): Modele => (modele === "VMS Classic" ? "VMS V300" : "VMS Classic");

/** Premier nom "Robot N" encore libre sur la ferme. */
export function nomRobotLibre(noms: readonly string[]): string {
  const pris = new Set(noms.map((n) => n.trim().toLowerCase()));
  for (let n = 1; ; n++) if (!pris.has(`robot ${n}`)) return `Robot ${n}`;
}

/** Un robot du parc saisi à la création d'une ferme. */
export type RobotSaisi = { nom: string; modele: Modele; generation: Generation | null; orientation: Orientation | null; /** Date de mise en route "AAAA-MM-JJ", facultative. */ miseEnRoute?: string; /** Écran seulement : le modèle a été choisi à la main, la date ne le change plus. */ modeleChoisi?: boolean };

/** Nouvelle ligne du parc : "Robot 1", "Robot 2"... en VMS V300 par défaut. */
export function robotSuivant(robots: readonly RobotSaisi[]): RobotSaisi {
  return { nom: `Robot ${robots.length + 1}`, modele: "VMS V300", generation: null, orientation: null };
}

// ---------------------------------------------------------------------------
// Documents techniques (PDF) : taille acceptée à l'ajout
// ---------------------------------------------------------------------------

/** Taille maximale d'un PDF technique, en mégaoctets. Doit rester sous la limite du dossier de fichiers. */
export const LIMITE_DOC_MO = 50;

/** Taille maximale d'un PDF technique, en octets. */
export const TAILLE_MAX_DOC = LIMITE_DOC_MO * 1024 * 1024;

/** Message d'erreur si le PDF dépasse la taille acceptée, sinon null. */
export function erreurTailleDoc(taille: number): string | null {
  return taille > TAILLE_MAX_DOC ? `Fichier trop volumineux (${LIMITE_DOC_MO} Mo au plus).` : null;
}

// ---------------------------------------------------------------------------
// Notes entre techniciens
// ---------------------------------------------------------------------------

/** Un collègue a modifié la note depuis sa lecture : rien n'a été écrit. `version` : le texte actuellement enregistré. */
export class NoteModifiee extends Error {
  constructor(readonly version: string) {
    super("note_modifiee");
  }
}

/** La note entre techniciens dépasse la taille qui peut être enregistrée sans risque d'écrasement. */
export class NoteTropLongue extends Error {
  constructor() {
    super("note_trop_longue");
  }
}

// ---------------------------------------------------------------------------
// Suppressions protégées et doublons d'équipement
// ---------------------------------------------------------------------------

/** Équipements de la ferme qui portent déjà ce nom ou ce numéro de série (hors celui qu'on modifie). */
export function doublonsEquipement(
  existants: readonly Pick<Equipement, "id" | "nom" | "numeroSerie">[],
  saisie: { nom: string; numeroSerie: string },
  saufId?: string,
): { nom: boolean; serie: boolean } {
  const cle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
  const nom = cle(saisie.nom);
  const serie = cle(saisie.numeroSerie);
  const autres = existants.filter((e) => e.id !== saufId);
  return {
    nom: nom !== "" && autres.some((e) => cle(e.nom) === nom),
    serie: serie !== "" && autres.some((e) => cle(e.numeroSerie) === serie),
  };
}

// ---------------------------------------------------------------------------
// Recherche de fermes et filtre par secteur
// ---------------------------------------------------------------------------

/**
 * Recherche de l'accueil : chaque mot tapé doit se retrouver dans le nom de la ferme, sa commune, son secteur,
 * ou dans le nom ou le numéro de série d'un de ses équipements (sans tenir compte des accents ni de la casse).
 */
export function fermeCorrespond(ferme: Pick<Ferme, "nom" | "commune" | "secteur">, equipements: readonly Pick<Equipement, "nom" | "numeroSerie">[], recherche: string): boolean {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return true;
  const texte = sansAccents([ferme.nom, ferme.commune, ferme.secteur, ...equipements.flatMap((e) => [e.nom, e.numeroSerie])].join(" "));
  return mots.every((m) => texte.includes(m));
}

/** Filtre par secteur : "" = tous les secteurs, « Sans secteur » = fermes dont le secteur est vide. */
export function dansSecteur(ferme: Pick<Ferme, "secteur">, secteur: string): boolean {
  if (!secteur) return true;
  const s = ferme.secteur.trim();
  return secteur === SANS_SECTEUR ? s === "" : s === secteur;
}

// ---------------------------------------------------------------------------
// Robot proposé à l'ouverture d'une intervention
// ---------------------------------------------------------------------------

/**
 * Robot sur lequel « Nouvelle intervention » s'ouvre pour une ferme, sans rien demander (22/12/2026) : le premier robot
 * de traite (« Robot 1 »), sinon le premier équipement ; null si la ferme n'en a aucun (fiche « hors robot »).
 * Les autres robots et « Autre » se cochent ensuite dans le formulaire.
 */
export function robotParDefaut<T extends Pick<Equipement, "id" | "nom" | "fermeId" | "categorie">>(equipements: readonly T[], fermeId: string): T | null {
  const tri = (liste: T[]) => liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }))[0] ?? null;
  const deLaFerme = equipements.filter((e) => e.fermeId === fermeId);
  return tri(deLaFerme.filter((e) => e.categorie === "Station de traite")) ?? tri(deLaFerme);
}

// ---------------------------------------------------------------------------
// Robots supprimés : gardés pour l'historique et les garanties, masqués des listes de saisie
// ---------------------------------------------------------------------------

/** La suppression garde la fiche sous ce nom : ses rapports et ses pièces ne passent jamais sur un autre robot. */
export const SUFFIXE_SUPPRIME = " (supprimé)";

export const estSupprime = (e: { nom: string }): boolean => e.nom.endsWith(SUFFIXE_SUPPRIME);

/** Robots proposés à la saisie : les robots en service, plus ceux déjà cochés sur la fiche en cours. */
export function robotsAProposer<E extends { id: string; nom: string }>(equipements: readonly E[], dejaCoches: readonly string[] = []): E[] {
  return equipements.filter((e) => !estSupprime(e) || dejaCoches.includes(e.id));
}
