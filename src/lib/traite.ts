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
  const mois = /^\d{4}-\d{2}/.exec(date ?? "")?.[0];
  if (!modele || !mois) return null;
  const tranches: [string, string, Generation][] =
    modele === "VMS Classic"
      ? [["2006-01", "2011-12", "2006-2011"], ["2012-01", "2013-12", "2012-2013"], ["2014-01", "2015-12", "2014-2015"], ["2016-01", "2017-12", "2016-2017"]]
      : [["2018-01", "2020-12", "2018-2020 (Avant 2021)"], ["2021-01", "2022-12", "2021-2022"], ["2023-01", "2025-06", "2023-juin 2025"], ["2025-07", "9999-12", "Après juin 2025"]];
  return tranches.find(([debut, fin]) => mois >= debut && mois <= fin)?.[2] ?? null;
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
export function resumeFerme(ferme: OptionsFerme, equipements: Pick<Equipement, "categorie" | "modele">[]): string[] {
  const stations = equipements.filter((e) => e.categorie === "Station de traite");
  const badges: string[] = [];
  for (const m of [...MODELES].reverse()) {
    const n = stations.filter((e) => e.modele === m).length;
    if (n > 0) badges.push(`${n}x ${m}`);
  }
  const sansModele = stations.filter((e) => e.modele === null).length;
  if (sansModele > 0) badges.push(`${sansModele}x Station de traite`);
  if (ferme.portesIntelligentes > 0) badges.push(`${ferme.portesIntelligentes} Porte${ferme.portesIntelligentes > 1 ? "s" : ""} intelligente${ferme.portesIntelligentes > 1 ? "s" : ""}`);
  return [...badges, ...OPTIONS_EQUIPEMENT.filter((o) => ferme.options.includes(o))];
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
export type RobotSaisi = { nom: string; modele: Modele; generation: Generation | null; orientation: Orientation | null; /** Date de mise en route "AAAA-MM-JJ", facultative. */ miseEnRoute?: string };

/** Nouvelle ligne du parc : "Robot 1", "Robot 2"... en VMS V300 par défaut. */
export function robotSuivant(robots: readonly RobotSaisi[]): RobotSaisi {
  return { nom: `Robot ${robots.length + 1}`, modele: "VMS V300", generation: null, orientation: null };
}

export type TypeIntervention = "depannage" | "preventif";

export type Ferme = {
  id: string;
  nom: string;
  commune: string;
  telephone: string;
  noteAcces: string;
  /** Adresse complète pour le GPS, "" si elle n'est pas renseignée. */
  adresse: string;
  /** 2e numéro (associé, salarié). */
  telephone2: string;
  /** Code du portail ou consigne d'accès courte. */
  codePortail: string;
  /** Nombre de portes intelligentes sur la ferme (0 = aucune). */
  portesIntelligentes: number;
  options: OptionEquipement[];
  /** Secteur géographique (tournée), "" s'il n'est pas renseigné. */
  secteur: string;
  /** Périodicité de l'entretien du compresseur, en années (4 par défaut). */
  intervalleCompresseur: number;
  /** Dernier entretien du compresseur "AAAA-MM-JJ", null s'il n'a jamais été noté. */
  dernierCompresseur: string | null;
  notesCompresseur: string;
  /** E-mail du client (destinataire du rapport d'intervention), absent ou "" s'il n'est pas renseigné. */
  email?: string;
} & SuiviPreventif;

/** Suivi préventif d'une ferme : l'entretien est fait pour toute la ferme en même temps. */
export type SuiviPreventif = {
  /** Dernier entretien "AAAA-MM-JJ" ou null (premier entretien à venir). */
  dernierEntretien: string | null;
  prochainEntretien: string | null;
  /** Numéro du dernier kit fait (1 à 12) ou null s'il n'est pas connu. */
  dernierKit: number | null;
  prochainKit: number | null;
  notesEntretien: string;
};

export type Equipement = {
  id: string;
  fermeId: string;
  nom: string;
  categorie: Categorie;
  numeroSerie: string;
  notes: string;
  /** Modèle du robot ; null pour "Autre" ou une station pas encore renseignée. */
  modele: Modele | null;
  generation: Generation | null;
  orientation: Orientation | null;
  options: OptionEquipement[];
  /** Dernier entretien connu (tableau des entretiens), "AAAA-MM-JJ" ou null. */
  dernierEntretien: string | null;
  /** Prochain entretien prévu, "AAAA-MM-JJ" ou null. */
  prochainEntretien: string | null;
  notesEntretien: string;
  /** Prochain kit à faire (1 à 12) quand il est connu ; suit celui de la ferme. */
  prochainKit?: number | null;
  /** Date de mise en route "AAAA-MM-JJ" ou null : point de départ de la garantie constructeur (1 an). */
  miseEnRoute: string | null;
  /** Dernier contrôle Optitraite "AAAA-MM-JJ" ou null (jamais fait ou date inconnue). */
  dernierOptitraite: string | null;
  notesOptitraite: string;
};

export type Role = "admin" | "tech" | "secretaire";

export const LIBELLE_ROLE: Record<Role, string> = {
  admin: "Admin",
  tech: "Technicien",
  secretaire: "Secrétaire",
};

/** Réglage par défaut du détecteur de pannes récurrentes. */
export const ALERTE_DEFAUT = { min: 2, jours: 90 } as const;

export type Concession = {
  id: string;
  nom: string;
  /** Emplacement du logo dans le dossier des logos, "" s'il n'y en a pas. */
  logoChemin: string;
  adresse: string;
  telephone: string;
  emailSecretariat: string;
  alerteMin: number;
  alerteJours: number;
};

export type Profil = {
  id: string;
  nomComplet: string;
  role: Role;
  concessionId: string;
  concessionNom: string;
  concession: Concession;
  /** Propriétaire de l'application : seul compte qui voit l'espace Super-Admin. */
  superAdmin: boolean;
  /** Concession suspendue par le Super-Admin : l'application est fermée pour ce compte. */
  suspendue: boolean;
  /** Concession cliente que le Super-Admin consulte à la place de la sienne, sinon null. */
  inspection: { id: string; nom: string } | null;
  /** L'invitation à activer les notifications a déjà reçu une réponse (sur n'importe quel appareil). */
  inviteNotificationsVue: boolean;
  /** Case « Voir valeur des pièces » de ce compte ; absente tant que le réglage n'existe pas dans la base. */
  valeurPieces?: boolean;
};

export type EtatAcces = Pick<Profil, "nomComplet" | "role" | "concessionId" | "concessionNom" | "superAdmin" | "suspendue" | "inspection"> & {
  /** Concession dont les données sont visibles ; null quand l'accès est fermé. */
  concessionEffectiveId: string | null;
};

/** Lit la réponse de la base sur l'accès du compte connecté ; null si le compte n'a pas de concession. */
export function lireEtatAcces(brut: unknown): EtatAcces | null {
  if (typeof brut !== "object" || brut === null) return null;
  const e = brut as Record<string, unknown>;
  const texte = (cle: string) => {
    const v = e[cle];
    return typeof v === "string" ? v : "";
  };
  const concessionId = texte("concession_id");
  if (!concessionId) return null;
  const superAdmin = e["est_super_admin"] === true;
  const inspecteeId = texte("concession_inspectee_id");
  const role = texte("role");
  return {
    nomComplet: texte("nom_complet"),
    role: role === "admin" || role === "secretaire" ? role : "tech",
    concessionId,
    concessionNom: texte("concession_nom"),
    superAdmin,
    // Le Super-Admin n'est jamais bloqué : il doit pouvoir réactiver une concession.
    suspendue: !superAdmin && e["concession_active"] === false,
    inspection: superAdmin && inspecteeId && inspecteeId !== concessionId ? { id: inspecteeId, nom: texte("concession_inspectee_nom") } : null,
    concessionEffectiveId: texte("concession_effective_id") || null,
  };
}

/** Une pièce connue du catalogue de la concession, retrouvée par son code-barres. */
export type PieceCatalogue = {
  id: string;
  codeBarres: string;
  reference: string;
  designation: string;
  /** Anciennes références remplacées par celle-ci, séparées par des virgules. */
  anciennesRefs?: string;
};

export type Membre = { id: string; nomComplet: string; role: Role; actif?: boolean };

export type Piece = {
  reference: string;
  designation: string;
  quantite: number;
  aRecommander: boolean;
  /** Pièce sous garantie constructeur, à conserver. Absent dans un brouillon : suit la garantie du robot à la date de l'intervention. */
  sousGarantie?: boolean;
  /** Robot sur lequel la pièce a été posée ; null : « Autre (hors robot) » ; absent : pas encore précisé (anciennes fiches, brouillon). */
  equipementId?: string | null;
  /** Garantie posée automatiquement : la même pièce avait été posée sur ce robot il y a moins d'un an. */
  garantieAuto?: boolean;
  /** Date (AAAA-MM-JJ) de la pose précédente qui a déclenché la garantie automatique. */
  posePrecedente?: string | null;
  /** Pièce empruntée à ce collègue (info interne à l'équipe, jamais sur le PDF ni le mail) ; null ou absent : ma propre pièce. */
  empruntA?: PreteurPiece | null;
};
/** Collègue qui a prêté une pièce. */
export type PreteurPiece = { id: string; nom: string };

export type Intervention = {
  id: string;
  /** Révision serveur au moment de l’ouverture, pour la validation Codial. */
  revision?: number;
  techId?: string | null;
  /** null : intervention « Autre (hors robot) », rattachée directement à la ferme. */
  equipementId: string | null;
  /** Tous les robots concernés (le premier est `equipementId`) ; absent ou vide : seulement `equipementId`. */
  equipementIds?: string[];
  /** Ferme de l'intervention ; absente des anciennes lignes, où elle se retrouve par l'équipement. */
  fermeId?: string | null;
  /** Précision facultative d'une intervention hors robot (compresseur, tank, lavage…). */
  autreLibelle?: string;
  /** Le client était-il présent durant l'intervention ? null ou absent : question jamais posée (anciens rapports). */
  clientPresent?: boolean | null;
  date: string; // AAAA-MM-JJ
  type: TypeIntervention;
  technicien: string;
  dureeMinutes: number | null;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  saisiCodial: boolean;
  /** Modifiée par son auteur après la saisie Codial : repassée « À saisir », avec un badge pour le secrétariat. */
  modifieApresSaisie?: boolean;
  /** Numéro de visite du cycle préventif (1 à 12) ; null pour un dépannage ou un ancien préventif. */
  numeroVisite: number | null;
  /** Emplacements des photos dans le dossier des photos (3 au plus). */
  photos: string[];
  /** Intervention passée en astreinte. */
  astreinte: boolean;
  /** Heures de début et de fin "HH:MM", null si elles ne sont pas renseignées. */
  heureDebut: string | null;
  heureFin: string | null;
};

// ---------------------------------------------------------------------------
// Intervention « Autre (hors robot) » : rattachée à la ferme, sans équipement
// ---------------------------------------------------------------------------

export const AUTRE_EQUIPEMENT = "Autre (hors robot)";
export const AUTRE_LIBELLE_MAX = 120;

/** Ferme d'une intervention : celle qu'elle porte, sinon celle de son équipement (anciennes lignes). */
export function fermeIdDe(i: Pick<Intervention, "fermeId">, equipement?: Pick<Equipement, "fermeId"> | null): string | null {
  return i.fermeId ?? equipement?.fermeId ?? null;
}

type Robots = Pick<Intervention, "equipementId"> & { equipementIds?: readonly string[] | undefined };
type Precision = { autreLibelle?: string | undefined };

/** Tous les robots d'une intervention, sans doublon, le premier étant celui de `equipementId`. Vide : hors robot. */
export function robotsDe(i: Robots): string[] {
  return [...new Set([...(i.equipementId ? [i.equipementId] : []), ...(i.equipementIds ?? [])])];
}

/** L'intervention concerne-t-elle ce robot (seul ou parmi plusieurs) ? */
export function concerneRobot(i: Robots, equipementId: string): boolean {
  return i.equipementId === equipementId || (i.equipementIds ?? []).includes(equipementId);
}

/** « Autre (hors robot) » fait-il partie de l'intervention ? Seul (aucun robot), ou coché en plus des robots (précision enregistrée). */
export function avecAutre(i: Robots & Precision): boolean {
  return robotsDe(i).length === 0 || Boolean(i.autreLibelle?.trim());
}

/**
 * Nom affiché à la place de l'équipement : tous les robots concernés (« VMS 1, VMS 2 »), suivis de la précision
 * « hors robot » si elle est cochée en plus ; sans robot, la précision saisie, sinon « Autre (hors robot) ».
 * `nomDe` retrouve le nom des autres robots ; sans lui, seul `equipement` (le premier robot) est nommé.
 */
export function nomEquipementDe(i: Robots & Precision, equipement?: Pick<Equipement, "nom"> | null, nomDe?: (equipementId: string) => string | undefined): string {
  const ids = robotsDe(i);
  const autre = i.autreLibelle?.trim() ?? "";
  if (ids.length === 0) return autre || AUTRE_EQUIPEMENT;
  const noms = ids.flatMap((id) => {
    const nom = id === i.equipementId && equipement ? equipement.nom : nomDe?.(id);
    return nom ? [nom] : [];
  });
  if (noms.length === 0) return "—";
  return [...noms, ...(autre ? [autre] : [])].join(", ");
}

/** L'intervention concerne-t-elle cette ferme ? Par un de ses équipements, ou directement (hors robot). */
export function estDeLaFerme(i: Robots & Pick<Intervention, "fermeId">, fermeId: string, idsEquipements: ReadonlySet<string>): boolean {
  const ids = robotsDe(i);
  return ids.length > 0 ? ids.some((id) => idsEquipements.has(id)) : i.fermeId === fermeId;
}

/** Dernière date par ferme en un passage, avec la même règle que estDeLaFerme (multi-robots et hors robot). */
export function dernieresDatesParFerme(interventions: readonly (Robots & Pick<Intervention, "fermeId" | "date">)[], equipements: readonly Pick<Equipement, "id" | "fermeId">[]): Map<string, string> {
  const fermes = new Map(equipements.map((e) => [e.id, e.fermeId]));
  const dates = new Map<string, string>();
  for (const i of interventions) {
    const robots = robotsDe(i);
    const lieux = robots.length ? robots.map((id) => fermes.get(id)) : [i.fermeId];
    for (const ferme of lieux) {
      if (ferme && i.date > (dates.get(ferme) ?? "")) dates.set(ferme, i.date);
    }
  }
  return dates;
}

/** Équipement, ferme et libellés d'une intervention, sans jamais échouer quand elle n'a pas d'équipement. */
export function situerIntervention<E extends Pick<Equipement, "id" | "nom" | "fermeId">, F extends Pick<Ferme, "id" | "nom">>(
  i: Pick<Intervention, "equipementId" | "equipementIds" | "fermeId" | "autreLibelle">,
  equipements: ReadonlyMap<string, E>,
  fermes: ReadonlyMap<string, F>,
): { eq: E | undefined; ferme: F | undefined; equipement: string; fermeNom: string; fermeId: string } {
  const eq = i.equipementId ? equipements.get(i.equipementId) : undefined;
  const fermeId = fermeIdDe(i, eq);
  const ferme = fermeId ? fermes.get(fermeId) : undefined;
  return { eq, ferme, equipement: nomEquipementDe(i, eq, (id) => equipements.get(id)?.nom), fermeNom: ferme?.nom ?? "—", fermeId: ferme?.id ?? "" };
}

/** Boutons − / + d'une pièce : jamais sous 1 (la corbeille seule retire la pièce). */
export function quantiteAjustee(actuelle: number, delta: number): number {
  const base = Number.isFinite(actuelle) && actuelle >= 1 ? Math.round(actuelle) : 1;
  return Math.max(1, base + delta);
}

// ---------------------------------------------------------------------------
// Client présent durant l'intervention (mention portée sur le rapport)
// ---------------------------------------------------------------------------

const PRESENCE_CLIENT = "Client présent durant l'intervention : ";
const LIGNE_PRESENCE = /(?:^|\n)[ \t]*Client présent durant l'intervention : (Oui|Non)[ \t]*$/;

/**
 * La réponse est rangée en dernière ligne du compte-rendu enregistré (la base n'a pas de champ pour elle) ;
 * l'application la retire du texte à la lecture et la remet à l'enregistrement. null : aucune ligne ajoutée.
 */
export function avecPresenceClient(texte: string, present: boolean | null | undefined): string {
  const propre = separerPresenceClient(texte).texte;
  if (present === null || present === undefined) return propre;
  return `${propre}${propre ? "\n\n" : ""}${PRESENCE_CLIENT}${present ? "Oui" : "Non"}`;
}

/** Sépare le compte-rendu de la réponse « client présent » rangée en dernière ligne ; null si elle n'y est pas. */
export function separerPresenceClient(texte: string): { texte: string; clientPresent: boolean | null } {
  const fin = texte.trimEnd();
  const trouve = LIGNE_PRESENCE.exec(fin);
  if (!trouve) return { texte, clientPresent: null };
  return { texte: fin.slice(0, trouve.index).trimEnd(), clientPresent: trouve[1] === "Oui" };
}

/** Phrase du rapport PDF et du mail ; "" quand la question n'a pas été posée (anciens rapports). */
export function mentionPresenceClient(present: boolean | null | undefined): string {
  if (present === null || present === undefined) return "";
  return present ? "Le client était présent durant l'intervention." : "Le client n'était pas présent durant l'intervention.";
}

export type ChampObligatoire = "technicien" | "date" | "ferme" | "equipement" | "temps" | "heuresAstreinte" | "compteRendu" | "clientPresent";
export const LIBELLE_CHAMP: Record<ChampObligatoire, string> = {
  heuresAstreinte: "Heures d'astreinte (début et fin)",
  technicien: "Technicien",
  date: "Date",
  ferme: "Ferme",
  equipement: "Équipement",
  temps: "Temps passé (durée ou heures de début et de fin)",
  compteRendu: "Compte-rendu / Travaux effectués",
  clientPresent: "Client présent (Oui / Non)",
};

/**
 * Champs obligatoires encore vides, dans l'ordre du formulaire. Pièces et photos ne sont jamais exigées.
 * `equipement` : true dès qu'un robot ou « Autre (hors robot) » est choisi. Temps : une durée > 0 ou les deux horaires,
 * pour un dépannage seulement (un préventif occupe la journée : aucun temps demandé). Client présent : Oui ou Non.
 */
export function champsManquants(s: { type: TypeIntervention; technicien: string; date: string; ferme: boolean; equipement: boolean; dureeMinutes: number; heureDebut: string | null; heureFin: string | null; compteRendu: string; clientPresent: boolean | null; /** Case « Astreinte » cochée : les heures de début et de fin deviennent obligatoires. */ astreinte?: boolean }): ChampObligatoire[] {
  const manquants: ChampObligatoire[] = [];
  if (!s.ferme) manquants.push("ferme");
  if (!s.equipement) manquants.push("equipement");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) manquants.push("date");
  if (!s.technicien.trim()) manquants.push("technicien");
  if (s.type === "depannage" && !(s.dureeMinutes > 0) && !(s.heureDebut && s.heureFin)) manquants.push("temps");
  if (s.astreinte && !(minutesDeHeure(s.heureDebut) !== null && minutesDeHeure(s.heureFin) !== null)) manquants.push("heuresAstreinte");
  if (!s.compteRendu.trim()) manquants.push("compteRendu");
  if (s.clientPresent === null) manquants.push("clientPresent");
  return manquants;
}

/** Rappel "À prévoir à la prochaine visite", épinglé sur un équipement tant qu'il n'est pas fait. */
export type Rappel = { id: string; equipementId: string; description: string; auteur: string; /** AAAA-MM-JJ */ date: string };

export const VISITES_CYCLE = 12;
export const PHOTOS_MAX = 3;
/** Plus grande dimension d'une photo après allègement (largeur d'un paysage, hauteur d'un portrait). */
export const PHOTO_COTE_MAX = 1280;
export const PHOTO_QUALITE = 0.75;
/** En dessous de 200 Ko, une photo JPEG est déjà légère : elle est gardée telle quelle. */
export const PHOTO_POIDS_INTACT = 200 * 1024;
/** Limite du dossier de photos : au-delà, l'envoi serait refusé. */
export const PHOTO_POIDS_MAX = 3 * 1024 * 1024;

/** Photo à garder sans la retravailler : JPEG (seul format accepté par le dossier de photos) de moins de 200 Ko. */
export function photoIntacte(octets: number, type: string): boolean {
  return octets > 0 && octets < PHOTO_POIDS_INTACT && type === "image/jpeg";
}

/** Texte de l'indicateur pendant l'allègement : « Compression 2 / 3… » dès qu'il y a plusieurs photos. */
export function libelleCompression(rang: number, total: number): string {
  return total > 1 ? `Compression ${Math.min(rang, total)} / ${total}…` : "Préparation…";
}

export const LIBELLE_TYPE: Record<TypeIntervention, string> = {
  depannage: "Dépannage",
  preventif: "Maintenance préventive",
};

const MOIS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** "2026-12-02" -> "2 déc. 2026" (sans dépendre du fuseau ni de la langue du navigateur). */
export function formatDate(iso: string): string {
  const [a, m, j] = iso.split("-");
  const mois = MOIS[Number(m) - 1];
  if (!a || !j || !mois) return iso;
  return `${Number(j)} ${mois} ${a}`;
}

/** Temps affiché au secrétariat : la durée pour un dépannage, "Préventif" pour une maintenance. */
/** "2026-08-12" -> "12/08/2026". */
export function formatDateCourte(iso: string): string {
  const [a, m, j] = iso.split("-");
  if (!a || !m || !j) return iso;
  return `${j}/${m}/${a}`;
}

type Visite = Pick<Intervention, "type" | "date" | "numeroVisite">;

/** Le préventif le plus récent de la liste (interventions d'un même équipement), ou null. */
function dernierPreventif<T extends Visite>(interventions: T[]): T | null {
  let dernier: T | null = null;
  for (const i of interventions) if (i.type === "preventif" && (!dernier || i.date > dernier.date)) dernier = i;
  return dernier;
}

/** Visite proposée pour le prochain préventif : dernière + 1, retour à 1 après la 12, 1 sans préventif numéroté. */
export function prochaineVisite(interventions: Visite[]): number {
  const n = dernierPreventif(interventions)?.numeroVisite;
  if (!n || n < 1 || n >= VISITES_CYCLE) return 1;
  return n + 1;
}

/** Bandeau de suivi de la fiche équipement, ou null si aucun préventif n'a été enregistré. */
export function suiviPreventif(interventions: Visite[]): string | null {
  const dernier = dernierPreventif(interventions);
  if (!dernier) return null;
  const visite = dernier.numeroVisite ? `Visite ${dernier.numeroVisite} (${formatDateCourte(dernier.date)})` : formatDateCourte(dernier.date);
  return `Dernier préventif : ${visite} → Prochaine : Visite ${prochaineVisite(interventions)}`;
}

/** "Dépannage", "Maintenance préventive" ou "Maintenance préventive — Visite 5/12". */
export function libelleIntervention(i: Pick<Intervention, "type" | "numeroVisite">): string {
  if (i.type === "preventif" && i.numeroVisite) return `${LIBELLE_TYPE.preventif} — Visite ${i.numeroVisite}/${VISITES_CYCLE}`;
  return LIBELLE_TYPE[i.type];
}

/** Taille d'une photo avant envoi : plus grande dimension à 1280 px au plus, proportions gardées, jamais agrandie. */
export function dimensionsPhoto(largeur: number, hauteur: number, max = PHOTO_COTE_MAX): { largeur: number; hauteur: number } {
  const echelle = Math.min(1, max / Math.max(largeur, hauteur, 1));
  return { largeur: Math.max(1, Math.round(largeur * echelle)), hauteur: Math.max(1, Math.round(hauteur * echelle)) };
}

export function formatTemps(i: Pick<Intervention, "type" | "dureeMinutes">): string {
  if (i.type === "preventif") return "Préventif";
  const total = i.dureeMinutes ?? 0;
  if (total <= 0) return "—";
  const h = Math.floor(total / 60);
  const min = total % 60;
  if (h === 0) return `${min} min`;
  return `${h} h ${String(min).padStart(2, "0")}`;
}

export function aRecommander(i: Pick<Intervention, "pieces">): boolean {
  return i.pieces.some((p) => p.aRecommander);
}

// ---------------------------------------------------------------------------
// Garantie constructeur (1 an à partir de la mise en route)
// ---------------------------------------------------------------------------

/** Premier jour hors garantie : mise en route + 1 an. */
export function finGarantie(miseEnRoute: string): string {
  return ajouterMois(miseEnRoute, 12);
}
/** Sous garantie à la date `jour` : mise en route renseignée ET jour strictement avant mise en route + 1 an. */
export function sousGarantie(miseEnRoute: string | null | undefined, jour: string): boolean {
  return Boolean(miseEnRoute) && jour < finGarantie(miseEnRoute as string);
}
/** Intervention "GARANTIE" : robot sous garantie à la date de l'intervention, ou au moins une pièce marquée sous garantie. */
export function interventionSousGarantie(i: Pick<Intervention, "date" | "pieces">, equipement: Partial<Pick<Equipement, "miseEnRoute">> | undefined): boolean {
  return sousGarantie(equipement?.miseEnRoute, i.date) || i.pieces.some((p) => p.sousGarantie === true);
}

// ---------------------------------------------------------------------------
// Pièces par robot et garantie « pièce de moins d'un an »
// ---------------------------------------------------------------------------

/** Une même pièce reposée sur le même robot strictement moins de 365 jours après la pose précédente passe en garantie. */
export const JOURS_GARANTIE_PIECE = 365;
export const BADGE_PIECE_MOINS_UN_AN = "Pièce < 1 an";

type Pose = Pick<Intervention, "id" | "date" | "equipementId" | "pieces"> & { equipementIds?: readonly string[] | undefined; autreLibelle?: string | undefined };

/** Robot d'une pièce déjà enregistrée : celui de la ligne, sinon (anciennes fiches) le seul robot de l'intervention ; undefined : inconnu. */
export function robotDePiece(p: Pick<Piece, "equipementId">, i: Robots & Precision): string | null | undefined {
  if (p.equipementId !== undefined) return p.equipementId;
  const ids = robotsDe(i);
  if (ids.length === 0) return null;
  return ids.length === 1 && !i.autreLibelle?.trim() ? ids[0] : undefined;
}

const joursEntre = (avant: string, apres: string) => Math.round((Date.parse(`${apres}T00:00:00Z`) - Date.parse(`${avant}T00:00:00Z`)) / 86_400_000);

/**
 * Date de la dernière pose de cette même pièce (référence normalisée, anciennes références comprises) sur CE robot,
 * strictement moins de 365 jours avant `date` (jamais après) ; null s'il n'y en a pas. `exclureId` : l'intervention en cours de modification.
 */
export function posePrecedente(
  historique: readonly Pose[],
  reference: string,
  equipementId: string,
  date: string,
  exclureId?: string | null,
  remplacements?: ReadonlyMap<string, string>,
): string | null {
  const cle = (r: string) => {
    const ref = normaliserReference(r);
    return remplacements?.get(ref) ?? ref;
  };
  const ref = cle(reference);
  if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  let trouvee: string | null = null;
  for (const i of historique) {
    if (i.id === exclureId || i.date > date) continue;
    const ecart = joursEntre(i.date, date);
    if (!(ecart >= 0 && ecart < JOURS_GARANTIE_PIECE)) continue;
    if (!i.pieces.some((p) => cle(p.reference) === ref && robotDePiece(p, i) === equipementId)) continue;
    if (trouvee === null || i.date > trouvee) trouvee = i.date;
  }
  return trouvee;
}

/** Ce qu'il faut pour situer et juger les pièces d'une intervention en cours de saisie. */
export type ContextePieces = {
  /** Robots cochés sur l'intervention, dans l'ordre affiché. */
  robots: readonly Pick<Equipement, "id" | "nom" | "miseEnRoute">[];
  /** « Autre (hors robot) » est coché. */
  autre: boolean;
  date: string;
  /** Historique complet des robots cochés. */
  historique: readonly Pose[];
  exclureId?: string | null;
  remplacements?: ReadonlyMap<string, string>;
};

export type EtatPiece = {
  /** Robot retenu pour la pièce ; null : « Autre (hors robot) ». */
  equipementId: string | null;
  robot: string;
  /** Pose de moins d'un an sur ce robot, null sinon. */
  posePrecedente: string | null;
  /** Case « Garantie » : le choix fait à la main, sinon pose de moins d'un an ou robot sous garantie constructeur. */
  sousGarantie: boolean;
};

/** Cible d'une pièce parmi celles cochées : son robot s'il l'est encore, sinon « Autre » s'il a été choisi, sinon le premier robot coché. */
export function ciblePiece(p: Pick<Piece, "equipementId">, c: Pick<ContextePieces, "robots" | "autre">): string | null {
  if (typeof p.equipementId === "string" && c.robots.some((r) => r.id === p.equipementId)) return p.equipementId;
  if (p.equipementId === null && c.autre) return null;
  return c.robots[0]?.id ?? null;
}

/** Une cible décochée perd ses pièces ; aucune réattribution au robot restant. */
export function piecesDesCibles(pieces: readonly Piece[], robots: readonly string[], autre: boolean): Piece[] {
  return pieces.filter((p) => p.equipementId === undefined || (p.equipementId === null ? autre : robots.includes(p.equipementId)));
}

export function etatPiece(p: Piece, c: ContextePieces): EtatPiece {
  const equipementId = ciblePiece(p, c);
  const robot = equipementId ? c.robots.find((r) => r.id === equipementId) : undefined;
  const precedente = equipementId && p.reference.trim() ? posePrecedente(c.historique, p.reference, equipementId, c.date, c.exclureId, c.remplacements) : null;
  return {
    equipementId,
    robot: robot?.nom ?? AUTRE_EQUIPEMENT,
    posePrecedente: precedente,
    sousGarantie: p.sousGarantie ?? (precedente !== null || sousGarantie(robot?.miseEnRoute, c.date)),
  };
}

/**
 * Pièces affichées dans le formulaire : les lignes d'une même référence (une par robot) forment une seule pièce.
 * Renvoie les numéros de ligne de chaque pièce. `isole` : lignes dont la référence est en cours de saisie,
 * gardées ensemble et à part pour ne pas se mélanger à une autre pièce pendant la frappe.
 */
export function grouperPieces(pieces: readonly Pick<Piece, "reference">[], isole: readonly number[] = []): number[][] {
  const groupes: number[][] = [];
  const parRef = new Map<string, number[]>();
  let aPart: number[] | undefined;
  pieces.forEach((p, n) => {
    if (isole.includes(n)) {
      if (!aPart) groupes.push((aPart = []));
      aPart.push(n);
      return;
    }
    const ref = normaliserReference(p.reference);
    const existant = ref ? parRef.get(ref) : undefined;
    if (existant) return void existant.push(n);
    const nouveau = [n];
    if (ref) parRef.set(ref, nouveau);
    groupes.push(nouveau);
  });
  return groupes;
}

/** Pièces prêtes à enregistrer : lignes sans référence écartées, robot, garantie et pose précédente fixés. */
export function piecesAEnregistrer(pieces: readonly Piece[], c: ContextePieces): (Piece & { equipementId: string | null; sousGarantie: boolean; garantieAuto: boolean; posePrecedente: string | null })[] {
  if (pieces.some((p) => !p.reference.trim())) throw new Error("Renseignez la référence de chaque pièce avant de valider l’intervention.");
  return pieces
    .filter((p) => p.equipementId === undefined || p.equipementId === null || c.robots.some((r) => r.id === p.equipementId))
    .map((p) => {
      const e = etatPiece(p, c);
      const auto = e.posePrecedente !== null && e.sousGarantie;
      return {
        reference: p.reference.trim(),
        designation: p.designation.trim(),
        quantite: Math.max(1, Math.round(p.quantite) || 1),
        aRecommander: p.aRecommander,
        equipementId: e.equipementId,
        sousGarantie: e.sousGarantie,
        garantieAuto: auto,
        posePrecedente: auto ? e.posePrecedente : null,
      };
    });
}

/** Au moins une pièce passée en garantie parce qu'elle avait moins d'un an sur son robot. */
export function aPieceMoinsUnAn(i: Pick<Intervention, "pieces">): boolean {
  return i.pieces.some((p) => p.garantieAuto === true);
}

/** « Déjà posée le 12/04/2026 sur VMS 1 » ; "" sans pose précédente. */
export function rappelPosePrecedente(date: string | null | undefined, robot?: string): string {
  return date ? `Déjà posée le ${formatDateCourte(date)}${robot ? ` sur ${robot}` : ""}` : "";
}

/**
 * Interventions concernant ce robot, avec seulement les pièces posées sur lui (ou dont le robot n'est pas précisé) :
 * une pièce posée sur le robot voisin lors de la même intervention ne compte pas dans ses pannes récurrentes.
 */
export function interventionsDuRobot<T extends Robots & Pick<Intervention, "pieces"> & Precision>(interventions: readonly T[], equipementId: string): T[] {
  return interventions
    .filter((i) => concerneRobot(i, equipementId))
    .map((i) => {
      const pieces = i.pieces.filter((p) => {
        const robot = robotDePiece(p, i);
        return robot === undefined || robot === equipementId;
      });
      return pieces.length === i.pieces.length ? i : { ...i, pieces };
    });
}

export function nombrePieces(i: Pick<Intervention, "pieces">): number {
  return i.pieces.reduce((n, p) => n + p.quantite, 0);
}

export function trierParDateDesc<T extends { date: string }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => b.date.localeCompare(a.date));
}

export function lienTelephone(tel: string): string {
  return `tel:${tel.replace(/[^\d+]/g, "")}`;
}

/** Date du jour au format AAAA-MM-JJ, dans le fuseau de l'appareil. */
export function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Référence comparable : majuscules, sans espaces ("ab 12-c" et "AB12-C" désignent la même pièce). */
export function normaliserReference(reference: string): string {
  return reference.replace(/\s+/g, "").toUpperCase();
}

export type Recurrence = {
  reference: string;
  nombre: number;
  remplacements: { date: string; technicien: string }[];
};

/**
 * Pannes récurrentes d'un équipement : une même référence de pièce (normalisée) posée lors d'au
 * moins `regle.min` interventions sur les `regle.jours` derniers jours (2 et 90 par défaut,
 * réglables par concession). Liste vide s'il n'y a aucune récurrence.
 * `interventions` : celles de CET équipement uniquement.
 */
export function pannesRecurrentes(
  interventions: Pick<Intervention, "date" | "technicien" | "pieces">[],
  jour: string,
  regle: { min: number; jours: number } = ALERTE_DEFAUT,
  /** Ancienne référence -> nouvelle (voir `tableRemplacements`) : les deux sont comptées ensemble. */
  remplacements?: ReadonlyMap<string, string>,
): Recurrence[] {
  const min = Math.max(2, Math.round(regle.min) || ALERTE_DEFAUT.min);
  const jours = Math.max(1, Math.round(regle.jours) || ALERTE_DEFAUT.jours);
  const limite = new Date(`${jour}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - jours);
  const debut = limite.toISOString().slice(0, 10);
  const parRef = new Map<string, { date: string; technicien: string }[]>();
  for (const i of interventions) {
    if (i.date < debut || i.date > jour) continue;
    const refs = new Set(
      i.pieces
        .map((p) => {
          const ref = normaliserReference(p.reference);
          return remplacements?.get(ref) ?? ref;
        })
        .filter(Boolean),
    );
    for (const ref of refs) {
      const liste = parRef.get(ref) ?? [];
      liste.push({ date: i.date, technicien: i.technicien });
      parRef.set(ref, liste);
    }
  }
  return [...parRef]
    .filter(([, liste]) => liste.length >= min)
    .map(([reference, liste]) => ({
      reference,
      nombre: liste.length,
      remplacements: trierParDateDesc(liste),
    }))
    .sort((a, b) => b.nombre - a.nombre || a.reference.localeCompare(b.reference));
}

/** Texte sans accents ni majuscules, pour les recherches. */
export function sansAccents(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Contenu du rapport PDF remis au client. Les champs sont recopiés un par un : les
 * « Notes entre techs » de l'équipement n'en font volontairement pas partie.
 */
export type DonneesRapport = {
  concession: string;
  adresse: string;
  telephone: string;
  /** Logo de la concession (image PNG ou JPEG en data URL), ajouté au moment de créer le PDF. */
  logo?: string;
  date: string;
  type: TypeIntervention;
  /** Numéro de visite du cycle préventif, null pour un dépannage. */
  numeroVisite: number | null;
  technicien: string;
  ferme: string;
  ville: string;
  equipement: string;
  numeroSerie: string;
  dureeMinutes: number | null;
  probleme: string;
  travaux: string;
  remarques: string;
  /** `robot` : nom du robot de la pièce (ou « Autre (hors robot) »), présent seulement s'il est connu. */
  pieces: (Piece & { robot?: string })[];
  /** Date de mise en route, présente seulement si le robot est sous garantie à la date de l'intervention. */
  garantieMiseEnRoute?: string;
  /** Réponse à « Client présent durant l'intervention ? » ; absente des anciens rapports. */
  clientPresent?: boolean;
  /** Référence courte du rapport (début de son identifiant). */
  reference?: string;
  /** Adresse complète et numéros de la ferme, quand ils sont renseignés. */
  fermeAdresse?: string;
  fermeTelephones?: string[];
  heureDebut?: string;
  heureFin?: string;
  astreinte?: boolean;
  /** Intervention « Autre (hors robot) ». */
  horsRobot?: boolean;
  /** Photos de l'intervention (images en data URL), ajoutées au moment de créer le PDF. */
  photos?: string[];
};

export function donneesRapport(
  concession: string | Pick<Concession, "nom" | "adresse" | "telephone">,
  i: Intervention,
  equipement: (Pick<Equipement, "nom" | "numeroSerie"> & Partial<Pick<Equipement, "miseEnRoute">>) | undefined,
  ferme: (Pick<Ferme, "nom" | "commune"> & Partial<Pick<Ferme, "adresse" | "telephone" | "telephone2">>) | undefined,
  /** Équipements de la concession : nomme les autres robots d'une intervention sur plusieurs robots, et le robot de chaque pièce. */
  tous: readonly Pick<Equipement, "id" | "nom" | "numeroSerie">[] = [],
): DonneesRapport {
  const miseEnRoute = equipement?.miseEnRoute;
  const parId = new Map(tous.map((e) => [e.id, e]));
  const ids = robotsDe(i);
  const plusieurs = ids.length > 1 || (ids.length === 1 && Boolean(i.autreLibelle?.trim()));
  const series = ids.flatMap((id) => {
    const e = id === i.equipementId && equipement ? equipement : parId.get(id);
    return e?.numeroSerie ? [ids.length > 1 ? `${e.nom} : ${e.numeroSerie}` : e.numeroSerie] : [];
  });
  const robotPiece = (p: Piece): string | undefined => {
    const id = robotDePiece(p, i);
    if (id === undefined || !plusieurs) return undefined;
    return id === null ? i.autreLibelle?.trim() || AUTRE_EQUIPEMENT : ((id === i.equipementId && equipement ? equipement.nom : parId.get(id)?.nom) ?? undefined);
  };
  const depannage = i.type === "depannage";
  const c = typeof concession === "string" ? { nom: concession, adresse: "", telephone: "" } : concession;
  return {
    concession: c.nom,
    adresse: c.adresse,
    telephone: c.telephone,
    date: i.date,
    type: i.type,
    numeroVisite: depannage ? null : i.numeroVisite,
    technicien: i.technicien,
    ferme: ferme?.nom ?? "",
    ville: ferme?.commune ?? "",
    equipement: ids.length === 0 || equipement || parId.size > 0 ? nomEquipementDe(i, equipement, (id) => parId.get(id)?.nom).replace(/^—$/, "") : "",
    numeroSerie: series.join(" · "),
    dureeMinutes: depannage ? i.dureeMinutes : null,
    // Compte-rendu unique ; `travaux` ne porte plus que le complément des anciennes interventions saisies en deux champs.
    probleme: compteRendu(i).principal,
    travaux: compteRendu(i).complement,
    remarques: depannage ? "" : i.remarques,
    pieces: i.pieces.map((p) => {
      const robot = robotPiece(p);
      return {
        reference: p.reference,
        designation: p.designation,
        quantite: p.quantite,
        aRecommander: p.aRecommander,
        ...(p.sousGarantie ? { sousGarantie: true } : {}),
        ...(p.garantieAuto ? { garantieAuto: true, posePrecedente: p.posePrecedente ?? null } : {}),
        ...(robot ? { robot } : {}),
      };
    }),
    ...(miseEnRoute && sousGarantie(miseEnRoute, i.date) ? { garantieMiseEnRoute: miseEnRoute } : {}),
    ...(typeof i.clientPresent === "boolean" ? { clientPresent: i.clientPresent } : {}),
    ...(i.id ? { reference: i.id.replace(/-/g, "").slice(0, 8).toUpperCase() } : {}),
    ...(ferme?.adresse?.trim() ? { fermeAdresse: ferme.adresse.trim() } : {}),
    ...([ferme?.telephone, ferme?.telephone2].some((t) => t?.trim()) ? { fermeTelephones: [ferme?.telephone, ferme?.telephone2].flatMap((t) => (t?.trim() ? [t.trim()] : [])) } : {}),
    ...(i.heureDebut ? { heureDebut: i.heureDebut } : {}),
    ...(i.heureFin ? { heureFin: i.heureFin } : {}),
    ...(i.astreinte ? { astreinte: true } : {}),
    ...(ids.length === 0 ? { horsRobot: true } : {}),
  };
}

/** Mention de garantie d'une pièce, en clair : « PIÈCE < 1 AN - GARANTIE (déjà posée le …) », sinon « GARANTIE - À CONSERVER ». */
function mentionGarantiePiece(p: Pick<Piece, "sousGarantie" | "garantieAuto" | "posePrecedente">): string {
  if (p.garantieAuto) return ` [PIÈCE < 1 AN - GARANTIE${p.posePrecedente ? ` - déjà posée le ${formatDateCourte(p.posePrecedente)}` : ""}]`;
  return p.sousGarantie ? " [GARANTIE - À CONSERVER]" : "";
}

/** Liste des pièces à coller dans un mail ou un bon de commande : une pièce par ligne. */
export function textePieces(i: Pick<Intervention, "pieces">): string {
  return i.pieces
    .map((p) => `${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${p.aRecommander ? " [À RECOMMANDER]" : ""}${mentionGarantiePiece(p)}`)
    .join("\n");
}

export type FiltresSecretariat = {
  q: string;
  ferme: string; // identifiant de ferme, "" = toutes
  tech: string; // nom du technicien, "" = tous
  nonSaisis: boolean;
  aCommander: boolean;
  /** "Sous garantie uniquement". */
  garantie?: boolean;
};

export type LigneSecretariat = { i: Intervention; equipement: string; ferme: string; fermeId: string; /** Robot sous garantie à la date de l'intervention, ou pièce sous garantie. */ garantie?: boolean };

/** Secrétariat : les rapports encore à saisir dans Codial restent en haut, les rapports déjà saisis tout en bas (ordre conservé dans chaque groupe). */
export function trierSaisisEnBas<T extends { i: Pick<Intervention, "saisiCodial"> }>(lignes: T[]): T[] {
  return [...lignes.filter((l) => !l.i.saisiCodial), ...lignes.filter((l) => l.i.saisiCodial)];
}

export function filtrerLignes(lignes: LigneSecretariat[], f: FiltresSecretariat): LigneSecretariat[] {
  const q = sansAccents(f.q.trim());
  return lignes.filter(({ i, equipement, ferme, fermeId, garantie }) => {
    if (f.garantie && !garantie) return false;
    if (f.ferme && fermeId !== f.ferme) return false;
    if (f.tech && i.technicien !== f.tech) return false;
    if (f.nonSaisis && i.saisiCodial) return false;
    if (f.aCommander && !aRecommander(i)) return false;
    if (!q) return true;
    const texte = [ferme, equipement, i.technicien, formatDate(i.date), LIBELLE_TYPE[i.type], i.probleme, i.travaux, i.remarques,
      ...i.pieces.flatMap((p) => [p.reference, p.designation])].join(" ");
    return sansAccents(texte).includes(q);
  });
}

/** Champs du formulaire d'intervention remplis par la dictée vocale. */
export type ChampsDictes = {
  type: TypeIntervention;
  heures: string;
  minutes: string;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  /** Rien de ce qui est dicté ne dit s'il s'agit d'un dépannage ou d'un préventif : le type du formulaire est gardé. */
  sansType?: true;
  /** Créneau dit à l'oral (« de 9 h à 11 h 15 »), "HH:MM". */
  heureDebut?: string;
  heureFin?: string;
};

const texteDicte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Convertit la réponse de l'IA (type, duration_minutes, problem_description,
 * work_done, maintenance_remarks, parts) en champs du formulaire.
 * Renvoie null si la réponse n'est pas exploitable.
 */
export function champsDepuisDictee(brut: unknown): ChampsDictes | null {
  if (typeof brut !== "object" || brut === null) return null;
  const r = brut as Record<string, unknown>;
  if (r["type"] !== "depannage" && r["type"] !== "preventif" && r["type"] !== "inconnu") return null;
  const sansType = r["type"] === "inconnu";
  const type: TypeIntervention = r["type"] === "preventif" ? "preventif" : "depannage";
  const depannage = type === "depannage";

  // Créneau dit à l'oral : gardé seulement s'il est complet et possible.
  const debut = reconnaitreHeure(texteDicte(r["start_time"]));
  const fin = reconnaitreHeure(texteDicte(r["end_time"]));
  const creneau = debut && fin && debut !== fin ? { heureDebut: debut, heureFin: fin } : null;

  // Jamais de temps passé sur une maintenance préventive. Sans durée dite, celle du créneau ; sinon rien (jamais devinée).
  const dite = depannage && r["duration_minutes"] !== null && r["duration_minutes"] !== undefined ? Number(r["duration_minutes"]) : NaN;
  const duree = Number.isFinite(dite) && dite > 0 ? dite : depannage && creneau ? (dureeHoraire(creneau.heureDebut, creneau.heureFin) ?? NaN) : NaN;
  const dureeValide = Number.isFinite(duree) && duree > 0 && duree <= 24 * 60;
  const total = dureeValide ? Math.round(duree) : 0;

  const lignes: unknown[] = Array.isArray(r["parts"]) ? r["parts"] : [];
  const pieces: Piece[] = [];
  for (const ligne of lignes) {
    if (typeof ligne !== "object" || ligne === null) continue;
    const p = ligne as Record<string, unknown>;
    const reference = texteDicte(p["part_ref"]).replace(/\s+/g, "");
    const designation = texteDicte(p["part_name"]);
    if (!reference && !designation) continue;
    pieces.push({
      reference,
      designation,
      quantite: Math.max(1, Math.round(Number(p["quantity"]) || 1)),
      aRecommander: p["to_reorder"] === true,
    });
  }

  return {
    type,
    heures: dureeValide ? String(Math.floor(total / 60)) : "",
    minutes: dureeValide ? String(total % 60) : "",
    // Un seul compte-rendu : le problème dicté puis les travaux, dans le même champ.
    probleme: [depannage ? texteDicte(r["problem_description"]) : "", texteDicte(r["work_done"])].filter(Boolean).join("\n"),
    travaux: "",
    remarques: depannage ? "" : texteDicte(r["maintenance_remarks"]),
    pieces,
    ...(sansType ? { sansType: true as const } : {}),
    ...(creneau ?? {}),
  };
}

/** Ce que le formulaire a déjà, et que la dictée ne doit jamais effacer. */
export type AvantDictee = Pick<ChampsDictes, "type" | "heures" | "minutes" | "probleme" | "remarques" | "pieces"> & { heureDebut: string; heureFin: string };
export type RempliParDictee = "type" | "temps" | "horaires" | "compteRendu" | "remarques" | "pieces";

/** La dictée contient-elle au moins une information exploitable (un temps seul suffit) ? */
export function dicteeExploitable(c: ChampsDictes): boolean {
  return Boolean(c.probleme || c.travaux || c.remarques || c.pieces.length > 0 || c.heures || c.minutes || c.heureDebut);
}

/** Le texte dicté se place à la suite de ce qui est déjà saisi. */
const aLaSuite = (avant: string, ajout: string): string => (avant.trim() ? `${avant.trimEnd()}\n${ajout}` : ajout);

/** Une pièce dictée déjà présente dans le formulaire : même référence, ou même nom quand aucune référence n'a été dite. */
function dejaSaisie(presentes: readonly Piece[], p: Piece): boolean {
  const ref = normaliserReference(p.reference);
  if (ref) return presentes.some((x) => normaliserReference(x.reference) === ref);
  const nom = sansAccents(p.designation).trim();
  return presentes.some((x) => sansAccents(x.designation).trim() === nom);
}

/**
 * Report de la dictée dans le formulaire : seuls les champs réellement dictés changent. Sans durée dite, le temps
 * déjà saisi reste ; un temps seul ne touche pas au compte-rendu, et un travail seul ne touche pas au temps.
 * Le texte dicté s'ajoute à la suite du texte saisi et les nouvelles pièces s'ajoutent à la liste : rien n'est écrasé.
 * `pieces` : pièces dictées, déjà complétées d'après le catalogue.
 */
export function fusionDictee(avant: AvantDictee, c: ChampsDictes, pieces: Piece[] = c.pieces): { champs: Partial<AvantDictee>; remplis: RempliParDictee[] } {
  const champs: Partial<AvantDictee> = {};
  const remplis: RempliParDictee[] = [];
  if (!c.sansType) {
    champs.type = c.type;
    if (c.type !== avant.type) remplis.push("type");
  }
  // Jamais de temps passé sur un préventif, même quand le type vient du formulaire.
  if ((champs.type ?? avant.type) === "depannage" && (c.heures || c.minutes)) {
    champs.heures = c.heures;
    champs.minutes = c.minutes;
    remplis.push("temps");
  }
  if (c.heureDebut && c.heureFin && !avant.heureDebut.trim() && !avant.heureFin.trim()) {
    champs.heureDebut = c.heureDebut;
    champs.heureFin = c.heureFin;
    remplis.push("horaires");
  }
  if (c.probleme) {
    champs.probleme = aLaSuite(avant.probleme, c.probleme);
    remplis.push("compteRendu");
  }
  if (c.remarques) {
    champs.remarques = aLaSuite(avant.remarques, c.remarques);
    remplis.push("remarques");
  }
  const nouvelles = pieces.filter((p) => !dejaSaisie(avant.pieces, p));
  if (nouvelles.length > 0) {
    champs.pieces = [...avant.pieces, ...nouvelles];
    remplis.push("pieces");
  }
  return { champs, remplis };
}

/** Message affiché après la dictée : dit ce qui a été rempli, et rien d'autre. */
export function messageDictee(remplis: readonly RempliParDictee[]): string {
  const temps = remplis.includes("temps") || remplis.includes("horaires");
  const texte = remplis.includes("compteRendu") || remplis.includes("remarques") || remplis.includes("pieces");
  if (temps && !texte) return "Temps passé pré-rempli. Le compte-rendu n'a pas été modifié.";
  if (texte && !temps) return "Rapport pré-rempli (le temps passé n'a pas été dicté : il n'a pas été modifié). Relisez puis enregistrez.";
  return "Rapport pré-rempli. Relisez, corrigez si besoin, puis enregistrez.";
}

// ---------------------------------------------------------------------------
// Catalogue de pièces (codes-barres)
// ---------------------------------------------------------------------------

export type LigneCatalogue = Omit<PieceCatalogue, "id">;

export function filtrerCatalogue<T extends LigneCatalogue>(catalogue: T[], recherche: string): T[] {
  const q = sansAccents(recherche.trim());
  if (!q) return catalogue;
  return catalogue.filter((p) => sansAccents(`${p.codeBarres} ${p.reference} ${p.designation} ${p.anciennesRefs ?? ""}`).includes(q));
}

export function trouverParCodeBarres<T extends LigneCatalogue>(catalogue: T[], code: string): T | undefined {
  const c = code.trim();
  return c ? catalogue.find((p) => p.codeBarres === c) : undefined;
}

/** Suggestions pendant la saisie d'une référence ou d'une désignation : une ligne par référence. */
export function suggererPieces<T extends LigneCatalogue>(catalogue: T[], texte: string, max = 5): T[] {
  const q = sansAccents(texte.trim());
  if (!q) return [];
  const qRef = normaliserReference(texte);
  const vues = new Set<string>();
  const debut: T[] = [];
  const reste: T[] = [];
  for (const p of catalogue) {
    const ref = normaliserReference(p.reference);
    if (vues.has(ref)) continue;
    if (qRef && ref.startsWith(qRef)) debut.push(p);
    else if (sansAccents(`${p.reference} ${p.designation}`).includes(q) || (qRef && ref.includes(qRef))) reste.push(p);
    else continue;
    vues.add(ref);
  }
  return [...debut, ...reste].slice(0, max);
}

/**
 * Ajoute à l'intervention une pièce venue d'un scan. Si sa référence y est déjà, aucune ligne
 * n'est créée : la quantité de la ligne existante augmente de 1 (`quantite` renvoie le nouveau total).
 * `ligne` : numéro de la ligne à remplir quand le scan vient du bouton d'une ligne existante.
 */
export function ajouterPieceScannee(
  pieces: Piece[],
  piece: { reference: string; designation: string },
  aRecommanderParDefaut: boolean,
  ligne?: number,
  /** Plusieurs cibles cochées (robots, « Autre ») : une référence déjà présente va d'abord sur la cible qui ne l'a pas encore. */
  cibles?: Pick<ContextePieces, "robots" | "autre">,
): { pieces: Piece[]; quantite: number | null; /** Cible de la nouvelle ligne quand plusieurs sont cochées. */ cible?: string | null } {
  const ref = normaliserReference(piece.reference);
  const deja = ref ? pieces.findIndex((p) => normaliserReference(p.reference) === ref) : -1;
  const toutes: (string | null)[] = cibles ? [...cibles.robots.map((r) => r.id), ...(cibles.autre ? [null] : [])] : [];
  if (cibles && toutes.length > 1 && ligne === undefined) {
    const prises = new Set(pieces.filter((p) => normaliserReference(p.reference) === ref).map((p) => ciblePiece(p, cibles)));
    const libre = toutes.find((c) => !prises.has(c));
    if (deja < 0 || libre !== undefined) {
      const cible = libre ?? toutes[0] ?? null;
      return { pieces: [...pieces, { reference: piece.reference, designation: piece.designation, quantite: 1, aRecommander: aRecommanderParDefaut, equipementId: cible }], quantite: null, cible };
    }
  }
  if (deja >= 0) {
    const quantite = Math.max(1, pieces[deja]?.quantite || 1) + 1;
    return { pieces: pieces.map((p, n) => (n === deja ? { ...p, quantite } : p)), quantite };
  }
  if (ligne !== undefined && pieces[ligne]) {
    return {
      pieces: pieces.map((p, n) => (n === ligne ? { ...p, reference: piece.reference, designation: piece.designation || p.designation } : p)),
      quantite: null,
    };
  }
  return {
    pieces: [...pieces, { reference: piece.reference, designation: piece.designation, quantite: 1, aRecommander: aRecommanderParDefaut }],
    quantite: null,
  };
}

/** Complète depuis le catalogue la désignation des pièces qui n'en ont pas (dictée vocale). */
export function completerDesignations(pieces: Piece[], catalogue: LigneCatalogue[]): Piece[] {
  if (catalogue.length === 0) return pieces;
  const parRef = new Map<string, string>();
  for (const c of catalogue) {
    const ref = normaliserReference(c.reference);
    if (ref && c.designation && !parRef.has(ref)) parRef.set(ref, c.designation);
  }
  return pieces.map((p) => (p.designation.trim() ? p : { ...p, designation: parRef.get(normaliserReference(p.reference)) ?? "" }));
}

/** Lit un fichier CSV en UTF-8, ou en Windows-1252 (export Excel) si ce n'est pas de l'UTF-8 valide. */
export function decoderCsv(octets: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}

function lignesCsv(texte: string, separateur: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let guillemets = false;
  for (let n = 0; n < texte.length; n++) {
    const c = texte[n];
    if (guillemets) {
      if (c === '"' && texte[n + 1] === '"') {
        champ += '"';
        n++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"' && champ === "") guillemets = true;
    else if (c === separateur) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[n + 1] === "\n") n++;
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ !== "" || ligne.length > 0) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes.filter((l) => l.some((c) => c.trim() !== ""));
}

const COLONNES_CSV = {
  codeBarres: ["barcode", "codebarres", "codebarre", "ean", "code"],
  reference: ["partref", "reference", "ref", "referencepiece"],
  designation: ["partname", "designation", "nom", "libelle", "description"],
  anciennesRefs: ["oldrefs", "oldref", "anciennesreferences", "anciennereference", "anciennesrefs", "ancienneref"],
} as const;

export type ImportCsv = { lignes: LigneCatalogue[]; ignorees: number; erreur: string };

/**
 * Lit un catalogue au format CSV : séparateur `;` ou `,` détecté tout seul, colonnes
 * barcode / part_ref / part_name ou code_barres / reference / designation.
 * Un même code-barres présent plusieurs fois ne garde que sa dernière ligne.
 * Colonne facultative old_refs (ou anciennes_references) : anciennes références de la pièce.
 */
export function analyserCsvCatalogue(texte: string): ImportCsv {
  const propre = texte.replace(/^\uFEFF/, "");
  const premiere = propre.split(/\r?\n/, 1)[0] ?? "";
  const separateur = (premiere.match(/;/g)?.length ?? 0) >= (premiere.match(/,/g)?.length ?? 0) ? ";" : ",";
  const [entete, ...corps] = lignesCsv(propre, separateur);
  if (!entete) return { lignes: [], ignorees: 0, erreur: "Le fichier est vide." };
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const colonne = (noms: readonly string[]) => cles.findIndex((c) => noms.includes(c));
  const iCode = colonne(COLONNES_CSV.codeBarres);
  const iRef = colonne(COLONNES_CSV.reference);
  const iNom = colonne(COLONNES_CSV.designation);
  const iAnciennes = colonne(COLONNES_CSV.anciennesRefs);
  if (iCode < 0 || iRef < 0) {
    return { lignes: [], ignorees: 0, erreur: "Colonnes introuvables : il faut au moins « barcode » (ou « code_barres ») et « part_ref » (ou « reference »)." };
  }
  const parCode = new Map<string, LigneCatalogue>();
  let ignorees = 0;
  for (const l of corps) {
    const codeBarres = (l[iCode] ?? "").trim().slice(0, 200);
    const reference = (l[iRef] ?? "").trim().slice(0, 200);
    if (!codeBarres || !reference) {
      ignorees++;
      continue;
    }
    // Colonne présente : une case vide efface les anciennes références. Colonne absente : elles ne sont pas touchées.
    const anciennesRefs = iAnciennes >= 0 ? formaterAnciennesRefs(l[iAnciennes] ?? "").slice(0, 1000) : undefined;
    parCode.set(codeBarres, {
      codeBarres,
      reference,
      designation: (iNom >= 0 ? (l[iNom] ?? "") : "").trim().slice(0, 300),
      ...(anciennesRefs !== undefined ? { anciennesRefs } : {}),
    });
  }
  return { lignes: [...parCode.values()], ignorees, erreur: "" };
}

/** Catalogue au format CSV (séparateur `;`, relisible par l'import). */
export function exporterCsvCatalogue(catalogue: LigneCatalogue[]): string {
  const champ = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [["barcode", "part_ref", "part_name", "old_refs"], ...catalogue.map((p) => [p.codeBarres, p.reference, p.designation, p.anciennesRefs ?? ""])]
    .map((l) => l.map(champ).join(";"))
    .join("\r\n");
}

// ---------------------------------------------------------------------------
// Mail au secrétariat
// ---------------------------------------------------------------------------

const lignePiece = (p: Piece & { robot?: string }) => `- ${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${p.robot ? ` (${p.robot})` : ""}${p.garantieAuto ? mentionGarantiePiece(p) : p.sousGarantie ? " [GARANTIE - à conserver]" : ""}`;

/** Lien mailto: pré-rempli avec le récapitulatif de l'intervention (jamais les notes entre techs). */
export function lienMailSecretariat(email: string, d: DonneesRapport): string {
  const depannage = d.type === "depannage";
  const aCommander = d.pieces.filter((p) => p.aRecommander);
  const objet = `Rapport Lait's Track - ${d.ferme || "Ferme"} - ${d.equipement || "Équipement"} - ${formatDate(d.date)}`;
  const corps = [
    `Rapport d'intervention - ${depannage ? "DÉPANNAGE" : "MAINTENANCE PRÉVENTIVE"}`,
    `Date : ${formatDate(d.date)}`,
    `Technicien : ${d.technicien}`,
    `Ferme : ${d.ferme}${d.ville ? ` (${d.ville})` : ""}`,
    `Équipement : ${d.equipement}${d.numeroSerie ? ` (n° de série ${d.numeroSerie})` : ""}`,
    ...(depannage ? [`Temps passé : ${formatTemps(d)}`] : []),
    "",
    "Compte-rendu / Travaux effectués :",
    d.probleme || "-",
    ...(d.travaux ? ["", "Travaux effectués :", d.travaux] : []),
    ...(depannage ? [] : ["", "Remarques spéciales maintenance :", d.remarques || "Aucune"]),
    ...(mentionPresenceClient(d.clientPresent) ? ["", mentionPresenceClient(d.clientPresent)] : []),
    "",
    "Pièces changées :",
    ...(d.pieces.length > 0 ? d.pieces.map(lignePiece) : ["Aucune"]),
    "",
    "PIÈCES À RECOMMANDER :",
    ...(aCommander.length > 0 ? aCommander.map(lignePiece) : ["Aucune"]),
  ].join("\n");
  const destinataire = /^[^\s@?&]+@[^\s@?&]+$/.test(email.trim()) ? email.trim() : "";
  return `mailto:${destinataire}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
}

// ---------------------------------------------------------------------------
// Anciennes références ↔ nouvelle référence
// ---------------------------------------------------------------------------

/** "90128130, 1790128130" -> ["90128130", "1790128130"] (références normalisées, sans doublon). */
export function listeAnciennesRefs(texte: string | undefined): string[] {
  return [...new Set((texte ?? "").split(/[,;\n]/).map(normaliserReference).filter(Boolean))];
}

/** Saisie remise au propre avant enregistrement : "a ;b,, c" -> "a, b, c". */
export function formaterAnciennesRefs(texte: string): string {
  return texte
    .split(/[,;\n]/)
    .map((r) => r.trim())
    .filter(Boolean)
    .join(", ");
}

/** Pièce du catalogue qui remplace cette référence (présente dans ses anciennes références), s'il y en a une. */
export function remplacementDe<T extends LigneCatalogue>(catalogue: T[], reference: string): T | undefined {
  const ref = normaliserReference(reference);
  if (!ref) return undefined;
  return catalogue.find((p) => normaliserReference(p.reference) !== ref && listeAnciennesRefs(p.anciennesRefs).includes(ref));
}

/** Table "ancienne référence -> nouvelle référence" du catalogue, pour le détecteur de pannes récurrentes. */
export function tableRemplacements(catalogue: LigneCatalogue[]): Map<string, string> {
  const table = new Map<string, string>();
  for (const p of catalogue) {
    const nouvelle = normaliserReference(p.reference);
    if (!nouvelle) continue;
    for (const ancienne of listeAnciennesRefs(p.anciennesRefs)) if (ancienne !== nouvelle && !table.has(ancienne)) table.set(ancienne, nouvelle);
  }
  return table;
}

// ---------------------------------------------------------------------------
// Échéancier des préventifs (une visite tous les 4 mois)
// ---------------------------------------------------------------------------

export const INTERVALLE_PREVENTIF_MOIS = 4;

/** "2026-10-31" + 4 mois -> "2027-02-28" : même jour du mois, ramené à la fin du mois s'il n'existe pas. */
export function ajouterMois(iso: string, mois: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  if (!a || !m || !j) return iso;
  const total = a * 12 + (m - 1) + mois;
  const annee = Math.floor(total / 12);
  const indice = total % 12;
  const dernierJour = new Date(Date.UTC(annee, indice + 1, 0)).getUTCDate();
  return `${annee}-${String(indice + 1).padStart(2, "0")}-${String(Math.min(j, dernierJour)).padStart(2, "0")}`;
}

export type StatutEcheance = "retard" | "ce-mois" | "mois-prochain" | "a-venir";

export const LIBELLE_STATUT: Record<StatutEcheance, string> = {
  retard: "En retard",
  "ce-mois": "Ce mois-ci",
  "mois-prochain": "Mois prochain",
  "a-venir": "À venir",
};

/** Date dépassée : en retard. Sinon selon le mois de l'échéance : ce mois-ci, le mois prochain, ou plus tard. */
export function statutEcheance(dateEstimee: string, jour: string): StatutEcheance {
  if (dateEstimee < jour) return "retard";
  const mois = jour.slice(0, 7);
  if (dateEstimee.slice(0, 7) === mois) return "ce-mois";
  if (dateEstimee.slice(0, 7) === ajouterMois(`${mois}-01`, 1).slice(0, 7)) return "mois-prochain";
  return "a-venir";
}

export type Echeance = {
  /** Numéro de la dernière visite ; null pour un ancien préventif sans numéro. */
  derniereVisite: number | null;
  derniereDate: string;
  prochaineVisite: number;
  dateEstimee: string;
  statut: StatutEcheance;
};

/** Prochaine échéance préventive d'un équipement (ses interventions uniquement), ou null sans aucun préventif. */
export function echeancePreventif(interventions: Visite[], jour: string): Echeance | null {
  const dernier = dernierPreventif(interventions);
  if (!dernier) return null;
  const dateEstimee = ajouterMois(dernier.date, INTERVALLE_PREVENTIF_MOIS);
  return {
    derniereVisite: dernier.numeroVisite,
    derniereDate: dernier.date,
    prochaineVisite: prochaineVisite(interventions),
    dateEstimee,
    statut: statutEcheance(dateEstimee, jour),
  };
}

/** Dates d'entretien portées par la fiche de l'équipement (tableau des entretiens). */
export type DatesEntretien = Partial<Pick<Equipement, "dernierEntretien" | "prochainEntretien" | "prochainKit">>;

export type EcheanceEntretien = {
  /** "intervention" : calculée sur le dernier préventif saisi ; "fiche" : dates de la fiche équipement. */
  source: "intervention" | "fiche";
  derniereVisite: number | null;
  /** null : aucun entretien connu, c'est le premier. */
  derniereDate: string | null;
  /** null : numéro de visite inconnu (donnée importée), le kit est à définir. */
  prochaineVisite: number | null;
  dateEstimee: string;
  statut: StatutEcheance;
};

/**
 * Prochain entretien d'un robot. Le dernier préventif saisi fait foi s'il est postérieur au dernier entretien de la fiche
 * (ou si la fiche n'en porte pas) : + 4 mois et visite suivante. Sinon la fiche fait foi : prochain entretien prévu,
 * à défaut dernier entretien + 4 mois, sans numéro de visite connu.
 */
export function echeanceEntretien(equipement: DatesEntretien, interventions: Visite[], jour: string): EcheanceEntretien | null {
  const dernier = equipement.dernierEntretien || null;
  const prochain = equipement.prochainEntretien || null;
  const saisie = echeancePreventif(interventions, jour);
  if (saisie && (!dernier || saisie.derniereDate > dernier)) return { source: "intervention", ...saisie };
  const dateEstimee = prochain ?? (dernier ? ajouterMois(dernier, INTERVALLE_PREVENTIF_MOIS) : null);
  if (!dateEstimee) return null;
  return { source: "fiche", derniereVisite: null, derniereDate: dernier, prochaineVisite: kitValide(equipement.prochainKit), dateEstimee, statut: statutEcheance(dateEstimee, jour) };
}

/** Libellé du kit quand le numéro de visite n'est pas connu. */
export const KIT_A_DEFINIR = "Kit à définir (voir dernier carnet)";

/** Stations de traite ayant un préventif saisi ou une date d'entretien sur leur fiche, de l'échéance la plus proche à la plus lointaine. */
export function echeancierPreventifs<E extends Pick<Equipement, "id" | "nom" | "categorie"> & DatesEntretien>(
  equipements: E[],
  interventions: (Visite & Pick<Intervention, "equipementId" | "equipementIds">)[],
  jour: string,
): { equipement: E; echeance: EcheanceEntretien }[] {
  const parEquipement = new Map<string, Visite[]>();
  for (const i of interventions) {
    // Les interventions hors robot ne comptent pour l'échéance d'aucune station.
    for (const id of robotsDe(i)) {
      const liste = parEquipement.get(id) ?? [];
      liste.push(i);
      parEquipement.set(id, liste);
    }
  }
  const lignes: { equipement: E; echeance: EcheanceEntretien }[] = [];
  for (const equipement of equipements) {
    if (equipement.categorie !== "Station de traite") continue;
    const echeance = echeanceEntretien(equipement, parEquipement.get(equipement.id) ?? [], jour);
    if (echeance) lignes.push({ equipement, echeance });
  }
  return lignes.sort((a, b) => a.echeance.dateEstimee.localeCompare(b.echeance.dateEstimee) || a.equipement.nom.localeCompare(b.equipement.nom, "fr", { numeric: true }));
}

// ---------------------------------------------------------------------------
// Kits de visite préventive VMS V300 : l'essentiel à changer, pas la liste complète des joints
// ---------------------------------------------------------------------------

export type KitVisite = {
  reference: string;
  elements: readonly string[];
  /** À prévoir en plus du kit, ou null. */
  horsKit: string | null;
  controle: string;
  /** Contrôle à ne pas oublier (compteurs annuels, test machine complet). */
  controleImportant: boolean;
};

const TEST_COURT = "Test VMS court";
const TEST_COMPLET = "TEST MACHINE COMPLET";
const CONTROLE_MM27 = "Contrôle annuel compteurs MM27 (sondes 94452701) + Test VMS court";

export const KITS_V300: Readonly<Record<number, KitVisite>> = {
  1: {
    reference: "2150025306",
    elements: [
      "Vidange centrale hydraulique + filtre à huile (91693002) & raccord tube plastique (2150020570) selon modèle",
      "Kits pulsateurs EP100 (99925380 x2)",
      "Filtre désinfection (86317230)",
      "Filtre air 40 µm (92675305)",
      "Tuyau péristaltique SSO (2150025327)",
    ],
    horsKit: "Huile bio hydraulique VMS 95662030 — 12 L centrale intégrée / ~20 L ancienne",
    controle: TEST_COURT,
    controleImportant: false,
  },
  2: {
    reference: "2150025307",
    elements: [
      "Révision pompe à lait FMP55 (joints, bague graphite, rondelles)",
      "Membranes valves coupure (x4), bas réception, vannes tank & séparation",
      "Tête & soufflet gobelet préparateur (88205601 / 87665401)",
      "Filtres vérins magasin (x5 86914501)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  3: {
    reference: "2150025308",
    elements: [
      "Tuyaux à lait triple silicone magasin (88471380)",
      "Coupelles laveuses/chandelles (x4 90609202) & bande protection magasin (88996901)",
      "Kits pulsateurs EP100 + rondelles/joints (87883730 x2)",
      "Membrane vanne détergent DDD (2150027736) + calibrage détergents",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  4: {
    reference: "2150025309",
    elements: [
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA souple (90809607)",
      "Révision électrovannes magasin & module traite (joints, rondelles, filtres)",
      "Joints compteurs MM27 (x4 91470502) & tuyaux compteurs (2150002409)",
      "Membranes valves coupure (x5)",
      "Filtres hydraulique (91693002), air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: null,
    controle: TEST_COURT,
    controleImportant: false,
  },
  5: {
    reference: "2150025310",
    elements: [
      "Révision pompe à lait FMP55 + RESSORT (selon l'orientation du robot)",
      "Grosse révision vannes de lavage (x9 membranes 85411403 + x16 joints Ø25 91346301)",
      "Révision réception complète (membranes + grand joint 87213101) & vannes tank/séparation",
      "Kits pulsateurs EP100 (x2)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  6: {
    reference: "2150025311",
    elements: [
      "Joints & garnitures chandelles (90609202, 91775101, 91775201)",
      "Tête & soufflet gobelet préparateur",
      "Membranes valves coupure (x4) & joints entrées d'air (x4)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Tuyau collecteur (90840105) + joints capteur T°/flotteur",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  7: {
    reference: "2150025312",
    elements: [
      "Révision piège sanitaire (bille 92724880, manchons/joints) & réservoir eaux usées/1ers jets",
      "Bagues bras robotisé (64122101 x2, 89127101 x2)",
      "Tuyaux d'air & pulsation silicone (86265380)",
      "Kits pulsateurs EP100 (x2)",
      "Joints clapets anti-retour & tuyau pré-coudé (87350201)",
      "Filtres hydraulique, air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: "Raccord à griffes hydraulique 2150020570 + 12 L huile bio 95662030 si centrale intégrée",
    controle: TEST_COURT,
    controleImportant: false,
  },
  8: {
    reference: "2150025313",
    elements: [
      "Kits amplificateur/soupapes couvercle vérins magasin (x5 89576601)",
      "Révision pompe à lait FMP55",
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA",
      "Membranes vannes vidange (86060501), valves coupure (x5), bas réception, vannes tank & séparation",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  9: {
    reference: "2150025314",
    elements: [
      "Tuyaux à lait triple silicone magasin (88471380)",
      "Coupelles laveuses/chandelles (x4 90609202) & bande protection magasin (88996901)",
      "Kits pulsateurs EP100 + rondelles/joints (87883730 x2)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  10: {
    reference: "2150025315",
    elements: [
      "Boîtier E/S vide VRS (joint régulateur 96432101 + filtre bleu 90665501)",
      "Révision électrovannes magasin & module traite",
      "Joints compteurs MM27 (x4 91470502) & tuyaux compteurs (2150002409)",
      "Tête & soufflet gobelet préparateur",
      "Membranes valves coupure (x4)",
      "Filtres hydraulique, air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: null,
    controle: TEST_COURT,
    controleImportant: false,
  },
  11: {
    reference: "2150025316",
    elements: [
      "Remplacement tuyaux eau/lavage & nettoyage trayons Ø22 (2150002410) et Ø16 (90842318)",
      "Révision pompe à lait FMP55 complète + RESSORT + bille clapet anti-retour (89895101)",
      "Révision réception complète & vannes tank/séparation",
      "Kits pulsateurs EP100 (x2)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  12: {
    reference: "2150025317",
    elements: [
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA souple (90809607)",
      "Coupelles laveuses/chandelles (x4)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Tuyau collecteur (90840105)",
      "Membranes valves coupure (x5) & joints entrées d'air (x4)",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
};

/** Kit de la visite pour ce modèle : seuls les VMS V300 ont un kit détaillé. */
export function kitDeVisite(modele: Modele | null, visite: number): KitVisite | null {
  return modele === "VMS V300" ? (KITS_V300[visite] ?? null) : null;
}

/** Texte du badge : "Kit 4 — 2150025309" pour un V300, "Visite 4" sinon. */
export function libelleKit(modele: Modele | null, visite: number): string {
  const kit = kitDeVisite(modele, visite);
  return kit ? `Kit ${visite} — ${kit.reference}` : `Visite ${visite}`;
}

const RESSORT_FMP55: Record<Orientation, string> = { "Gauche (L)": "99543701", "Droite (R)": "99543702" };

/**
 * Rappels propres à ce robot pour une visite V300 : ressort de pompe selon l'orientation (visites 5 et 11),
 * et pièces liées aux options cochées sur le robot ou sur la ferme.
 */
export function pointsSpecifiques(visite: number, eq: Pick<Equipement, "orientation" | "options">, ferme?: Pick<Ferme, "options">): string[] {
  const a = (option: OptionEquipement) => eq.options.includes(option) || (ferme?.options.includes(option) ?? false);
  const points: string[] = [];
  if (visite === 5 || visite === 11) {
    points.push(
      eq.orientation
        ? `Ressort pompe à lait FMP55 — ${eq.orientation} : ${RESSORT_FMP55[eq.orientation]}`
        : `Ressort pompe à lait FMP55 — Gauche (L) : ${RESSORT_FMP55["Gauche (L)"]} ou Droite (R) : ${RESSORT_FMP55["Droite (R)"]} (orientation du robot non renseignée)`,
    );
  }
  if (a("OCC")) points.push(`OCC : kit tuyaux (2150030426) + tuyau SSO (2150018856)${[2, 5, 8, 11].includes(visite) ? " + seringue (2150030427)" : ""}`);
  if (a("HN")) points.push("HN : flow module HN100 (2150021481), diluant (2150010268) et tuyau SSO (2150018856)");
  if (a("MCA")) points.push("MCA : kit joints pompe (64300901)");
  return points;
}

// ---------------------------------------------------------------------------
// Duplication d'une intervention vers un autre robot
// ---------------------------------------------------------------------------

export type CopieIntervention = {
  type: TypeIntervention;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  /** Numéro de visite repris pour un préventif, null pour un dépannage. */
  visite: number | null;
};

/** Ce qui est repris sur l'autre robot : type, visite, textes et pièces. Ni la date, ni le temps passé, ni les photos. */
export function copieIntervention(i: Pick<Intervention, "type" | "probleme" | "travaux" | "remarques" | "pieces" | "numeroVisite">): CopieIntervention {
  const depannage = i.type === "depannage";
  return {
    type: i.type,
    probleme: texteCompteRendu(i),
    travaux: "",
    remarques: depannage ? "" : i.remarques,
    pieces: i.pieces.map((p) => ({ reference: p.reference, designation: p.designation, quantite: p.quantite, aRecommander: p.aRecommander })),
    visite: depannage ? null : i.numeroVisite,
  };
}

// ---------------------------------------------------------------------------
// Aller à la ferme
// ---------------------------------------------------------------------------

type LieuFerme = Pick<Ferme, "nom" | "commune" | "adresse">;

/** Ce que le GPS doit chercher : l'adresse complète, sinon le nom et la commune de la ferme. */
export function destinationFerme(f: LieuFerme): string {
  return f.adresse.trim() || [f.nom, f.commune].map((x) => x.trim()).filter(Boolean).join(" ");
}
// Les trois liens lancent directement l'itinéraire vers la ferme.
export const lienGoogleMaps = (f: LieuFerme): string => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationFerme(f))}`;
export const lienWaze = (f: LieuFerme): string => `https://waze.com/ul?q=${encodeURIComponent(destinationFerme(f))}&navigate=yes`;
export const lienPlans = (f: LieuFerme): string => `https://maps.apple.com/?daddr=${encodeURIComponent(destinationFerme(f))}`;

// ---------------------------------------------------------------------------
// Astreinte : heures normales du lundi au vendredi de 08:00 à 17:00 ; tout le reste est de l'astreinte
// ---------------------------------------------------------------------------

export const DEBUT_JOURNEE = 8 * 60;
export const FIN_JOURNEE = 17 * 60;
const JOUR_MIN = 24 * 60;

export type PeriodeAstreinte = "semaine_hors_horaires" | "weekend";
export const PERIODES_ASTREINTE = ["semaine_hors_horaires", "weekend"] as const satisfies readonly PeriodeAstreinte[];
export const LIBELLE_PERIODE: Record<PeriodeAstreinte, string> = { semaine_hors_horaires: "Semaine", weekend: "Week-end" };
export const periodeDepuisBase = (valeur: unknown): PeriodeAstreinte => (valeur === "weekend" ? "weekend" : "semaine_hors_horaires");

/** "18:30" -> 1110 ; null si ce n'est pas une heure HH:MM. */
export function minutesDeHeure(heure: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((heure ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const heureDeMinutes = (minutes: number): string => {
  const m = ((minutes % JOUR_MIN) + JOUR_MIN) % JOUR_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** "2026-12-17" + 3 jours -> "2026-12-20". */
export function ajouterJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}
/** 0 = dimanche ... 6 = samedi. */
export function jourSemaine(iso: string): number {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? 1 : d.getUTCDay();
}
export const estWeekend = (iso: string): boolean => [0, 6].includes(jourSemaine(iso));
const NOMS_JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"] as const;
export const nomJour = (iso: string): string => NOMS_JOURS[jourSemaine(iso)] ?? "";
/** Jours fériés légaux nationaux : huit dates fixes et trois dates liées à Pâques. */
export function estFerie(iso: string): boolean {
  if (["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"].includes(iso.slice(5))) return true;
  const y = Number(iso.slice(0, 4));
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = (h + l - 7 * m + 114) % 31 + 1;
  const paques = `${y}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
  return [1, 39, 50].some((n) => ajouterJours(paques, n) === iso);
}
const periodeDuJour = (iso: string): PeriodeAstreinte => (estWeekend(iso) || estFerie(iso) ? "weekend" : "semaine_hors_horaires");

/** Semaine du lundi au dimanche qui contient ce jour. */
export function semaineDe(jour: string): { debut: string; fin: string } {
  const debut = ajouterJours(jour, -((jourSemaine(jour) + 6) % 7));
  return { debut, fin: ajouterJours(debut, 6) };
}

/** Durée entre deux heures, passage après minuit compris : 23:00 -> 01:00 = 120. null sans les deux heures. */
export function dureeHoraire(debut: string | null | undefined, fin: string | null | undefined): number | null {
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d === null || f === null) return null;
  return (((f - d) % JOUR_MIN) + JOUR_MIN) % JOUR_MIN;
}

/** "6h45", "0h30". */
export function formatDuree(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

/**
 * L'intervention tombe-t-elle en astreinte ? Samedi ou dimanche, ou un jour de semaine avec un début
 * avant 08:00 ou après 17:00, une fin après 17:00 ou avant 08:00, ou une fin après minuit.
 */
export function astreinteDetectee(date: string, debut: string | null | undefined, fin: string | null | undefined): boolean {
  if (date && (estWeekend(date) || estFerie(date)) && (minutesDeHeure(debut) !== null || minutesDeHeure(fin) !== null)) return true;
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d !== null && (d < DEBUT_JOURNEE || d >= FIN_JOURNEE)) return true;
  if (f !== null && (f > FIN_JOURNEE || f < DEBUT_JOURNEE)) return true;
  return d !== null && f !== null && f < d;
}

/**
 * Heure tapée au clavier, ramenée à HH:MM : « 830 » ou « 0830 » → 08:30, « 1830 » → 18:30, « 8h30 », « 8.30 »,
 * « 8:30 » → 08:30, « 18 » ou « 18h » → 18:00, « 9 » → 09:00. null : vide ou heure impossible (25h, 8h75).
 */
export function reconnaitreHeure(saisie: string | null | undefined): string | null {
  const t = (saisie ?? "").toLowerCase().replace(/\s+/g, "");
  const separe = /^(\d{1,2})[h:.,](\d{0,2})$/.exec(t);
  // Sans séparateur : 1 ou 2 chiffres sont des heures, 3 ou 4 chiffres finissent par les minutes.
  const m = separe ? [separe[1], separe[2]] : /^\d{1,2}$/.test(t) ? [t, ""] : /^\d{3,4}$/.test(t) ? [t.slice(0, -2), t.slice(-2)] : null;
  if (!m) return null;
  const heures = Number(m[0]);
  const minutes = Number(m[1] || 0);
  if (heures > 23 || minutes > 59) return null;
  return `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Aide à la frappe : une saisie déjà complète (« 1830 », « 8h30 », « 18:30 ») est mise au format sans attendre. */
export function heureComplete(saisie: string): string | null {
  return /^\s*(\d{4}|\d{1,2}[hH:.,]\d{2})\s*$/.test(saisie) ? reconnaitreHeure(saisie) : null;
}

/** Jour et heure à Paris, quel que soit le fuseau de l'appareil ou du serveur. */
export function momentParis(maintenant: Date = new Date()): { date: string; heure: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(maintenant);
  const lu = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return { date: `${lu("year")}-${lu("month")}-${lu("day")}`, heure: `${lu("hour")}:${lu("minute")}` };
}

/**
 * Case « Astreinte » cochée d'office à l'ouverture d'une nouvelle intervention : samedi et dimanche toute la journée,
 * du lundi au vendredi avant 08:00 ou à partir de 17:00 (heure de Paris). Le technicien peut toujours la décocher.
 */
export function astreinteAOuverture(maintenant: Date = new Date()): boolean {
  const { date, heure } = momentParis(maintenant);
  return astreinteDetectee(date, heure, null);
}

/** Une ligne à porter sur la feuille d'astreinte. Sans horaires, `debut` et `fin` sont vides. */
export type SegmentAstreinte = { date: string; debut: string; fin: string; minutes: number; periode: PeriodeAstreinte };

/**
 * Portions d'astreinte d'une intervention. Un jour de semaine, seule la partie hors 08:00–17:00 compte
 * (mardi 16:00 -> 18:30 = 17:00 -> 18:30 ; 06:00 -> 18:30 = deux lignes, matin et soir) ; le week-end, tout compte.
 * Sans horaires, la durée saisie est reportée telle quelle. Une intervention entièrement en heures normales
 * mais passée en astreinte à la main est comptée en entier.
 */
export function segmentsAstreinte(date: string, debut: string | null | undefined, fin: string | null | undefined, dureeMinutes: number | null): SegmentAstreinte[] {
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d === null || f === null) return [{ date, debut: "", fin: "", minutes: Math.max(0, Math.round(dureeMinutes ?? 0)), periode: periodeDuJour(date) }];
  const e = f < d ? f + JOUR_MIN : f;
  let restes: [number, number][] = [[d, e]];
  for (const k of [0, 1]) {
    if (estWeekend(ajouterJours(date, k)) || estFerie(ajouterJours(date, k))) continue;
    const [a, b] = [k * JOUR_MIN + DEBUT_JOURNEE, k * JOUR_MIN + FIN_JOURNEE];
    restes = restes.flatMap(([x, y]): [number, number][] => (y <= a || x >= b ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]]));
  }
  restes = restes.filter(([x, y]) => y > x);
  if (restes.length === 0) restes = [[d, e]];
  // Quand la nuit traverse la frontière semaine/week-end, répartir les minutes entre les deux types.
  const jourSuivant = ajouterJours(date, 1);
  const portions: [number, number][] = restes.flatMap(([x, y]): [number, number][] =>
    x < JOUR_MIN && y > JOUR_MIN && periodeDuJour(date) !== periodeDuJour(jourSuivant)
      ? [[x, JOUR_MIN], [JOUR_MIN, y]] : [[x, y]],
  );
  return portions.map(([x, y]) => {
    const jour = ajouterJours(date, Math.floor(x / JOUR_MIN));
    return { date: jour, debut: heureDeMinutes(x), fin: heureDeMinutes(y), minutes: y - x, periode: periodeDuJour(jour) };
  });
}

/** Petit texte du formulaire : ce qui sera porté sur la feuille d'astreinte. */
export function explicationAstreinte(segments: SegmentAstreinte[], debut: string | null | undefined, fin: string | null | undefined): string {
  const total = segments.reduce((n, s) => n + s.minutes, 0);
  if (segments.every((s) => !s.debut)) return total > 0 ? `Sans horaires : la durée saisie (${formatDuree(total)}) sera portée sur la feuille d'astreinte.` : "Sans horaires ni durée : la ligne d'astreinte sera à compléter sur la feuille.";
  const detail = segments.map((s) => `${s.debut} → ${s.fin}`).join(" et ");
  const partiel = total < (dureeHoraire(debut, fin) ?? 0);
  return `${partiel ? "Seule la partie hors 8h–17h est comptée" : "Astreinte comptée"} : ${detail} (${formatDuree(total)}).`;
}

/** Une ligne de la feuille d'astreinte d'un technicien. */
export type LigneAstreinte = {
  id: string;
  techId: string;
  technicien: string;
  interventionId: string | null;
  ferme: string;
  date: string;
  /** "" quand les horaires ne sont pas connus. */
  debut: string;
  fin: string;
  minutes: number;
  periode: PeriodeAstreinte;
  motif: string;
  envoyee: boolean;
};

/** Lignes d'un technicien sur une période (bornes comprises), dans l'ordre chronologique. */
export function lignesAstreinte(lignes: LigneAstreinte[], techId: string, debut: string, fin: string): LigneAstreinte[] {
  return lignes
    .filter((l) => l.techId === techId && l.date >= debut && l.date <= fin)
    .sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut) || a.id.localeCompare(b.id));
}

export function totauxAstreinte(lignes: Pick<LigneAstreinte, "minutes" | "periode">[]): { semaine: number; weekend: number; total: number } {
  const semaine = lignes.filter((l) => l.periode === "semaine_hors_horaires").reduce((n, l) => n + l.minutes, 0);
  const weekend = lignes.filter((l) => l.periode === "weekend").reduce((n, l) => n + l.minutes, 0);
  return { semaine, weekend, total: semaine + weekend };
}

/** Contenu de la feuille d'astreinte (PDF et mail). */
export type DonneesAstreinte = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  technicien: string;
  debut: string;
  fin: string;
  lignes: LigneAstreinte[];
};

/** Lien mailto: vers le secrétariat avec le récapitulatif de la feuille d'astreinte. */
export function lienMailAstreinte(email: string, d: Pick<DonneesAstreinte, "technicien" | "debut" | "fin" | "lignes">): string {
  const t = totauxAstreinte(d.lignes);
  const objet = `Feuille d'astreinte Lait's Track - ${d.technicien} - ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`;
  const corps = [
    `Feuille d'astreinte - ${d.technicien}`,
    `Période : du ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`,
    "Plage normale : lundi au vendredi, 8h-17h",
    "",
    ...(d.lignes.length > 0
      ? d.lignes.map((l) => `- ${nomJour(l.date)} ${formatDateCourte(l.date)} | ${l.debut && l.fin ? `${l.debut}-${l.fin}` : "horaires non renseignés"} | ${formatDuree(l.minutes)} | ${LIBELLE_PERIODE[l.periode]} | ${l.ferme || "-"}${l.motif ? ` | ${l.motif}` : ""}`)
      : ["Aucune ligne d'astreinte sur cette période."]),
    "",
    `Total Semaine (hors 8h-17h) : ${formatDuree(t.semaine)}`,
    `Total Week-end (Sam / Dim) : ${formatDuree(t.weekend)}`,
    `Total général d'astreinte : ${formatDuree(t.total)}`,
  ].join("\n");
  const destinataire = /^[^\s@?&]+@[^\s@?&]+$/.test(email.trim()) ? email.trim() : "";
  return `mailto:${destinataire}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
}

// ---------------------------------------------------------------------------
// Chronologie : toutes les interventions de la concession
// ---------------------------------------------------------------------------

export type FiltresChronologie = { q: string; ferme: string; equipement: string; tech: string; type: "" | TypeIntervention; astreinte: boolean };

export function filtrerChronologie(lignes: LigneSecretariat[], f: FiltresChronologie): LigneSecretariat[] {
  return filtrerLignes(lignes, { q: f.q, ferme: f.ferme, tech: f.tech, nonSaisis: false, aCommander: false }).filter(
    ({ i }) => (!f.equipement || concerneRobot(i, f.equipement)) && (!f.type || i.type === f.type) && (!f.astreinte || i.astreinte),
  );
}

// ---------------------------------------------------------------------------
// Bilan annuel d'une ferme (PDF client) : jamais les « Notes entre techs »
// ---------------------------------------------------------------------------

export type PieceCumulee = { reference: string; designation: string; quantite: number };

/** Quantités posées par référence (normalisée), de la plus consommée à la moins consommée. */
export function cumulerPieces(interventions: Pick<Intervention, "pieces">[]): PieceCumulee[] {
  const parRef = new Map<string, PieceCumulee>();
  for (const i of interventions) {
    for (const p of i.pieces) {
      const ref = normaliserReference(p.reference);
      if (!ref) continue;
      const cumul = parRef.get(ref) ?? { reference: ref, designation: "", quantite: 0 };
      cumul.quantite += Math.max(1, p.quantite || 1);
      if (!cumul.designation && p.designation.trim()) cumul.designation = p.designation.trim();
      parRef.set(ref, cumul);
    }
  }
  return [...parRef.values()].sort((a, b) => b.quantite - a.quantite || a.reference.localeCompare(b.reference));
}

export type DonneesBilan = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  annee: number;
  ferme: string;
  ville: string;
  equipements: { nom: string; detail: string }[];
  preventifs: number;
  depannages: number;
  minutesDepannage: number;
  lignes: { date: string; equipement: string; libelle: string; technicien: string; temps: string; resume: string }[];
  pieces: PieceCumulee[];
  /** État du suivi au jour de l'édition (préventif, Optitraite par robot, compresseur) ; absent si le jour n'est pas fourni. */
  suivi?: { libelle: string; dernier: string; prochain: string }[];
};

/**
 * Bilan de l'année pour une ferme. Chaque champ est recopié un par un depuis la ferme, ses équipements
 * (nom, modèle, n° de série) et ses interventions : les notes entre techs n'en font volontairement pas partie.
 */
export function donneesBilan(
  concession: Pick<Concession, "nom" | "adresse" | "telephone">,
  ferme: Pick<Ferme, "id" | "nom" | "commune"> & Partial<Pick<Ferme, "dernierEntretien" | "prochainEntretien" | "dernierKit" | "prochainKit" | "dernierCompresseur" | "intervalleCompresseur">>,
  equipements: (Pick<Equipement, "id" | "fermeId" | "nom" | "categorie" | "numeroSerie" | "modele" | "generation"> & Partial<Pick<Equipement, "dernierOptitraite">>)[],
  interventions: Intervention[],
  annee: number,
  /** Jour de l'édition : ajoute l'état du suivi (préventif, Optitraite, compresseur). */
  jour?: string,
): DonneesBilan {
  const eqs = equipements.filter((e) => e.fermeId === ferme.id);
  const noms = new Map(eqs.map((e) => [e.id, e.nom]));
  const prefixe = `${annee}-`;
  const ids = new Set(noms.keys());
  const liste = interventions.filter((i) => estDeLaFerme(i, ferme.id, ids) && i.date.startsWith(prefixe)).sort((a, b) => a.date.localeCompare(b.date));
  const depannages = liste.filter((i) => i.type === "depannage");
  return {
    concession: concession.nom,
    adresse: concession.adresse,
    telephone: concession.telephone,
    annee,
    ferme: ferme.nom,
    ville: ferme.commune,
    equipements: eqs.map((e) => ({ nom: e.nom, detail: [libelleModele(e) || e.categorie, e.numeroSerie ? `N° ${e.numeroSerie}` : ""].filter(Boolean).join(" · ") })),
    preventifs: liste.length - depannages.length,
    depannages: depannages.length,
    minutesDepannage: depannages.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    lignes: liste.map((i) => ({
      date: i.date,
      equipement: nomEquipementDe(i, null, (id) => noms.get(id)).replace(/^—$/, ""),
      libelle: i.type === "depannage" ? "Dépannage" : i.numeroVisite ? `Préventif — Visite ${i.numeroVisite}` : "Préventif",
      technicien: i.technicien,
      temps: i.type === "depannage" ? formatTemps(i) : "",
      resume: [compteRendu(i).principal, compteRendu(i).complement, i.type === "depannage" ? "" : i.remarques].map((t) => t.trim()).filter(Boolean).join(" — "),
    })),
    pieces: cumulerPieces(liste),
    ...(jour ? { suivi: suiviBilan(ferme, eqs.filter((e) => e.categorie === "Station de traite").map((e) => ({ nom: e.nom, dernierOptitraite: e.dernierOptitraite ?? null })), jour) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Statistiques (admin)
// ---------------------------------------------------------------------------

export const PERIODES_STATS = [
  { id: "30j", label: "30 jours" },
  { id: "90j", label: "90 jours" },
  { id: "12m", label: "12 mois" },
  { id: "annee", label: "Année en cours" },
] as const;
export type PeriodeStats = (typeof PERIODES_STATS)[number]["id"];

/** Premier jour de la période qui se termine aujourd'hui. */
export function debutPeriode(periode: PeriodeStats, jour: string): string {
  if (periode === "annee") return `${jour.slice(0, 4)}-01-01`;
  if (periode === "12m") return ajouterJours(ajouterMois(jour, -12), 1);
  return ajouterJours(jour, periode === "30j" ? -29 : -89);
}

export type Statistiques = {
  total: number;
  depannages: number;
  preventifs: number;
  minutesDepannage: number;
  /** Rapports de la période pas encore saisis dans Codial. */
  enAttenteCodial: number;
  minutesAstreinte: number;
  topEquipements: { equipementId: string; equipement: string; ferme: string; depannages: number; minutes: number }[];
  topPieces: PieceCumulee[];
  parTechnicien: { technicien: string; nombre: number }[];
};

const HORS_ROBOT = "hors-robot:";

/** Indicateurs entre deux dates (bornes comprises). */
export function statistiques(
  interventions: Intervention[],
  equipements: Pick<Equipement, "id" | "nom" | "fermeId">[],
  fermes: Pick<Ferme, "id" | "nom">[],
  astreintes: Pick<LigneAstreinte, "date" | "minutes">[],
  debut: string,
  fin: string,
): Statistiques {
  const liste = interventions.filter((i) => i.date >= debut && i.date <= fin);
  const depannages = liste.filter((i) => i.type === "depannage");
  const parEquipement = new Map<string, { depannages: number; minutes: number }>();
  for (const i of depannages) {
    // Hors robot : regroupé par ferme sous « Autre (hors robot) ».
    // Dépannage sur plusieurs robots : compté pour chacun, le temps partagé à parts égales.
    const ids = robotsDe(i);
    const cles = ids.length > 0 ? ids : [`${HORS_ROBOT}${i.fermeId ?? ""}`];
    for (const cle of cles) {
      const cumul = parEquipement.get(cle) ?? { depannages: 0, minutes: 0 };
      cumul.depannages++;
      cumul.minutes += Math.round(Math.max(0, i.dureeMinutes ?? 0) / cles.length);
      parEquipement.set(cle, cumul);
    }
  }
  const parTech = new Map<string, number>();
  for (const i of liste) parTech.set(i.technicien, (parTech.get(i.technicien) ?? 0) + 1);
  return {
    total: liste.length,
    depannages: depannages.length,
    preventifs: liste.length - depannages.length,
    minutesDepannage: depannages.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    enAttenteCodial: liste.filter((i) => !i.saisiCodial).length,
    minutesAstreinte: astreintes.filter((a) => a.date >= debut && a.date <= fin).reduce((n, a) => n + a.minutes, 0),
    topEquipements: [...parEquipement]
      .map(([equipementId, c]) => {
        const horsRobot = equipementId.startsWith(HORS_ROBOT);
        const eq = horsRobot ? undefined : equipements.find((e) => e.id === equipementId);
        const fermeId = horsRobot ? equipementId.slice(HORS_ROBOT.length) : eq?.fermeId;
        return { equipementId, equipement: horsRobot ? AUTRE_EQUIPEMENT : (eq?.nom ?? "—"), ferme: fermes.find((f) => f.id === fermeId)?.nom ?? "—", ...c };
      })
      .sort((a, b) => b.minutes - a.minutes || b.depannages - a.depannages || a.equipement.localeCompare(b.equipement))
      .slice(0, 5),
    topPieces: cumulerPieces(liste).slice(0, 5),
    parTechnicien: [...parTech].map(([technicien, nombre]) => ({ technicien, nombre })).sort((a, b) => b.nombre - a.nombre || a.technicien.localeCompare(b.technicien)),
  };
}

// ---------------------------------------------------------------------------
// Équipe
// ---------------------------------------------------------------------------

/** Traduit le refus du serveur de comptes en message clair ; un refus inconnu est montré tel quel. */
export function messageErreurCompte(brut: string | undefined): string {
  const m = (brut ?? "").trim();
  if (/already (been )?registered|already exists|email_exists/i.test(m)) return "Un compte existe déjà avec cet e-mail.";
  const longueur = /password should be at least (\d+)/i.exec(m);
  if (longueur) return `Le mot de passe doit contenir au moins ${longueur[1]} caractères.`;
  if (/weak|pwned|known to be|easy to guess/i.test(m)) return "Mot de passe refusé : trop simple ou déjà apparu dans une fuite de données. Choisissez-en un autre.";
  if (/invalid.*e-?mail|e-?mail.*invalid|unable to validate email/i.test(m)) return "Adresse e-mail invalide.";
  if (/not allowed|not authorized|invalid api key|bad_jwt|invalid jwt/i.test(m)) return `Le serveur n'a pas les droits pour gérer les comptes (clé d'administration refusée) : ${m}`;
  return `Création refusée par le serveur : ${m || "erreur inconnue"}`;
}

// ---------------------------------------------------------------------------
// Optitraite : contrôle annuel des stations de traite (tous les 12 mois)
// ---------------------------------------------------------------------------

export const INTERVALLE_OPTITRAITE_MOIS = 12;

export type StatutOptitraite = "retard" | "ce-mois" | "mois-prochain" | "a-planifier" | "a-venir";

/** Du plus urgent au moins urgent : c'est aussi l'ordre de tri de la liste. */
export const STATUTS_OPTITRAITE = ["retard", "ce-mois", "mois-prochain", "a-planifier", "a-venir"] as const satisfies readonly StatutOptitraite[];

export const LIBELLE_OPTITRAITE: Record<StatutOptitraite, string> = {
  retard: "En retard",
  "ce-mois": "Ce mois-ci",
  "mois-prochain": "Mois prochain",
  "a-planifier": "À planifier",
  "a-venir": "OK / À venir",
};

export type EcheanceOptitraite = {
  dernier: string | null;
  /** Dernier contrôle + 1 an ; null tant qu'aucun contrôle n'est connu. */
  prochain: string | null;
  statut: StatutOptitraite;
};

/** Prochain Optitraite = dernier + 1 an. Sans date connue : à planifier. Échéance dépassée : en retard. */
export function echeanceOptitraite(dernier: string | null | undefined, jour: string): EcheanceOptitraite {
  if (!dernier) return { dernier: null, prochain: null, statut: "a-planifier" };
  const prochain = ajouterMois(dernier, INTERVALLE_OPTITRAITE_MOIS);
  return { dernier, prochain, statut: statutEcheance(prochain, jour) };
}

/** Un contrôle Optitraite enregistré dans l'historique d'un robot. */
export type ControleOptitraite = { id: string; equipementId: string; date: string; technicien: string; notes: string };

export type LigneOptitraite<E, F> = { equipement: E; ferme: F | undefined; echeance: EcheanceOptitraite };

/** Toutes les stations de traite, par priorité (en retard, ce mois-ci, mois prochain, à planifier, à venir), puis par échéance. */
export function echeancierOptitraite<E extends Pick<Equipement, "id" | "nom" | "categorie" | "fermeId" | "dernierOptitraite">, F extends Pick<Ferme, "id" | "nom">>(
  equipements: E[],
  fermes: F[],
  jour: string,
): LigneOptitraite<E, F>[] {
  const parId = new Map(fermes.map((f) => [f.id, f]));
  const rang = (s: StatutOptitraite) => STATUTS_OPTITRAITE.indexOf(s);
  return equipements
    .filter((e) => e.categorie === "Station de traite")
    .map((equipement) => ({ equipement, ferme: parId.get(equipement.fermeId), echeance: echeanceOptitraite(equipement.dernierOptitraite, jour) }))
    .sort(
      (a, b) =>
        rang(a.echeance.statut) - rang(b.echeance.statut) ||
        (a.echeance.prochain ?? "").localeCompare(b.echeance.prochain ?? "") ||
        (a.ferme?.nom ?? "").localeCompare(b.ferme?.nom ?? "", "fr") ||
        a.equipement.nom.localeCompare(b.equipement.nom, "fr", { numeric: true }),
    );
}

/** Les 3 compteurs du haut de page. "À jour" : contrôle fait et échéance au-delà de ce mois-ci. */
export function compteursOptitraite(lignes: { echeance: Pick<EcheanceOptitraite, "statut"> }[]): { retard: number; ceMois: number; aJour: number } {
  const n = (...statuts: StatutOptitraite[]) => lignes.filter((l) => statuts.includes(l.echeance.statut)).length;
  return { retard: n("retard"), ceMois: n("ce-mois"), aJour: n("mois-prochain", "a-venir") };
}

/** Filtre par statut ("tous" = aucun) et par recherche sur la ferme (nom, commune) ou le numéro de série. */
export function filtrerOptitraite<L extends { equipement: Pick<Equipement, "numeroSerie">; ferme: Pick<Ferme, "nom" | "commune"> | undefined; echeance: Pick<EcheanceOptitraite, "statut"> }>(
  lignes: L[],
  filtre: StatutOptitraite | "tous",
  recherche: string,
): L[] {
  const q = sansAccents(recherche.trim());
  return lignes.filter(
    (l) =>
      (filtre === "tous" || l.echeance.statut === filtre) &&
      (!q || sansAccents(`${l.ferme?.nom ?? ""} ${l.ferme?.commune ?? ""} ${l.equipement.numeroSerie}`).includes(q)),
  );
}

/** Un contrôle validé ne remplace la date de la fiche que s'il est plus récent, ou si la fiche n'en a pas. */
export function remplaceDernierOptitraite(actuel: string | null | undefined, nouveau: string): boolean {
  return !actuel || nouveau >= actuel;
}

/** Après suppression d'un contrôle : la date la plus récente parmi ceux qui restent, null s'il n'en reste aucun. */
export function dernierControleRestant(dates: readonly string[]): string | null {
  return dates.reduce<string | null>((max, d) => (!max || d > max ? d : max), null);
}

/** Note à reprendre sur la fiche : celle du contrôle restant à cette date ; s'il y en a plusieurs le même jour, le dernier saisi. */
export function noteDuControle(controles: readonly { check_date: string; created_at: string; notes: string | null }[], date: string | null): string | null {
  const duJour = controles.filter((c) => c.check_date === date);
  return duJour.reduce<(typeof duJour)[number] | null>((garde, c) => (!garde || c.created_at > garde.created_at ? c : garde), null)?.notes ?? null;
}

// ---------------------------------------------------------------------------
// Préventifs par ferme : une échéance et un numéro de kit (1 à 12) pour toute la ferme
// ---------------------------------------------------------------------------

/** Un numéro de kit entre 1 et 12, sinon null. */
export function kitValide(valeur: unknown): number | null {
  return typeof valeur === "number" && Number.isInteger(valeur) && valeur >= 1 && valeur <= VISITES_CYCLE ? valeur : null;
}
/** Kit qui suit : + 1, et le 12 revient à 1. */
export const kitSuivant = (kit: number): number => (kit % VISITES_CYCLE) + 1;
/** Kit qui précède : - 1, et le 1 revient à 12. */
export const kitPrecedent = (kit: number): number => (kit <= 1 ? VISITES_CYCLE : kit - 1);

/** Champs du suivi à enregistrer ; une clé absente n'est pas touchée. */
export type SaisieSuivi = Partial<SuiviPreventif>;

/** Entretien fait à `date` : prochain à + 4 mois ; les kits ne changent que si le kit fait est précisé. */
export function suiviApresEntretien(date: string, kit: number | null): SaisieSuivi {
  const fait = kitValide(kit);
  return {
    dernierEntretien: date,
    prochainEntretien: ajouterMois(date, INTERVALLE_PREVENTIF_MOIS),
    ...(fait ? { dernierKit: fait, prochainKit: kitSuivant(fait) } : {}),
  };
}

/** Détails saisis dans « Marquer fait » pour le rapport du robot choisi : travaux en plus du kit, pièces hors kit, durée. */
export type DetailsRapportPreventif = { equipementId: string; travaux: string; pieces: Piece[]; dureeMinutes: number | null };

/** Travaux d'un rapport préventif créé depuis l'échéancier : la mention du kit réalisé, puis les travaux saisis en plus. */
export function travauxPreventif(kit: number | null, travaux: string): string {
  const fait = kitValide(kit);
  const mention = fait ? `Entretien préventif Kit ${fait}` : "Entretien préventif";
  const plus = travaux.trim();
  return plus ? `${mention}\n${plus}` : mention;
}

/** Robots concernés par le rapport préventif : ceux cochés dans « Marquer fait », dans l'ordre des robots de la ferme. */
export function robotsDuRapportPreventif<T extends Pick<Equipement, "id">>(stations: T[], coches: string[]): T[] {
  const choisis = new Set(coches);
  return stations.filter((e) => choisis.has(e.id));
}

/** Une intervention préventive ne déplace l'échéance de la ferme que si elle n'est pas plus ancienne que son dernier entretien. */
export function entretienPlusRecent(dernier: string | null | undefined, date: string): boolean {
  return !dernier || date >= dernier;
}

const MOIS_LONGS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const MOIS_COURTS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
/** "2026-12" ou "2026-12-18" -> "Décembre 2026" ("Déc. 2026" en version courte). */
export function libelleMois(mois: string, court = false): string {
  const [a, m] = mois.split("-");
  const nom = (court ? MOIS_COURTS : MOIS_LONGS)[Number(m) - 1];
  return a && nom ? `${nom} ${a}` : mois;
}
const moisDe = (iso: string) => iso.slice(0, 7);
/** "2026-12" + 2 -> "2027-02". */
export const decalerMois = (mois: string, n: number): string => moisDe(ajouterMois(`${mois}-01`, n));

/** En retard : prochain entretien strictement avant le 1er jour du mois en cours. */
export function preventifEnRetard(prochain: string | null, jour: string): boolean {
  return prochain !== null && prochain < `${moisDe(jour)}-01`;
}

export type FermeSuivie = Pick<Ferme, "id" | "nom"> & Pick<SuiviPreventif, "dernierEntretien" | "prochainEntretien">;

/** Vues de la page Préventifs : "retard", "toutes", "sans" (sans échéance) ou un mois "AAAA-MM". */
export function vuePreventifs<F extends FermeSuivie>(fermes: F[], vue: string, jour: string): { aFaire: F[]; validees: F[] } {
  const parDate = (a: F, b: F) => (a.prochainEntretien ?? "").localeCompare(b.prochainEntretien ?? "") || a.nom.localeCompare(b.nom, "fr");
  if (vue === "sans") return { aFaire: fermes.filter((f) => !f.prochainEntretien).sort((a, b) => a.nom.localeCompare(b.nom, "fr")), validees: [] };
  if (vue === "retard") return { aFaire: fermes.filter((f) => preventifEnRetard(f.prochainEntretien, jour)).sort(parDate), validees: [] };
  if (vue === "toutes") return { aFaire: fermes.filter((f) => f.prochainEntretien).sort(parDate), validees: [] };
  // Un mois : strictement les fermes dues ce mois-là, puis celles dont le dernier entretien a été fait ce mois-là.
  const aFaire = fermes.filter((f) => f.prochainEntretien && moisDe(f.prochainEntretien) === vue).sort(parDate);
  const validees = fermes
    .filter((f) => f.dernierEntretien && moisDe(f.dernierEntretien) === vue && !aFaire.includes(f))
    .sort((a, b) => (b.dernierEntretien ?? "").localeCompare(a.dernierEntretien ?? "") || a.nom.localeCompare(b.nom, "fr"));
  return { aFaire, validees };
}

/** À l'ouverture : les retards s'il y en a, sinon le mois en cours. */
export function vuePreventifsParDefaut(fermes: FermeSuivie[], jour: string): string {
  return fermes.some((f) => preventifEnRetard(f.prochainEntretien, jour)) ? "retard" : moisDe(jour);
}

/** Vue demandée par l'adresse si elle est reconnue, sinon la vue par défaut. */
export function vuePreventifsDepuisUrl(valeur: string | undefined, fermes: FermeSuivie[], jour: string): string {
  return valeur && (["retard", "toutes", "sans"].includes(valeur) || /^\d{4}-(0[1-9]|1[0-2])$/.test(valeur)) ? valeur : vuePreventifsParDefaut(fermes, jour);
}

/** Robot représentatif de la ferme pour l'aperçu du kit : V300 s'il y en a un, orientation commune, options de tous les robots. */
export function robotTypeDeFerme(nom: string, stations: readonly Pick<Equipement, "modele" | "generation" | "orientation" | "options">[]): Pick<Equipement, "nom" | "modele" | "generation" | "orientation" | "options"> {
  const v300 = stations.filter((s) => s.modele === "VMS V300");
  const retenus = v300.length > 0 ? v300 : stations;
  const premier = retenus[0];
  const commun = <T,>(valeurs: T[]): T | null => (valeurs.length > 0 && valeurs.every((v) => v === valeurs[0]) ? (valeurs[0] ?? null) : null);
  return {
    nom,
    modele: premier?.modele ?? null,
    generation: commun(retenus.map((s) => s.generation)),
    orientation: commun(retenus.map((s) => s.orientation)),
    options: [...new Set(stations.flatMap((s) => s.options))],
  };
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

// ---------------------------------------------------------------------------------------------
// Messagerie : canal « Chat Techniciens », messages directs, non lus et notifications.
// ---------------------------------------------------------------------------------------------

export type TypeSalon = "technicians" | "general" | "direct" | "support";
export type DernierMessage = { corps: string; date: string; auteurId: string; auteurNom: string };
export type SalonChat = {
  id: string;
  type: TypeSalon;
  /** Interlocuteur d'un fil direct, null pour le canal. */
  autreId: string | null;
  titre: string;
  dernier: DernierMessage | null;
  nonLus: number;
};
export type MessageChat = { id: string; salonId: string; auteurId: string; auteurNom: string; corps: string; date: string; photos?: { chemin: string; url: string }[] };
export const TITRE_CANAL_TECHNICIENS = "Chat Techniciens";
export const TITRE_CANAL_GENERAL = "Chat Général";
export const LONGUEUR_MAX_MESSAGE = 4000;

/** Défait à l'écran le seul changement refusé (`avant` → `apres`), sans toucher aux autres lignes reçues entre-temps. */
export function annulerChangement<L extends { id: string }>(actuelles: readonly L[], avant: readonly L[], apres: readonly L[]): L[] {
  const anciennes = new Map(avant.map((l) => [l.id, l]));
  const nouvelles = new Map(apres.map((l) => [l.id, l]));
  const resultat = actuelles.flatMap((l) => {
    const ancienne = anciennes.get(l.id);
    if (!ancienne) return nouvelles.has(l.id) ? [] : [l];
    return [nouvelles.get(l.id) === ancienne ? l : ancienne];
  });
  // Lignes retirées à l'écran et toujours absentes : remises à leur place.
  avant.forEach((l, rang) => {
    if (!nouvelles.has(l.id) && !resultat.some((x) => x.id === l.id)) resultat.splice(rang, 0, l);
  });
  return resultat;
}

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

/** Le canal des techniciens : techniciens et Super-Admin seulement ; ni les admins de concession ni le secrétariat. */
export function accesCanalTechniciens(compte: { role: Role; superAdmin: boolean }): boolean {
  return compte.superAdmin || compte.role === "tech";
}

/** L'invitation aux notifications ne s'affiche qu'une fois : jamais répondue sur cet appareil ni sur ce compte, et navigateur encore indécis. */
export function doitProposerNotifications(permission: string | null, faitSurAppareil: boolean, faitSurCompte: boolean): boolean {
  return permission === "default" && !faitSurAppareil && !faitSurCompte;
}

/** Dates de dernière lecture par fil, relues depuis l'appareil (tout ce qui n'est pas un texte est écarté). */
export function lireLusChat(brut: string | null): Record<string, string> {
  try {
    const v: unknown = brut ? JSON.parse(brut) : null;
    if (typeof v !== "object" || v === null || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

/** Nombre de messages reçus (jamais les siens) après la dernière lecture de chaque fil. */
export function compterNonLus(messages: readonly { salonId: string; auteurId: string; date: string }[], moi: string, lus: Readonly<Record<string, string>>): Record<string, number> {
  const total: Record<string, number> = {};
  for (const m of messages) {
    if (m.auteurId === moi) continue;
    const lu = lus[m.salonId];
    if (lu && Date.parse(m.date) <= Date.parse(lu)) continue;
    total[m.salonId] = (total[m.salonId] ?? 0) + 1;
  }
  return total;
}

/** Notification locale : seulement si elles sont autorisées, pour le message d'un autre, et quand ce fil n'est pas déjà à l'écran. */
export function doitNotifier(c: { permission: string | null; auteurId: string; moi: string; salonId: string; filOuvert: string | null; pageVisible: boolean }): boolean {
  if (c.permission !== "granted" || c.auteurId === c.moi) return false;
  return !(c.filOuvert === c.salonId && c.pageVisible);
}

/** Pastille : « 99+ » au-delà de 99. */
export function libelleNonLus(n: number): string {
  return n > 99 ? "99+" : String(n);
}

/** Heure d'un message (« 14:05 »). */
export function heureMessage(date: string): string {
  return new Date(date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/** Jour d'un message, pour les séparateurs du fil (« Aujourd'hui », « Hier », sinon la date). */
export function jourMessage(date: string, maintenant: Date = new Date()): string {
  const jour = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const d = new Date(date);
  if (jour(d) === jour(maintenant)) return "Aujourd'hui";
  if (jour(d) === jour(new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - 1))) return "Hier";
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

// ---------------------------------------------------------------------------------------------
// Secteurs géographiques et entretien des compresseurs (par ferme).
// ---------------------------------------------------------------------------------------------

export const SANS_SECTEUR = "Sans secteur";
export const INTERVALLE_COMPRESSEUR_DEFAUT = 1;
export const INTERVALLE_COMPRESSEUR_MAX = 20;

/** Secteurs déjà utilisés dans la concession, triés, pour les proposer à la saisie. */
export function secteursConnus(fermes: readonly Pick<Ferme, "secteur">[]): string[] {
  return [...new Set(fermes.map((f) => f.secteur.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
}

/**
 * Regroupe des lignes par secteur : secteurs par ordre alphabétique, « Sans secteur » en dernier.
 * L'ordre des lignes reçues (leur priorité) est conservé à l'intérieur de chaque secteur.
 */
export function grouperParSecteur<L>(lignes: readonly L[], secteurDe: (ligne: L) => string | undefined): { secteur: string; lignes: L[] }[] {
  const groupes = new Map<string, L[]>();
  for (const l of lignes) {
    const secteur = secteurDe(l)?.trim() || SANS_SECTEUR;
    const groupe = groupes.get(secteur);
    if (groupe) groupe.push(l);
    else groupes.set(secteur, [l]);
  }
  return [...groupes]
    .map(([secteur, contenu]) => ({ secteur, lignes: contenu }))
    .sort((a, b) => Number(a.secteur === SANS_SECTEUR) - Number(b.secteur === SANS_SECTEUR) || a.secteur.localeCompare(b.secteur, "fr"));
}

/** Même jour, n années plus tard (un 29 février retombe sur le 28). */
export function ajouterAnnees(iso: string, annees: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  if (!a || !m || !j) return iso;
  const dernierJour = new Date(Date.UTC(a + annees, m, 0)).getUTCDate();
  return `${String(a + annees).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(j, dernierJour)).padStart(2, "0")}`;
}

export type StatutCompresseur = "retard" | "a-faire" | "a-jour";
export const LIBELLE_COMPRESSEUR: Record<StatutCompresseur, string> = { retard: "En retard", "a-faire": "À faire", "a-jour": "À jour" };
export type EcheanceCompresseur = { dernier: string | null; /** Dernier entretien + périodicité ; null sans date connue. */ echeance: string | null; statut: StatutCompresseur };

/** Échéance = dernier entretien + périodicité (1 an par défaut). Sans date : à faire. Échéance dépassée : en retard. */
export function echeanceCompresseur(dernier: string | null | undefined, intervalleAns: number | null | undefined, jour: string): EcheanceCompresseur {
  if (!dernier) return { dernier: null, echeance: null, statut: "a-faire" };
  const ans = intervalleAns && intervalleAns >= 1 ? Math.round(intervalleAns) : INTERVALLE_COMPRESSEUR_DEFAUT;
  const echeance = ajouterAnnees(dernier, ans);
  return { dernier, echeance, statut: echeance < jour ? "retard" : "a-jour" };
}

type FermeCompresseur = Pick<Ferme, "id" | "nom" | "secteur" | "intervalleCompresseur" | "dernierCompresseur">;

/** Toutes les fermes, même sans date : en retard, puis à faire, puis à jour (échéance la plus proche d'abord). */
export function listeCompresseurs<F extends FermeCompresseur>(fermes: readonly F[], jour: string): { ferme: F; echeance: EcheanceCompresseur }[] {
  const rang: Record<StatutCompresseur, number> = { retard: 0, "a-faire": 1, "a-jour": 2 };
  return fermes
    .map((ferme) => ({ ferme, echeance: echeanceCompresseur(ferme.dernierCompresseur, ferme.intervalleCompresseur, jour) }))
    .sort((a, b) => rang[a.echeance.statut] - rang[b.echeance.statut] || (a.echeance.echeance ?? "").localeCompare(b.echeance.echeance ?? "") || a.ferme.nom.localeCompare(b.ferme.nom, "fr"));
}

export function compteursCompresseurs(lignes: readonly { echeance: EcheanceCompresseur }[]): Record<StatutCompresseur, number> {
  const total: Record<StatutCompresseur, number> = { retard: 0, "a-faire": 0, "a-jour": 0 };
  for (const l of lignes) total[l.echeance.statut]++;
  return total;
}

/** Un entretien validé ne remplace la date de la fiche que s'il est plus récent (ou si la fiche est vide). */
export function remplaceDernierCompresseur(actuel: string | null | undefined, nouveau: string): boolean {
  return !actuel || nouveau > actuel;
}

// ---------------------------------------------------------------------------------------------
// File d'attente locale : actions rapides gardées sur l'appareil quand le réseau manque.
// ---------------------------------------------------------------------------------------------

export type BaseActionFile = { secteur: string; dernier: string | null; intervalle: number; notes: string };
export type ActionFile = (
  | { type: "compresseur-fait"; fermeId: string; date: string; notes: string }
  | { type: "compresseur-reglage"; fermeId: string; intervalle: number; notes: string; dernier: string | null }
  | { type: "secteur"; fermeId: string; secteur: string }) & { base?: BaseActionFile };
export type EntreeFile = { id: string; creeLe: string; essais: number; action: ActionFile; /** Motif de l'échec : l'action reste sur l'appareil jusqu'à « Réessayer » ou une suppression à la main. */ echec?: string };

/** Panne de réseau (appareil hors ligne, requête jamais arrivée ou restée sans réponse) plutôt qu'un refus du serveur. */
export function estPanneReseau(erreur: unknown, enLigne = true): boolean {
  if (!enLigne) return true;
  if (erreur instanceof TypeError) return true;
  const message = erreur instanceof Error ? erreur.message : typeof erreur === "string" ? erreur : "";
  return /failed to fetch|fetch failed|networkerror|network request failed|load failed|timed out|timeout/i.test(message);
}

export const BADGE_MODIFIE_APRES_SAISIE = "Modifié après saisie";
/** Badge du secrétariat : rapport déjà saisi dans Codial, modifié depuis et pas encore ressaisi. */
export function aResaisir(i: Pick<Intervention, "saisiCodial" | "modifieApresSaisie">): boolean {
  return i.modifieApresSaisie === true && !i.saisiCodial;
}
export const ESSAIS_MAX_FILE = 5;
export type EtatReseau = "hors-ligne" | "en-attente" | "synchronise" | "en-ligne";
export const LIBELLE_RESEAU: Record<EtatReseau, string> = { "hors-ligne": "Hors ligne", "en-attente": "En attente", synchronise: "Synchronisé", "en-ligne": "En ligne" };

/** Badge d'état : hors ligne, sinon en attente tant que la file n'est pas vide, sinon synchronisé juste après un envoi. */
export function etatReseau(enLigne: boolean, enAttente: number, vientDeSynchroniser: boolean): EtatReseau {
  if (!enLigne) return "hors-ligne";
  if (enAttente > 0) return "en-attente";
  return vientDeSynchroniser ? "synchronise" : "en-ligne";
}

const TYPES_FILE: readonly ActionFile["type"][] = ["compresseur-fait", "compresseur-reglage", "secteur"];

/** File relue depuis l'appareil : tout ce qui n'a pas la forme attendue est écarté (le serveur revalide chaque action). */
export function lireFileAttente(brut: string | null): EntreeFile[] {
  try {
    const v: unknown = brut ? JSON.parse(brut) : null;
    if (!Array.isArray(v)) return [];
    return v.filter((e): e is EntreeFile => {
      if (typeof e !== "object" || e === null) return false;
      const r = e as Record<string, unknown>;
      const action = r["action"];
      if (typeof r["id"] !== "string" || typeof r["creeLe"] !== "string" || typeof r["essais"] !== "number" || typeof action !== "object" || action === null) return false;
      const a = action as Record<string, unknown>;
      return typeof a["fermeId"] === "string" && TYPES_FILE.some((t) => t === a["type"]);
    });
  } catch {
    return [];
  }
}

/** Phrase courte décrivant une action en attente. */
export function libelleActionFile(action: ActionFile, nomFerme: string): string {
  const ferme = nomFerme || "une ferme";
  if (action.type === "compresseur-fait") return `Entretien compresseur fait le ${formatDateCourte(action.date)} — ${ferme}`;
  if (action.type === "compresseur-reglage") return `Réglage compresseur — ${ferme}`;
  return `Secteur « ${action.secteur || SANS_SECTEUR} » — ${ferme}`;
}

// ---------------------------------------------------------------------------------------------
// Statistiques enrichies : compteurs de période et top des pannes.
// ---------------------------------------------------------------------------------------------

export type CompteursPeriode = { interventions: number; minutes: number; astreinte: number; journee: number; /** Part des interventions en astreinte, en % arrondi. */ partAstreinte: number };

type InterventionStat = Pick<Intervention, "date" | "type" | "dureeMinutes" | "astreinte" | "saisiCodial" | "probleme">;

/** Interventions de la période ; `inclureArchive` à faux écarte celles déjà saisies dans Codial (dont l'historique importé). */
export function interventionsPeriode<I extends Pick<Intervention, "date" | "saisiCodial">>(interventions: readonly I[], debut: string, fin: string, inclureArchive: boolean): I[] {
  return interventions.filter((i) => i.date >= debut && i.date <= fin && (inclureArchive || !i.saisiCodial));
}

export function compteursPeriode(interventions: readonly InterventionStat[]): CompteursPeriode {
  const astreinte = interventions.filter((i) => i.astreinte).length;
  return {
    interventions: interventions.length,
    minutes: interventions.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    astreinte,
    journee: interventions.length - astreinte,
    partAstreinte: interventions.length ? Math.round((astreinte / interventions.length) * 100) : 0,
  };
}

const MOTS_VIDES_PANNE = new Set(["PB", "PBS", "PROBLEME", "PROBLEMES", "DE", "DU", "DES", "D", "LA", "LE", "LES", "L", "SUR", "AU", "AUX", "EN", "ET", "A", "UN", "UNE", "ROBOT", "ROBOTS", "CLASSIC", "V300", "VMS"]);

/**
 * Ramène une description de panne à ses mots-clés pour regrouper les variantes :
 * « PB LAVAGE VMS1 », « Pb de lavage V300 » et « PB LAVAGES » deviennent « Lavage ».
 */
export function normaliserPanne(description: string): string {
  const mots = sansAccents(description)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((m) => m && !MOTS_VIDES_PANNE.has(m) && !/^\d+$/.test(m) && !/^(VMS|R|V|N)\d+$/.test(m))
    .map((m) => (m.length > 4 && m.endsWith("S") ? m.slice(0, -1) : m));
  const cle = mots.join(" ");
  return cle ? cle.charAt(0) + cle.slice(1).toLowerCase() : "Non précisé";
}

export type PanneFrequente = { panne: string; nombre: number; minutes: number; /** Part des dépannages de la sélection, en % arrondi. */ part: number };

/** Pannes les plus fréquentes parmi les dépannages reçus, regroupées par description normalisée. */
export function topPannes(interventions: readonly InterventionStat[], limite = 10): PanneFrequente[] {
  const depannages = interventions.filter((i) => i.type === "depannage");
  const cumul = new Map<string, { nombre: number; minutes: number }>();
  for (const i of depannages) {
    const cle = normaliserPanne(i.probleme);
    const c = cumul.get(cle) ?? { nombre: 0, minutes: 0 };
    c.nombre++;
    c.minutes += Math.max(0, i.dureeMinutes ?? 0);
    cumul.set(cle, c);
  }
  return [...cumul]
    .map(([panne, c]) => ({ panne, ...c, part: Math.round((c.nombre / depannages.length) * 100) }))
    .sort((a, b) => b.nombre - a.nombre || b.minutes - a.minutes || a.panne.localeCompare(b.panne, "fr"))
    .slice(0, limite);
}

// ---------------------------------------------------------------------------
// Suppressions protégées et doublons d'équipement
// ---------------------------------------------------------------------------

export const MOT_SUPPRESSION = "SUPPRIMER";
export type DroitsSuppression = { equipement: boolean; intervention: boolean; ferme: boolean };

/**
 * Qui peut supprimer quoi : un équipement ou une intervention pour l'Admin et le Super-Admin, une ferme pour le
 * Super-Admin seul. Jamais pendant la consultation d'une concession cliente (lecture seule).
 */
export function droitsSuppression(p: Pick<Profil, "role" | "superAdmin" | "inspection">): DroitsSuppression {
  const actif = !p.inspection;
  const admin = actif && (p.role === "admin" || p.superAdmin);
  return { equipement: admin, intervention: admin, ferme: actif && p.superAdmin };
}

/** La saisie débloque la suppression : nom exact, ou le mot « SUPPRIMER » quand `motAccepte`. */
export function confirmationSuppression(saisie: string, nom: string, motAccepte = false): boolean {
  const s = saisie.trim();
  if (s === "") return false;
  return s === nom.trim() || (motAccepte && s === MOT_SUPPRESSION);
}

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
// Droits d'administration et accès au Secrétariat
// ---------------------------------------------------------------------------

/** Écrans d'administration de la concession (Stats, réglages, équipe, docs) : l'admin, et toujours le Super-Admin quel que soit son rôle de base. */
export function estAdminConcession(p: Pick<Profil, "role" | "superAdmin">): boolean {
  return p.role === "admin" || p.superAdmin;
}

/** « Aurélien Leroy », « LEROY Aurelien », « Aurélien Leroy (Junior) » : sans tenir compte des accents, de la casse ni de l'ordre. */
export function estAurelienLeroy(nom: string | null | undefined): boolean {
  const mots = sansAccents(nom ?? "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return mots.includes("aurelien") && mots.includes("leroy");
}

type CompteValeur = Pick<Profil, "role" | "superAdmin"> & { nomComplet?: string | undefined; valeurPieces?: boolean | undefined };

/**
 * Valeur en € des pièces posées (Stats) : administrateurs et Super-Admin toujours ; un technicien seulement si la case
 * « Voir valeur des pièces » est cochée pour lui (sans réglage connu : Aurélien Leroy seul) ; jamais le secrétariat.
 */
export function voitValeurPieces(p: CompteValeur): boolean {
  if (estAdminConcession(p)) return true;
  if (p.role !== "tech") return false;
  return p.valeurPieces ?? estAurelienLeroy(p.nomComplet);
}

/** Onglet Stats : l'administration, et le technicien autorisé à voir la valeur des pièces (il n'y voit que cela). */
export function voitStats(p: CompteValeur): boolean {
  return estAdminConcession(p) || voitValeurPieces(p);
}

/** Lien « Secrétariat » du menu : secrétaire, admin et Super-Admin ; masqué pour un technicien standard. */
export function voitSecretariat(p: Pick<Profil, "role" | "superAdmin">): boolean {
  return p.superAdmin || p.role !== "tech";
}

// ---------------------------------------------------------------------------
// Historique récent (chargé à l'ouverture) et historique complet (à la demande)
// ---------------------------------------------------------------------------

const MOIS_HISTORIQUE_RECENT = 12;

/** Première date chargée à l'ouverture de l'application : il y a 12 mois, jour pour jour. */
export function debutHistoriqueRecent(jour: string): string {
  return ajouterMois(jour, -MOIS_HISTORIQUE_RECENT);
}

/** Réunit deux lectures d'interventions sans doublon (une même intervention peut venir des deux). */
export function fusionnerInterventions<T extends { id: string }>(recentes: T[], anciennes: T[]): T[] {
  const vues = new Set(recentes.map((i) => i.id));
  return [...recentes, ...anciennes.filter((i) => !vues.has(i.id))];
}

// ---------------------------------------------------------------------------
// Secrétariat : récapitulatif des pièces à commander
// ---------------------------------------------------------------------------

export type LigneCommande = { reference: string; designation: string; quantite: number; fermes: string[] };

/**
 * Panier groupé : pièces « À recommander » des rapports pas encore saisis dans Codial, cumulées par référence
 * (à défaut par désignation), avec la quantité totale et les fermes concernées.
 */
export function recapCommandes(lignes: { i: Pick<Intervention, "pieces" | "saisiCodial">; ferme: string }[]): LigneCommande[] {
  const parCle = new Map<string, LigneCommande>();
  for (const { i, ferme } of lignes) {
    if (i.saisiCodial) continue;
    for (const p of i.pieces) {
      if (!p.aRecommander) continue;
      const cle = normaliserReference(p.reference) || `nom:${sansAccents(p.designation.trim())}`;
      const ligne = parCle.get(cle) ?? { reference: p.reference.trim(), designation: "", quantite: 0, fermes: [] };
      ligne.quantite += Math.max(1, p.quantite || 1);
      if (!ligne.designation && p.designation.trim()) ligne.designation = p.designation.trim();
      if (ferme && ferme !== "—" && !ligne.fermes.includes(ferme)) ligne.fermes.push(ferme);
      parCle.set(cle, ligne);
    }
  }
  return [...parCle.values()]
    .map((l) => ({ ...l, fermes: [...l.fermes].sort((a, b) => a.localeCompare(b, "fr")) }))
    .sort((a, b) => (a.reference || a.designation).localeCompare(b.reference || b.designation, "fr", { numeric: true }));
}

/** Texte du récapitulatif à coller dans Codial ou à envoyer au magasinier : une pièce par ligne. */
export function texteRecapCommandes(recap: LigneCommande[]): string {
  return recap
    .map((l) => `${l.reference || "(sans référence)"} x ${l.quantite}${l.designation ? ` - ${l.designation}` : ""}${l.fermes.length > 0 ? ` (${l.fermes.join(", ")})` : ""}`)
    .join("\n");
}

// ---------------------------------------------------------------------------------------------
// Recherche de fermes, filtre par secteur, brouillons en attente et validation Codial groupée.
// ---------------------------------------------------------------------------------------------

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

export type BrouillonEnAttente = { /** Équipement, ou cible « ferme:… » d'un brouillon hors robot. */ equipementId: string; date: string; type: TypeIntervention; /** Un envoi a déjà échoué (pas de réseau). */ nonEnvoye: boolean };

/**
 * Un brouillon gardé sur l'appareil compte comme « rapport en attente » dès qu'il contient une vraie saisie
 * (texte ou pièce) ou qu'un envoi a échoué : un formulaire simplement ouvert puis quitté ne compte pas.
 */
export function brouillonEnAttente(equipementId: string, brut: unknown): BrouillonEnAttente | null {
  if (typeof brut !== "object" || brut === null) return null;
  const b = brut as Record<string, unknown>;
  const rempli = (v: unknown) => typeof v === "string" && v.trim() !== "";
  const pieces = Array.isArray(b["pieces"]) ? b["pieces"] : [];
  const avecPiece = pieces.some((p) => typeof p === "object" && p !== null && (rempli((p as Record<string, unknown>)["reference"]) || rempli((p as Record<string, unknown>)["designation"])));
  const nonEnvoye = b["nonEnvoye"] === true;
  const avecPhotos = typeof b["nombrePhotos"] === "number" && b["nombrePhotos"] > 0;
  // Une dictée pas encore transcrite est une vraie saisie, même si le formulaire est vide.
  const avecAudio = typeof b["nombreAudios"] === "number" && b["nombreAudios"] > 0;
  if (!nonEnvoye && !avecPiece && !avecPhotos && !avecAudio && !["probleme", "travaux", "remarques", "aPrevoir", "heures", "minutes", "heureDebut", "heureFin"].some((c) => rempli(b[c]))) return null;
  return { equipementId, date: rempli(b["date"]) ? String(b["date"]) : "", type: b["type"] === "depannage" ? "depannage" : "preventif", nonEnvoye };
}

/**
 * Brouillon « Nouvelle intervention » ouvert depuis la Liste dépannage : dépannage du jour, au nom du technicien connecté,
 * compte-rendu = texte de la ligne. Un ancien brouillon rempli sur la même cible n'est jamais perdu : ses pièces et ses
 * horaires restent, et son texte passe sous celui du dépannage. L'identifiant d'envoi repart de zéro (nouveau rapport).
 */
export function brouillonDepuisDepannage(ancien: unknown, texte: string, jour: string, technicien: string): Record<string, unknown> {
  const garde = brouillonEnAttente("", ancien) ? { ...(ancien as Record<string, unknown>) } : {};
  const chaine = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const avant = [chaine(garde["probleme"]), chaine(garde["travaux"]), chaine(garde["remarques"])].filter(Boolean).join("\n\n");
  const ligne = texte.trim();
  delete garde["nonEnvoye"];
  return { ...garde, type: "depannage", date: jour, technicien, probleme: avant.includes(ligne) ? avant : [ligne, avant].filter(Boolean).join("\n\n"), travaux: "", remarques: "", visite: null, clientPresent: null, demande: "", depuisListe: true };
}

/** Validation Codial groupée : parmi les rapports cochés, ceux encore affichés et pas encore saisis, dans l'ordre de la liste. */
export function aValiderCodial<L extends { i: Pick<Intervention, "id" | "saisiCodial"> }>(coches: readonly string[], lignes: readonly L[]): L[] {
  const choisis = new Set(coches);
  return lignes.filter((l) => choisis.has(l.i.id) && !l.i.saisiCodial);
}

/** Garde-fou de la validation groupée : il faut retaper exactement le nombre de rapports sélectionnés. */
export function confirmationGroupee(saisie: string, nombre: number): boolean {
  return nombre > 0 && saisie.trim() === String(nombre);
}

/** Lignes « Suivi des entretiens et contrôles » du bilan annuel : préventif de la ferme, Optitraite par robot, compresseur. */
export function suiviBilan(
  ferme: Partial<Pick<Ferme, "dernierEntretien" | "prochainEntretien" | "dernierKit" | "prochainKit" | "dernierCompresseur" | "intervalleCompresseur">>,
  stations: readonly Pick<Equipement, "nom" | "dernierOptitraite">[],
  jour: string,
): { libelle: string; dernier: string; prochain: string }[] {
  const date = (d: string | null | undefined, kit?: number | null) => (d ? formatDateCourte(d) + (kit ? ` (kit ${kit})` : "") : "Non renseigné");
  const compresseur = echeanceCompresseur(ferme.dernierCompresseur, ferme.intervalleCompresseur, jour);
  return [
    { libelle: "Maintenance préventive", dernier: date(ferme.dernierEntretien, ferme.dernierKit), prochain: date(ferme.prochainEntretien, ferme.prochainKit) },
    ...stations.map((e) => {
      const o = echeanceOptitraite(e.dernierOptitraite, jour);
      return { libelle: `Contrôle Optitraite - ${e.nom}`, dernier: date(o.dernier), prochain: o.prochain ? date(o.prochain) : "À planifier" };
    }),
    { libelle: "Entretien compresseur", dernier: date(compresseur.dernier), prochain: compresseur.echeance ? date(compresseur.echeance) : "À faire" },
  ];
}

// ---------------------------------------------------------------------------------------------
// Compte-rendu unique, modification par l'auteur, pièces à commander
// ---------------------------------------------------------------------------------------------

/** Mention portée par les interventions importées des anciennes fiches Excel : jamais affichée comme travaux. */
export const MENTION_ARCHIVE_EXCEL = "Historique Excel (déjà saisi dans Codial)";

/**
 * Compte-rendu d'une intervention : le texte principal (`probleme`), et en complément les « travaux » des anciennes
 * interventions saisies en deux champs, seulement s'ils disent autre chose (ni vides, ni identiques, ni la mention d'archive).
 * Un ancien rapport qui n'a que des travaux les montre comme compte-rendu principal.
 */
export function compteRendu(i: Pick<Intervention, "probleme" | "travaux">): { principal: string; complement: string } {
  const principal = i.probleme.trim();
  const travaux = i.travaux.trim();
  const utile = travaux !== "" && travaux !== principal && travaux !== MENTION_ARCHIVE_EXCEL ? travaux : "";
  return principal ? { principal, complement: utile } : { principal: utile, complement: "" };
}

/** Le compte-rendu en un seul texte (formulaire de modification, duplication). */
export function texteCompteRendu(i: Pick<Intervention, "probleme" | "travaux">): string {
  const c = compteRendu(i);
  return [c.principal, c.complement].filter(Boolean).join("\n\n");
}

/** Seul l'auteur d'une intervention peut la modifier ; jamais pendant la consultation d'une concession cliente. */
export function peutModifierIntervention(profil: Pick<Profil, "id" | "inspection">, i: Pick<Intervention, "techId">): boolean {
  return !profil.inspection && Boolean(i.techId) && i.techId === profil.id;
}

/** Pièces « À commander » d'une intervention, prêtes à coller dans Codial ou un mail ; "" s'il n'y en a pas. */
export function textePiecesACommander(i: Pick<Intervention, "pieces">): string {
  return i.pieces
    .filter((p) => p.aRecommander)
    .map((p) => `${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${mentionGarantiePiece(p)}`)
    .join("\n");
}

/** « tous les ans », « tous les 2 ans » : périodicité de l'entretien compresseur (1 an par défaut). */
export function libellePeriodicite(ans: number | null | undefined): string {
  const n = ans && ans >= 1 ? Math.round(ans) : INTERVALLE_COMPRESSEUR_DEFAUT;
  return n === 1 ? "tous les ans" : `tous les ${n} ans`;
}

/** Durée en heures et minutes (« 1 h 35 », « 45 min »), "" si elle n'est pas renseignée. */
export function formatDureeLisible(minutes: number | null | undefined): string {
  return minutes && minutes > 0 ? formatTemps({ type: "depannage", dureeMinutes: minutes }) : "";
}

// ---------------------------------------------------------------------------
// Recherche de pièces (référence ou nom, plusieurs mots) et import du catalogue Codial
// ---------------------------------------------------------------------------

export const RECHERCHE_PIECES_MIN = 2;
export const RECHERCHE_PIECES_MAX = 25;

/** Mots d'une recherche de pièce : sans accents ni majuscules, coupés sur tout ce qui n'est ni lettre ni chiffre (6 au plus). */
export function motsRecherche(texte: string): string[] {
  return [...new Set(sansAccents(texte).split(/[^a-z0-9]+/).filter(Boolean))].slice(0, 6);
}

/** Texte comparable : sans accents, majuscules, espaces, tirets ni ponctuation (« 927-123 45 » se trouve en tapant « 92712 »). */
function compact(texte: string): string {
  return sansAccents(texte).replace(/[^a-z0-9]/g, "");
}

/** La pièce correspond si CHACUN des mots figure dans sa référence, son nom, son code-barres ou ses anciennes références. */
export function pieceCorrespond(p: LigneCatalogue, mots: string[]): boolean {
  if (mots.length === 0) return false;
  const champs = [compact(p.reference), compact(p.designation), compact(p.codeBarres), compact(p.anciennesRefs ?? "")];
  return mots.every((m) => champs.some((c) => c.includes(m)));
}

/**
 * Les meilleures pièces pour une recherche : d'abord celles dont la référence commence par un mot tapé,
 * puis celles dont la référence le contient, puis celles trouvées par le nom ; une seule ligne par référence.
 */
export function classerPieces<T extends LigneCatalogue>(pieces: T[], texte: string, max = RECHERCHE_PIECES_MAX): T[] {
  const mots = motsRecherche(texte);
  const vues = new Set<string>();
  const notees: { p: T; note: number }[] = [];
  for (const p of pieces) {
    if (!pieceCorrespond(p, mots)) continue;
    const cle = normaliserReference(p.reference);
    if (vues.has(cle)) continue;
    vues.add(cle);
    const ref = compact(p.reference);
    const nom = sansAccents(p.designation);
    let note = 3;
    if (mots.some((m) => ref.startsWith(m))) note = 0;
    else if (mots.some((m) => ref.includes(m))) note = 1;
    else if (mots.some((m) => nom.split(/[^a-z0-9]+/).some((mot) => mot.startsWith(m)))) note = 2;
    notees.push({ p, note });
  }
  return notees
    .sort((a, b) => a.note - b.note || a.p.reference.localeCompare(b.p.reference, "fr", { numeric: true }))
    .slice(0, max)
    .map((x) => x.p);
}

const VARIANTES: Record<string, string> = { a: "aàâäÀÂÄ", c: "cçÇ", e: "eéèêëÉÈÊË", i: "iîïÎÏ", o: "oôöÔÖ", u: "uùûüÙÛÜ", y: "yÿ", n: "nñÑ" };

/**
 * Motif de recherche envoyé à la base pour un mot (lettres et chiffres uniquement) : insensible aux accents,
 * et tolérant aux espaces, tirets, points ou barres glissés entre deux caractères d'une référence.
 */
export function motifRecherche(mot: string): string {
  return [...mot.replace(/[^a-z0-9]/g, "")].map((c) => (VARIANTES[c] ? `[${VARIANTES[c]}]` : c)).join("[ ._/-]*");
}

/** Découpe un texte pour mettre en évidence les mots recherchés (sans tenir compte des accents ni des majuscules). */
export function surlignerRecherche(texte: string, mots: string[]): { texte: string; trouve: boolean }[] {
  // Un caractère affiché = un caractère comparé, pour que les positions correspondent.
  const simple = [...texte].map((c) => sansAccents(c)[0] ?? " ");
  const marque: boolean[] = simple.map(() => false);
  const lettres = simple.join("");
  for (const m of mots) {
    for (let n = lettres.indexOf(m); n >= 0; n = lettres.indexOf(m, n + 1)) for (let k = n; k < n + m.length; k++) marque[k] = true;
  }
  const morceaux: { texte: string; trouve: boolean }[] = [];
  [...texte].forEach((c, n) => {
    const dernier = morceaux[morceaux.length - 1];
    const trouve = marque[n] === true;
    if (dernier && dernier.trouve === trouve) dernier.texte += c;
    else morceaux.push({ texte: c, trouve });
  });
  return morceaux;
}

/** Texte tapé dans la recherche, rangé pour « Créer une nouvelle pièce » : surtout des chiffres = référence, sinon nom. */
export function preRemplissagePiece(texte: string): { reference: string; designation: string } {
  const t = texte.trim();
  const chiffres = t.replace(/\D/g, "").length;
  const lettres = t.replace(/[^\p{L}]/gu, "").length;
  return chiffres > 0 && chiffres >= lettres ? { reference: t, designation: "" } : { reference: "", designation: t };
}

/** Lit un CSV en tableau de cellules, séparateur `;` ou `,` détecté sur la première ligne ; lignes vides retirées. */
export function tableauCsv(texte: string): string[][] {
  const propre = texte.replace(/^\uFEFF/, "");
  const premiere = propre.split(/\r?\n/, 1)[0] ?? "";
  const separateur = (premiere.match(/;/g)?.length ?? 0) >= (premiere.match(/,/g)?.length ?? 0) ? ";" : ",";
  return lignesCsv(propre, separateur);
}

const COLONNES_CODIAL = {
  reference: ["reference", "ref", "code", "codearticle", "reffournisseur", "referencefournisseur", "refarticle", "referencearticle", "article", "partref"],
  designation: ["designation", "libelle", "nom", "libellearticle", "designationarticle", "description", "partname"],
} as const;

/** Colonnes « Référence » et « Nom / Désignation » devinées d'après les en-têtes courants d'un export Codial ; -1 si rien ne ressemble. */
export function devinerColonnesCodial(entete: string[]): { reference: number; designation: number } {
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const trouver = (noms: readonly string[]) => {
    for (const nom of noms) {
      const exact = cles.indexOf(nom);
      if (exact >= 0) return exact;
    }
    for (const nom of noms) {
      const debut = cles.findIndex((c) => c.startsWith(nom));
      if (debut >= 0) return debut;
    }
    return -1;
  };
  const reference = trouver(COLONNES_CODIAL.reference);
  const designation = cles.findIndex((c, n) => n !== reference && COLONNES_CODIAL.designation.some((nom) => c === nom || c.startsWith(nom)));
  return { reference, designation };
}

// ---------------------------------------------------------------------------
// Liste dépannage partagée : lignes à cocher, prises par un technicien (couleur par membre)
// ---------------------------------------------------------------------------

export const LONGUEUR_MAX_A_FAIRE = 300;
export type LigneAFaire = {
  id: string;
  contenu: string;
  fait: boolean;
  faitPar: string;
  faitParId: string | null;
  faitLe: string | null;
  creePar: string;
  creeLe: string;
  /** Technicien qui a pris le dépannage (« Je prends ») ; null tant qu'il est libre. */
  prisParId: string | null;
  prisPar: string;
  prisLe: string | null;
  /** Ferme liée au dépannage (reconnue dans le texte ou choisie) ; null ou absente : aucune. */
  fermeId?: string | null;
};

/** En haut ce qui reste à faire (dans l'ordre d'ajout), en dessous ce qui est coché (le dernier coché en premier). */
export function partagerAFaire<L extends Pick<LigneAFaire, "fait" | "faitLe" | "creeLe">>(lignes: L[]): { aFaire: L[]; faites: L[] } {
  return {
    aFaire: lignes.filter((l) => !l.fait).sort((a, b) => a.creeLe.localeCompare(b.creeLe)),
    faites: lignes.filter((l) => l.fait).sort((a, b) => (b.faitLe ?? "").localeCompare(a.faitLe ?? "")),
  };
}

/** Couleurs proposées aux membres ; `sombre` est la variante lisible sur fond sombre. La valeur gardée en base est `hex`. */
export const PALETTE_LISTE = [
  { nom: "Bleu", hex: "#004B93", sombre: "#0088CE" },
  { nom: "Émeraude", hex: "#059669", sombre: "#34D399" },
  { nom: "Ambre", hex: "#D97706", sombre: "#FBBF24" },
  { nom: "Violet", hex: "#7C3AED", sombre: "#A78BFA" },
  { nom: "Corail", hex: "#E11D48", sombre: "#FB7185" },
  { nom: "Teal", hex: "#0D9488", sombre: "#2DD4BF" },
  { nom: "Indigo", hex: "#4F46E5", sombre: "#818CF8" },
  { nom: "Rouge", hex: "#B91C1C", sombre: "#F87171" },
  { nom: "Fuchsia", hex: "#C026D3", sombre: "#E879F9" },
  { nom: "Vert lime", hex: "#65A30D", sombre: "#A3E635" },
  { nom: "Cyan", hex: "#0891B2", sombre: "#22D3EE" },
  { nom: "Marron", hex: "#92400E", sombre: "#D4A373" },
  { nom: "Ardoise", hex: "#475569", sombre: "#94A3B8" },
] as const;
export type TeinteListe = (typeof PALETTE_LISTE)[number];

/** Couleur de la palette (écriture normalisée) ou null : rien d'autre n'est accepté, ni affiché. */
export function couleurListeValide(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  const v = valeur.trim().toUpperCase();
  return PALETTE_LISTE.find((c) => c.hex === v || c.sombre === v)?.hex ?? null;
}

/**
 * Une couleur par membre de l'équipe : celle qu'il a choisie, sinon la première de la palette encore libre
 * (dans l'ordre d'arrivée dans l'équipe) ; la palette recommence quand elle est épuisée.
 */
export function couleursEquipe(membres: readonly { id: string; couleur: string | null }[]): Record<string, string> {
  const resultat: Record<string, string> = {};
  const prises = new Set<string>();
  for (const m of membres) {
    const choisie = couleurListeValide(m.couleur);
    if (choisie) {
      resultat[m.id] = choisie;
      prises.add(choisie);
    }
  }
  let rang = 0;
  for (const m of membres) {
    if (resultat[m.id]) continue;
    const libres = PALETTE_LISTE.filter((c) => !prises.has(c.hex));
    const couleur = (libres[0] ?? PALETTE_LISTE[rang++ % PALETTE_LISTE.length] ?? PALETTE_LISTE[0]).hex;
    resultat[m.id] = couleur;
    prises.add(couleur);
  }
  return resultat;
}

/** Teinte d'un membre ; un compte qui n'est plus dans l'équipe garde une couleur stable, tirée de son identifiant. */
export function teinteDe(id: string | null, couleurs: Readonly<Record<string, string>>): TeinteListe {
  const hex = id ? couleurs[id] : undefined;
  const trouvee = PALETTE_LISTE.find((c) => c.hex === hex);
  if (trouvee) return trouvee;
  let somme = 0;
  for (const c of id ?? "") somme = (somme + c.charCodeAt(0)) % PALETTE_LISTE.length;
  return PALETTE_LISTE[somme] ?? PALETTE_LISTE[0];
}

/** Prénom affiché sur le badge : le premier mot du nom complet. */
export function prenomDe(nomComplet: string): string {
  return nomComplet.trim().split(/\s+/)[0] ?? "";
}

export type ActionPrise = "prendre" | "liberer" | "reprendre";

/** Clic sur un dépannage : libre → je le prends ; le mien → je le libère ; celui d'un collègue → reprise (avec confirmation). */
export function actionPrise(ligne: Pick<LigneAFaire, "prisParId">, moi: string): ActionPrise {
  if (!ligne.prisParId) return "prendre";
  return ligne.prisParId === moi ? "liberer" : "reprendre";
}

/** Techniciens ayant au moins un dépannage pris et pas encore fait, par ordre alphabétique. */
export function preneursListe(lignes: readonly Pick<LigneAFaire, "fait" | "prisParId" | "prisPar">[]): { id: string; nom: string; nombre: number }[] {
  const parId = new Map<string, { id: string; nom: string; nombre: number }>();
  for (const l of lignes) {
    if (l.fait || !l.prisParId) continue;
    const p = parId.get(l.prisParId) ?? { id: l.prisParId, nom: prenomDe(l.prisPar) || "Technicien", nombre: 0 };
    p.nombre++;
    parId.set(l.prisParId, p);
  }
  return [...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

export const FILTRE_TECH = "t:";

/**
 * Ce que montre la liste selon le filtre : « tout » (libres, puis pris regroupés par technicien — les miens d'abord —,
 * puis les faits), « libres » (à prendre), « miens », ou « t:<id> » (un technicien). Les faits ne sont listés qu'en vue « tout ».
 */
export function vueListe<L extends Pick<LigneAFaire, "fait" | "faitLe" | "creeLe" | "prisParId" | "prisPar">>(
  lignes: L[],
  filtre: string,
  moi: string,
): { libres: L[]; groupes: { id: string; nom: string; lignes: L[] }[]; faites: L[] } {
  const { aFaire, faites } = partagerAFaire(lignes);
  const tech = filtre === "miens" ? moi : filtre.startsWith(FILTRE_TECH) ? filtre.slice(FILTRE_TECH.length) : null;
  const groupes = preneursListe(aFaire)
    .filter((p) => filtre !== "libres" && (tech === null || p.id === tech))
    .sort((a, b) => Number(b.id === moi) - Number(a.id === moi))
    .map((p) => ({ id: p.id, nom: p.nom, lignes: aFaire.filter((l) => l.prisParId === p.id) }));
  const tout = filtre === "tout" || (filtre !== "libres" && tech === null);
  return { libres: tout || filtre === "libres" ? aFaire.filter((l) => !l.prisParId) : [], groupes, faites: tout ? faites : [] };
}

// ---------------------------------------------------------------------------
// Liste dépannage : reconnaissance de la ferme dans le texte tapé
// ---------------------------------------------------------------------------

/** Formes juridiques et mots génériques ignorés dans le nom d'une ferme. */
const FORMES_FERME = new Set(["gaec", "earl", "scea", "sas", "sarl", "sasu", "eurl", "scl", "sci", "ei", "ets", "ferme", "exploitation", "elevage", "societe"]);
const LIAISONS_FERME = new Set(["de", "du", "des", "d", "la", "le", "les", "l", "et", "a", "au", "aux", "en", "sur", "chez"]);
/** Mots trop courants dans un dépannage pour désigner à eux seuls une ferme. */
const MOTS_COURANTS = new Set([
  "robot", "porte", "portes", "pompe", "vanne", "lait", "bras", "prise", "haut", "haute", "hautes", "bas", "basse", "grand", "grande", "petit", "petite",
  "route", "cour", "bois", "val", "mont", "pont", "moulin", "manoir", "village", "chemin", "eau", "air", "vache", "vaches", "cable", "capteur", "alarme",
  "alarmes", "camera", "tank", "lavage", "traite", "fuite", "panne", "champ", "champs", "croix", "ville", "lande", "landes", "roche", "fontaine",
]);
const motsDeNom = (texte: string): string[] => sansAccents(texte).split(/[^a-z0-9]+/).filter(Boolean);

export type CleFerme = { id: string; nom: string; /** Nom entier, collé, sans mots génériques. */ cles: string[]; /** Mots distinctifs du nom. */ mots: string[] };

/** Prépare les fermes pour la reconnaissance : « GAEC DE LA VESQUERIE » se reconnaît à « la vesquerie » ou « vesquerie ». */
export function clesFermes(fermes: readonly Pick<Ferme, "id" | "nom">[]): CleFerme[] {
  return fermes.map((f) => {
    const mots = motsDeNom(f.nom).filter((m) => !FORMES_FERME.has(m));
    const debut = mots.findIndex((m) => !["de", "du", "des", "d"].includes(m));
    const distinctifs = mots.filter((m) => !LIAISONS_FERME.has(m));
    const cles = [...new Set([mots.slice(Math.max(0, debut)).join(""), distinctifs.join("")])].filter((c) => c.length >= 3 && !MOTS_COURANTS.has(c));
    return { id: f.id, nom: f.nom, cles, mots: distinctifs.length > 1 ? distinctifs.filter((m) => m.length >= 4 && !MOTS_COURANTS.has(m) && !/^\d+$/.test(m)) : [] };
  });
}

export type FermeDetectee = { id: string; nom: string; /** Seule en tête : elle peut être liée sans rien demander. */ sure: boolean };

/**
 * Fermes reconnues dans un texte libre, les plus probables d'abord (3 au plus). Le nom entier (« haut manoir »,
 * « Lebreton » pour « LE BRETON ») l'emporte toujours sur un simple mot du nom (« Morel » pour « MOREL SIMON »).
 * Sans tenir compte des majuscules, des accents ni des mots génériques (GAEC, EARL, de la, du, des…).
 */
export function detecterFermes(texte: string, cles: readonly CleFerme[], max = 3): FermeDetectee[] {
  const mots = motsDeNom(texte);
  if (mots.length === 0) return [];
  const suites = new Set<string>();
  for (let i = 0; i < mots.length; i++) for (let j = i; j < Math.min(mots.length, i + 6); j++) suites.add(mots.slice(i, j + 1).join(""));
  const presents = new Set(mots);
  const notes = cles
    .map((c) => {
      const entier = Math.max(0, ...c.cles.filter((k) => suites.has(k)).map((k) => k.length));
      return { c, note: entier > 0 ? 1000 + entier : c.mots.filter((m) => presents.has(m)).length };
    })
    .filter((n) => n.note > 0)
    .sort((a, b) => b.note - a.note || a.c.nom.localeCompare(b.c.nom, "fr"));
  const meilleure = notes[0]?.note ?? 0;
  const enTete = notes.filter((n) => n.note === meilleure).length;
  return (meilleure >= 1000 ? notes.filter((n) => n.note >= 1000) : notes).slice(0, max).map((n, rang) => ({ id: n.c.id, nom: n.c.nom, sure: rang === 0 && enTete === 1 }));
}

/** La ferme à lier d'office : celle qui est seule en tête, sinon aucune (jamais bloquant). */
export function fermeReconnue(detectees: readonly FermeDetectee[]): FermeDetectee | null {
  const premiere = detectees[0];
  return premiere?.sure ? premiere : null;
}

// ---------------------------------------------------------------------------
// Liste dépannage : « Ma tournée » GPS de mes dépannages en cours
// ---------------------------------------------------------------------------

type FermeTournee = Pick<Ferme, "id" | "nom" | "commune" | "adresse">;
export type EtapeTournee = { ferme: FermeTournee; /** Nombre de mes dépannages dans cette ferme. */ depannages: number };
export type Tournee = { etapes: EtapeTournee[]; /** Mes dépannages sans ferme liée. */ sansFerme: number; /** Fermes de mes dépannages sans adresse pour le GPS. */ sansAdresse: FermeTournee[] };

/** Google Maps accepte une destination et 9 étapes intermédiaires. */
export const ARRETS_MAX_TOURNEE = 10;

/** Mes dépannages pris et pas encore faits, regroupés par ferme (une étape par ferme), dans l'ordre de la liste. */
export function tourneeDe(lignes: readonly Pick<LigneAFaire, "fait" | "prisParId" | "fermeId" | "creeLe">[], moi: string, fermes: readonly FermeTournee[]): Tournee {
  const parId = new Map(fermes.map((f) => [f.id, f]));
  const etapes = new Map<string, EtapeTournee>();
  const sansAdresse = new Map<string, FermeTournee>();
  let sansFerme = 0;
  for (const l of [...lignes].sort((a, b) => a.creeLe.localeCompare(b.creeLe))) {
    if (l.fait || l.prisParId !== moi) continue;
    const ferme = l.fermeId ? parId.get(l.fermeId) : undefined;
    if (!ferme) sansFerme++;
    else if (!ferme.adresse.trim()) sansAdresse.set(ferme.id, ferme);
    else etapes.set(ferme.id, { ferme, depannages: (etapes.get(ferme.id)?.depannages ?? 0) + 1 });
  }
  return { etapes: [...etapes.values()], sansFerme, sansAdresse: [...sansAdresse.values()] };
}

/** Applique l'ordre choisi dans la fenêtre ; une étape apparue entre-temps se place à la fin. */
export function ordonnerTournee(etapes: readonly EtapeTournee[], ordre: readonly string[]): EtapeTournee[] {
  const rang = (id: string) => (ordre.includes(id) ? ordre.indexOf(id) : ordre.length);
  return etapes.map((e, n) => ({ e, n })).sort((a, b) => rang(a.e.ferme.id) - rang(b.e.ferme.id) || a.n - b.n).map((x) => x.e);
}

/**
 * Itinéraire Google Maps depuis la position du téléphone : la dernière adresse est la destination, les autres
 * les étapes. Au-delà de 10 arrêts, seuls les 10 premiers sont envoyés. null sans adresse.
 */
export function lienTournee(destinations: readonly string[]): string | null {
  const arrets = destinations.map((d) => d.trim()).filter(Boolean).slice(0, ARRETS_MAX_TOURNEE);
  const derniere = arrets[arrets.length - 1];
  if (!derniere) return null;
  const etapes = arrets.slice(0, -1);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(derniere)}${etapes.length ? `&waypoints=${etapes.map(encodeURIComponent).join("%7C")}` : ""}&travelmode=driving`;
}

// ---------------------------------------------------------------------------
// Barre de navigation basse, réglable par chaque utilisateur
// ---------------------------------------------------------------------------

/** Tous les onglets qu'on peut placer dans la barre du bas ; `court` sert quand la barre est très remplie. */
export const ONGLETS_BARRE = [
  { id: "fermes", label: "Fermes", court: "Fermes" },
  { id: "preventifs", label: "Préventifs", court: "Prévent." },
  { id: "a-faire", label: "Liste dépannage", court: "Dépannage" },
  { id: "assistant", label: "IA Dépannage", court: "IA" },
  { id: "a-redonner", label: "Pièces à redonner", court: "À redonner" },
  { id: "stock-camion", label: "Stock camion", court: "Stock" },
  { id: "chronologie", label: "Chronologie", court: "Chrono." },
  { id: "messages", label: "Messages", court: "Messages" },
  { id: "agenda", label: "Agenda", court: "Agenda" },
  { id: "astreinte", label: "Astreinte", court: "Astreinte" },
  { id: "optitraite", label: "Optitraite", court: "Optitr." },
  { id: "compresseurs", label: "Compresseurs", court: "Compr." },
  { id: "pieces", label: "Pièces", court: "Pièces" },
  { id: "secretariat", label: "Secrétariat", court: "Secrét." },
  { id: "stats", label: "Stats", court: "Stats" },
] as const;
export type OngletBarre = (typeof ONGLETS_BARRE)[number]["id"];
export type ReglageBarre = { onglets: OngletBarre[]; plus: boolean };
export const BARRE_MIN = 3;
export const BARRE_MAX = 6;

type CompteBarre = Pick<Profil, "role" | "superAdmin"> & { nomComplet?: string | undefined; valeurPieces?: boolean | undefined };

/** Onglets que ce compte a le droit d'ouvrir : Secrétariat et Stats suivent les mêmes règles que le menu. */
export function ongletsAutorises(p: CompteBarre, menu?: readonly string[]): OngletBarre[] {
  const droits = ONGLETS_BARRE.map((o) => o.id).filter((id) => (id !== "secretariat" || voitSecretariat(p)) && (id !== "stats" || voitStats(p)));
  // Sans réglage du menu connu : les onglets masqués d'origine (Stock camion) ne sont pas proposés.
  if (!menu) return droits.filter((id) => !MENU_MASQUES_DEFAUT.includes(id));
  // Avec « Mes onglets & menu » : seuls les onglets affichés, dans l'ordre choisi ; « Pièces » (catalogue des Paramètres) reste proposé.
  const rang = (id: OngletBarre) => (id === "pieces" ? menu.length : menu.indexOf(id));
  return droits.filter((id) => id === "pieces" || menu.includes(id)).sort((a, b) => rang(a) - rang(b));
}

/** Disposition d'origine : Fermes, Préventifs, +, Chronologie, Messages (Secrétariat à la place des Préventifs pour la secrétaire). */
export function barreParDefaut(p: CompteBarre): ReglageBarre {
  const secretaire = p.role === "secretaire" && !p.superAdmin;
  return { onglets: ["fermes", secretaire ? "secretariat" : "preventifs", "chronologie", "messages"], plus: true };
}

/**
 * Réglage réellement affiché : ce qui est gardé sur l'appareil, filtré par les droits du compte, sans doublon,
 * ramené entre 3 et 6 onglets (complété par la disposition d'origine s'il en manque).
 */
export function reglageBarre(brut: unknown, p: CompteBarre, menu?: readonly string[]): ReglageBarre {
  const defaut = barreParDefaut(p);
  const r = typeof brut === "object" && brut !== null ? (brut as Record<string, unknown>) : null;
  const autorises = ongletsAutorises(p, menu);
  const voulus: unknown[] = r ? (Array.isArray(r["onglets"]) ? r["onglets"] : []) : defaut.onglets;
  const onglets = [...new Set(voulus.filter((id): id is OngletBarre => autorises.includes(id as OngletBarre)))].slice(0, BARRE_MAX);
  // Un onglet masqué dans « Mes onglets & menu » ne revient jamais par ce complément.
  for (const id of [...defaut.onglets, ...autorises]) {
    if (onglets.length >= BARRE_MIN) break;
    if (!onglets.includes(id) && autorises.includes(id)) onglets.push(id);
  }
  return { onglets, plus: r ? r["plus"] !== false : defaut.plus };
}

/** Ajoute ou retire un onglet ; sans effet si cela ferait passer sous 3 ou au-dessus de 6. */
export function basculerOngletBarre(onglets: OngletBarre[], id: OngletBarre): OngletBarre[] {
  if (onglets.includes(id)) return onglets.length > BARRE_MIN ? onglets.filter((o) => o !== id) : onglets;
  return onglets.length < BARRE_MAX ? [...onglets, id] : onglets;
}

/** Déplace un onglet d'un cran vers la gauche (-1, « Monter ») ou la droite (+1, « Descendre »). */
export function deplacerOngletBarre(onglets: OngletBarre[], id: OngletBarre, sens: -1 | 1): OngletBarre[] {
  const i = onglets.indexOf(id);
  const j = i + sens;
  if (i < 0 || j < 0 || j >= onglets.length) return onglets;
  const copie = [...onglets];
  [copie[i], copie[j]] = [copie[j] as OngletBarre, copie[i] as OngletBarre];
  return copie;
}

/** Le « + » se place au milieu : nombre d'onglets à sa gauche. */
export function positionPlus(nombre: number): number {
  return Math.ceil(nombre / 2);
}

// ---------------------------------------------------------------------------
// « Mes onglets & menu » : onglets affichés et leur ordre, par utilisateur (profiles.nav_preferences)
// ---------------------------------------------------------------------------

/** Tous les onglets du menu, dans l'ordre d'origine. */
export const ONGLETS_MENU = [
  { id: "fermes", label: "Fermes" },
  { id: "preventifs", label: "Préventifs" },
  { id: "a-faire", label: "Liste dépannage" },
  { id: "assistant", label: "IA Dépannage" },
  { id: "a-redonner", label: "Pièces à redonner" },
  { id: "stock-camion", label: "Pièces reçues / Stock camion" },
  { id: "compresseurs", label: "Compresseurs" },
  { id: "optitraite", label: "Optitraite" },
  { id: "chronologie", label: "Chronologie" },
  { id: "agenda", label: "Agenda" },
  { id: "astreinte", label: "Astreinte" },
  { id: "messages", label: "Messages" },
  { id: "secretariat", label: "Secrétariat" },
  { id: "stats", label: "Stats" },
  { id: "parametres", label: "Paramètres" },
  { id: "super-admin", label: "Super-Admin" },
] as const;
export type OngletMenu = (typeof ONGLETS_MENU)[number]["id"];
/** Jamais masquables : sans eux, on ne pourrait plus revenir régler le menu. */
const MENU_VERROUILLES: readonly string[] = ["parametres", "super-admin"];
/** Masqués tant que l'utilisateur ne les active pas lui-même dans Paramètres. */
export const MENU_MASQUES_DEFAUT: readonly string[] = [];

/** Ordre d'origine du menu d'un compte secrétariat ; ses autres onglets suivent, dans l'ordre habituel. */
const MENU_SECRETARIAT: readonly OngletMenu[] = ["fermes", "secretariat", "preventifs", "compresseurs", "optitraite", "chronologie", "messages"];

/** Ce qui est gardé en base : l'ordre choisi, les onglets masqués, et les onglets « masqués d'origine » activés. */
export type NavPreferences = { ordre: string[]; masques: string[]; actifs: string[] };
export type LigneMenu = { id: OngletMenu; label: string; visible: boolean; verrouille: boolean };

/** Onglets que ce compte a le droit d'ouvrir, dans l'ordre d'origine (son espace en tête pour la secrétaire). */
export function menuAutorise(p: CompteBarre): OngletMenu[] {
  const ids = ONGLETS_MENU.map((o) => o.id).filter((id) => (id !== "secretariat" || voitSecretariat(p)) && (id !== "stats" || voitStats(p)) && (id !== "super-admin" || p.superAdmin));
  const secretaire = p.role === "secretaire" && !p.superAdmin;
  return secretaire ? [...MENU_SECRETARIAT.filter((id) => ids.includes(id)), ...ids.filter((id) => !MENU_SECRETARIAT.includes(id))] : ids;
}

/**
 * Barre du PC : nombre d'onglets (dans l'ordre) qui tiennent sur une ligne. S'ils ne tiennent pas tous, la place du
 * bouton « Plus » est réservée et les suivants passent dans son menu déroulant.
 */
export function ongletsQuiTiennent(largeurs: readonly number[], largeurPlus: number, disponible: number, ecart = 0): number {
  const total = (n: number) => largeurs.slice(0, n).reduce((somme, l) => somme + l, 0) + Math.max(0, n - 1) * ecart;
  if (total(largeurs.length) <= disponible) return largeurs.length;
  let n = largeurs.length - 1;
  while (n > 0 && total(n) + ecart + largeurPlus > disponible) n--;
  return n;
}

/** Lit ce qui vient de la base ou de l'appareil ; null : aucun réglage (menu d'origine). */
export function lireNavPreferences(brut: unknown): NavPreferences | null {
  if (typeof brut !== "object" || brut === null) return null;
  const r = brut as Record<string, unknown>;
  const liste = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 40))].slice(0, 40) : []);
  const lu = { ordre: liste(r["ordre"]), masques: liste(r["masques"]), actifs: liste(r["actifs"]) };
  return lu.ordre.length + lu.masques.length + lu.actifs.length === 0 ? null : lu;
}

/**
 * Menu réellement affiché : l'ordre choisi limité aux droits du compte ; un onglet apparu depuis (nouveauté, nouveau
 * rôle) prend sa place d'origine ; Paramètres et Super-Admin restent toujours visibles.
 */
export function reglageMenu(brut: unknown, p: CompteBarre): LigneMenu[] {
  const autorises = menuAutorise(p);
  const prefs = lireNavPreferences(brut);
  const ordre = (prefs?.ordre ?? []).filter((id): id is OngletMenu => autorises.includes(id as OngletMenu));
  autorises.forEach((id, i) => {
    if (ordre.includes(id)) return;
    const avant = autorises.slice(0, i).reverse().find((a) => ordre.includes(a));
    ordre.splice(avant ? ordre.indexOf(avant) + 1 : 0, 0, id);
  });
  return ordre.map((id) => {
    const verrouille = MENU_VERROUILLES.includes(id);
    const visible = verrouille || (MENU_MASQUES_DEFAUT.includes(id) ? prefs?.actifs.includes(id) === true : !prefs?.masques.includes(id));
    return { id, label: ONGLETS_MENU.find((o) => o.id === id)?.label ?? id, visible, verrouille };
  });
}

/** Onglets affichés, dans l'ordre. */
export function menuVisible(lignes: readonly LigneMenu[]): OngletMenu[] {
  return lignes.filter((l) => l.visible).map((l) => l.id);
}

/** Affiche ou masque un onglet ; sans effet sur un onglet essentiel. */
export function basculerMenu(lignes: readonly LigneMenu[], id: OngletMenu): LigneMenu[] {
  return lignes.map((l) => (l.id === id && !l.verrouille ? { ...l, visible: !l.visible } : l));
}

/** Monte (-1) ou descend (+1) un onglet d'un cran. */
export function deplacerMenu(lignes: readonly LigneMenu[], id: OngletMenu, sens: -1 | 1): LigneMenu[] {
  const i = lignes.findIndex((l) => l.id === id);
  const j = i + sens;
  const a = lignes[i];
  const b = lignes[j];
  if (!a || !b) return [...lignes];
  const copie = [...lignes];
  copie[i] = b;
  copie[j] = a;
  return copie;
}

/** Ce qu'il faut garder pour retrouver ce menu ; null quand c'est exactement le menu d'origine du compte. */
export function navPreferencesDe(lignes: readonly LigneMenu[], p: CompteBarre): NavPreferences | null {
  const defaut = reglageMenu(null, p);
  if (lignes.length === defaut.length && lignes.every((l, i) => l.id === defaut[i]?.id && l.visible === defaut[i]?.visible)) return null;
  return {
    ordre: lignes.map((l) => l.id),
    masques: lignes.filter((l) => !l.visible && !MENU_MASQUES_DEFAUT.includes(l.id)).map((l) => l.id),
    actifs: lignes.filter((l) => l.visible && MENU_MASQUES_DEFAUT.includes(l.id)).map((l) => l.id),
  };
}

// ---------------------------------------------------------------------------
// « Tant que tu y es » : rappels « À prévoir à la prochaine visite » des robots d'une ferme, et échéances en retard
// ---------------------------------------------------------------------------

/** Un préventif dû dans moins de 15 jours est signalé avec ceux en retard. */
export const JOURS_ALERTE_PREVENTIF = 15;

export type RappelRobot = { id: string; equipementId: string; robot: string; description: string };
export type EcheanceFerme = { type: "preventif" | "compresseur" | "optitraite"; libelle: string };
export type TantQueTuYEs = { rappels: RappelRobot[]; echeances: EcheanceFerme[] };

/**
 * Ce qu'il y a à faire en passant sur une ferme : les rappels ouverts de ses robots (dans l'ordre des robots),
 * uniquement. Préventif, compresseur et Optitraite se planifient séparément.
 * Rien n'est recopié : la lecture se fait toujours sur les rappels en cours.
 */
export function tantQueTuYEs(
  ferme: Pick<Ferme, "id"> & Partial<Pick<Ferme, "prochainEntretien" | "dernierCompresseur" | "intervalleCompresseur">>,
  equipements: readonly (Pick<Equipement, "id" | "fermeId" | "nom"> & Partial<Pick<Equipement, "categorie" | "dernierOptitraite">>)[],
  rappels: readonly Rappel[],
  _jour: string,
): TantQueTuYEs {
  const robots = equipements.filter((e) => e.fermeId === ferme.id);
  const ouverts: RappelRobot[] = robots.flatMap((e) =>
    rappels.filter((r) => r.equipementId === e.id && r.description.trim()).map((r) => ({ id: r.id, equipementId: e.id, robot: e.nom, description: r.description.trim() })),
  );
  return { rappels: ouverts, echeances: [] };
}

/** Aperçu pendant la frappe : « 1 rappel prochaine visite sur VMS 1 » ; vide sans rappel. */
export function resumeRappels(rappels: readonly RappelRobot[]): string {
  if (rappels.length === 0) return "";
  const robots = [...new Set(rappels.map((r) => r.robot))];
  return `${rappels.length} rappel${rappels.length > 1 ? "s" : ""} prochaine visite sur ${robots.join(", ")}`;
}

/** Ligne ajoutée au compte-rendu quand un rappel est coché « Fait lors de cette visite ». */
export function ligneRappelFait(r: Pick<RappelRobot, "robot" | "description">): string {
  return `${r.robot} : ${r.description.replace(/\s+/g, " ").trim()} — fait.`;
}

const lignesDe = (texte: string) => texte.split("\n").map((l) => l.trim());

/** Ajoute la ligne à la fin du compte-rendu, sauf si elle y est déjà. */
export function avecLigne(texte: string, ligne: string): string {
  if (lignesDe(texte).includes(ligne.trim())) return texte;
  const avant = texte.trimEnd();
  return avant ? `${avant}\n${ligne.trim()}` : ligne.trim();
}

/** Retire la ligne du compte-rendu (case décochée) ; le reste du texte n'est pas touché. */
export function sansLigne(texte: string, ligne: string): string {
  if (!lignesDe(texte).includes(ligne.trim())) return texte;
  return texte
    .split("\n")
    .filter((l) => l.trim() !== ligne.trim())
    .join("\n")
    .trimEnd();
}

/** Rappels à clôturer une fois l'intervention enregistrée : ceux cochés qui sont encore ouverts sur la ferme. */
export function rappelsAClore(coches: readonly string[], ouverts: readonly Pick<RappelRobot, "id">[]): string[] {
  const encore = new Set(ouverts.map((r) => r.id));
  return [...new Set(coches)].filter((id) => encore.has(id));
}

// ---------------------------------------------------------------------------
// Enregistrement d'une intervention : ce que la création en base reçoit
// ---------------------------------------------------------------------------

/** `aPrevoir` : texte "À prévoir à la prochaine visite", "" s'il n'y en a pas. */
export type SaisieIntervention = Omit<Intervention, "id" | "saisiCodial"> & {
  aPrevoir: string;
  /** Motif court porté sur la feuille d'astreinte (intervention en astreinte uniquement). */
  motifAstreinte: string;
  /** Identifiant d'envoi du brouillon : rejouer le même envoi ne crée jamais de doublon. */
  demande: string;
  /** Pièces empruntées à un collègue (voir `empruntsDe`) : notées dans « Pièces à redonner » après l'enregistrement. */
  emprunts?: Emprunt[];
};

/**
 * Lignes de la feuille d'astreinte telles que la base les attend, une par portion (voir `segmentsAstreinte`).
 * Seule conversion pour la création, la modification complète et la correction des horaires.
 */
export function lignesFeuilleAstreinte(date: string, debut: string | null | undefined, fin: string | null | undefined, dureeMinutes: number | null) {
  return segmentsAstreinte(date, debut, fin, dureeMinutes).map((s) => ({ entry_date: s.date, start_time: s.debut, end_time: s.fin, duration_minutes: s.minutes, period_type: s.periode }));
}

/**
 * Arguments de la création en base (`creer_intervention_astreinte`) : l'intervention, ses pièces, ses photos, son
 * éventuel rappel et ses lignes d'astreinte y sont enregistrés ensemble, tout ou rien.
 */
export function argumentsCreation(i: SaisieIntervention) {
  // Astreinte : seule la partie hors 8h–17h d'un jour de semaine est portée sur la feuille (une ligne par portion).
  const lignes = i.astreinte
    ? lignesFeuilleAstreinte(i.date, i.heureDebut, i.heureFin, i.dureeMinutes)
    : [];
  // La réponse « client présent » voyage en dernière ligne du compte-rendu (aucun champ pour elle en base).
  const compteRendu = avecPresenceClient(i.probleme, i.clientPresent);
  return {
    p_request_id: i.demande,
    p_equipement_id: i.equipementId,
    p_date: i.date,
    p_type: i.type,
    p_tech_name: i.technicien,
    p_duration_minutes: i.dureeMinutes ?? 0,
    p_problem_description: compteRendu,
    // La base vide le compte-rendu d'un préventif à la création : il voyage dans les travaux, puis est rangé à sa place juste après.
    p_work_done: i.travaux || (i.type === "preventif" ? compteRendu : ""),
    p_maintenance_remarks: i.remarques,
    p_parts: i.pieces.map((p) => ({ part_ref: p.reference, part_name: p.designation, quantity: p.quantite, to_reorder: p.aRecommander })),
    // Ignoré par la base pour un dépannage ; un préventif hors robot n'entre dans aucun cycle de visites.
    p_visit_number: i.numeroVisite ?? (i.equipementId ? 1 : null),
    p_photo_urls: i.photos,
    // Un rappel « à prévoir » s'épingle sur un équipement : aucun pour une intervention hors robot.
    p_followup: i.equipementId ? i.aPrevoir.trim() : "",
    p_is_on_call: i.astreinte,
    p_start_time: i.heureDebut ?? "",
    p_end_time: i.heureFin ?? "",
    p_on_call_entries: lignes,
    p_on_call_reason: i.motifAstreinte.trim(),
  };
}

/**
 * Résultats d'une recherche de pièces : ceux du catalogue gardé sur l'appareil et ceux de la base, classés ENSEMBLE
 * par la même règle. Une pièce affichée tout de suite ne disparaît donc pas à l'arrivée de la réponse de la base,
 * qui ne peut qu'en ajouter (catalogue de l'appareil pas encore à jour).
 */
export function fusionnerRecherche<T extends LigneCatalogue>(local: readonly T[], serveur: readonly T[], texte: string): T[] {
  return classerPieces([...local, ...serveur], texte);
}

// ---------------------------------------------------------------------------
// Application GPS préférée
// ---------------------------------------------------------------------------

export const APPLIS_GPS = [
  { id: "google", nom: "Google Maps" },
  { id: "waze", nom: "Waze" },
  { id: "plans", nom: "Plans (iPhone)" },
] as const;
export type AppliGps = (typeof APPLIS_GPS)[number]["id"];

/** Le choix gardé sur l'appareil, ou null s'il n'a pas encore été fait (ou s'il est illisible). */
export function appliGps(brut: unknown): AppliGps | null {
  return APPLIS_GPS.find((a) => a.id === brut)?.id ?? null;
}
export const nomAppliGps = (appli: AppliGps): string => APPLIS_GPS.find((a) => a.id === appli)?.nom ?? "";

/** Itinéraire vers la ferme dans l'application choisie. */
export function lienGps(appli: AppliGps, f: Pick<Ferme, "nom" | "commune" | "adresse">): string {
  return appli === "waze" ? lienWaze(f) : appli === "plans" ? lienPlans(f) : lienGoogleMaps(f);
}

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
// Pièces empruntées à un collègue : « Pièces à redonner » (strictement interne à l'équipe)
// ---------------------------------------------------------------------------

/** Une pièce empruntée sur une intervention : quantité totale de cette référence prêtée par ce collègue. */
export type Emprunt = { reference: string; designation: string; quantite: number; preteurId: string };

const cleEmprunt = (reference: string, preteurId: string | null) => `${normaliserReference(reference)}|${preteurId ?? ""}`;

/** Emprunts d'une intervention : une ligne par référence et par prêteur (les lignes d'une même pièce sur plusieurs robots s'additionnent). */
export function empruntsDe(pieces: readonly Piece[]): Emprunt[] {
  const parCle = new Map<string, Emprunt>();
  for (const p of pieces) {
    const reference = p.reference.trim();
    if (!reference || !p.empruntA?.id) continue;
    const cle = cleEmprunt(reference, p.empruntA.id);
    const quantite = Math.max(1, Math.round(p.quantite) || 1);
    const deja = parCle.get(cle);
    if (deja) deja.quantite += quantite;
    else parCle.set(cle, { reference, designation: p.designation.trim(), quantite, preteurId: p.empruntA.id });
  }
  return [...parCle.values()];
}

export type LigneEmprunt = { id: string; reference: string; designation: string; quantite: number; preteurId: string | null; rendue: boolean };

/**
 * Ce qu'il faut écrire pour que les lignes « à redonner » d'une intervention suivent ses pièces, sans doublon :
 * une ligne en attente par référence et par prêteur. Une pièce déjà redonnée n'est jamais recréée ni touchée.
 */
export function planEmprunts(existantes: readonly LigneEmprunt[], voulus: readonly Emprunt[]): { ajouter: Emprunt[]; modifier: { id: string; quantite: number; designation: string }[]; retirer: string[] } {
  const gardees = new Set<string>();
  const ajouter: Emprunt[] = [];
  const modifier: { id: string; quantite: number; designation: string }[] = [];
  for (const v of voulus) {
    const cle = cleEmprunt(v.reference, v.preteurId);
    const memes = existantes.filter((e) => cleEmprunt(e.reference, e.preteurId) === cle);
    const attente = memes.find((e) => !e.rendue && !gardees.has(e.id));
    if (attente) {
      gardees.add(attente.id);
      if (attente.quantite !== v.quantite || attente.designation !== (v.designation || v.reference)) modifier.push({ id: attente.id, quantite: v.quantite, designation: v.designation || v.reference });
    } else if (!memes.some((e) => e.rendue)) ajouter.push(v);
  }
  return { ajouter, modifier, retirer: existantes.filter((e) => !e.rendue && !gardees.has(e.id)).map((e) => e.id) };
}

export type PieceARedonner = {
  id: string;
  /** Celui qui a emprunté, donc qui doit redonner. */
  emprunteurId: string | null;
  emprunteur: string;
  /** Celui qui a prêté, donc à qui la pièce revient. */
  preteurId: string | null;
  preteur: string;
  reference: string;
  designation: string;
  quantite: number;
  rendue: boolean;
  creeLe: string;
  rendueLe: string | null;
  interventionId: string | null;
  /** Ferme de l'intervention liée ; "" pour un ajout manuel. */
  fermeNom: string;
};

export type FiltreARedonner = "tout" | "je-dois" | "on-me-doit";

/** « Je dois redonner » : ce que j'ai emprunté ; « On me doit » : ce que j'ai prêté. */
export function filtrerARedonner<L extends Pick<PieceARedonner, "emprunteurId" | "preteurId">>(lignes: readonly L[], filtre: FiltreARedonner, moi: string): L[] {
  if (filtre === "je-dois") return lignes.filter((l) => l.emprunteurId === moi);
  if (filtre === "on-me-doit") return lignes.filter((l) => l.preteurId === moi);
  return [...lignes];
}

/** Pastille du menu : nombre de pièces en attente que ce compte doit redonner. */
export function nombreARedonner(lignes: readonly Pick<PieceARedonner, "emprunteurId" | "rendue">[], moi: string): number {
  return lignes.filter((l) => !l.rendue && l.emprunteurId === moi).length;
}

/** « 2 × [92745101] Électrovanne » ; sans référence (ajout manuel en texte libre) : « 2 × Électrovanne ». */
export function libellePieceARedonner(l: Pick<PieceARedonner, "quantite" | "reference" | "designation">): string {
  const nom = l.designation.trim() && l.designation.trim() !== l.reference.trim() ? ` ${l.designation.trim()}` : "";
  return l.reference.trim() ? `${l.quantite} × [${l.reference.trim()}]${nom}` : `${l.quantite} × ${l.designation.trim()}`;
}

/** Question de la deuxième étape, avant de valider une restitution. */
export function phraseRestitution(l: Pick<PieceARedonner, "emprunteur" | "preteur" | "quantite" | "reference" | "designation">): string {
  return `${prenomDe(l.emprunteur) || "Le technicien"} a bien redonné ${l.quantite} × ${l.designation.trim() || l.reference.trim()} à ${prenomDe(l.preteur) || "son collègue"} ?`;
}

/** Collègues proposés comme prêteurs : jamais soi-même, les techniciens d'abord, puis le reste de l'équipe. */
export function colleguesPret<M extends { id: string; role: Role | null }>(equipe: readonly M[], moi: string): M[] {
  const autres = equipe.filter((m) => m.id !== moi);
  return [...autres.filter((m) => m.role === "tech"), ...autres.filter((m) => m.role !== "tech")];
}

/** Modification d'une intervention : repose sur ses pièces les emprunts encore en attente (même référence). */
export function avecEmprunts(pieces: readonly Piece[], lignes: readonly Pick<PieceARedonner, "reference" | "preteurId" | "preteur" | "rendue">[]): Piece[] {
  const parRef = new Map<string, PreteurPiece>();
  for (const l of lignes) if (!l.rendue && l.preteurId && l.reference.trim()) parRef.set(normaliserReference(l.reference), { id: l.preteurId, nom: l.preteur });
  return pieces.map((p) => {
    const preteur = parRef.get(normaliserReference(p.reference));
    return preteur ? { ...p, empruntA: preteur } : { ...p };
  });
}

// ---------------------------------------------------------------------------
// Rapport déjà saisi dans Codial : changements d'identité à signaler au secrétariat
// ---------------------------------------------------------------------------

export type IdentiteRapport = { date: string; type: string; equipementIds: readonly string[]; /** Précision « Autre (hors robot) » enregistrée ; null : non coché. */ autre: string | null; astreinte: boolean };

/** La date, les robots, le type ou le statut astreinte ont-ils changé ? (le texte, les pièces et les heures sont comparés à part). */
export function identiteRapportChangee(avant: IdentiteRapport, apres: IdentiteRapport): boolean {
  const robots = (r: IdentiteRapport) => [...r.equipementIds].sort().join();
  return avant.date !== apres.date || avant.type !== apres.type || avant.astreinte !== apres.astreinte || robots(avant) !== robots(apres) || (avant.autre ?? "").trim() !== (apres.autre ?? "").trim();
}

// ---------------------------------------------------------------------------
// Préventifs : une campagne par ferme, et échéance recalculée après correction ou suppression
// ---------------------------------------------------------------------------

/** Deux préventifs d'une même ferme à moins de 30 jours appartiennent à la même campagne (robots faits à des jours différents). */
export const JOURS_CAMPAGNE_PREVENTIVE = 30;

export function memeCampagnePreventive(dernier: string | null | undefined, date: string): boolean {
  return Boolean(dernier) && Math.abs(joursEntre(dernier as string, date)) <= JOURS_CAMPAGNE_PREVENTIVE;
}

/** Kit déjà enregistré pour la campagne en cours à cette date : les autres robots de la ferme reprennent le même. */
export function kitDeCampagne(ferme: { dernierEntretien: string | null; dernierKit: number | null }, date: string): number | null {
  return memeCampagnePreventive(ferme.dernierEntretien, date) ? kitValide(ferme.dernierKit) : null;
}

/** Ce qu'un nouveau rapport préventif écrit sur la ferme ; null : rien. Dans la même campagne, seules les dates avancent. */
export function suiviNouveauPreventif(ferme: { dernierEntretien: string | null; dernierKit: number | null }, date: string, kit: number | null): SaisieSuivi | null {
  if (!entretienPlusRecent(ferme.dernierEntretien, date)) return null;
  if (kitDeCampagne(ferme, date) === null) return suiviApresEntretien(date, kit);
  return date === ferme.dernierEntretien ? null : { dernierEntretien: date, prochainEntretien: ajouterMois(date, INTERVALLE_PREVENTIF_MOIS) };
}

export type EtatRapportPreventif = { type: TypeIntervention; date: string; kit: number | null };

/**
 * Suivi de la ferme après la correction (`apres`) ou la suppression (`apres` null) d'un rapport ; null : rien à changer.
 * `restants` : les rapports préventifs encore en base pour cette ferme (le rapport corrigé compris). Une échéance qui ne
 * venait pas de ce rapport (saisie à la main, plus récente) n'est pas touchée.
 */
export function recalculPreventif(
  ferme: { dernierEntretien: string | null; dernierKit: number | null },
  avant: EtatRapportPreventif,
  apres: EtatRapportPreventif | null,
  restants: readonly { date: string; kit: number | null }[],
): SaisieSuivi | null {
  const etait = avant.type === "preventif";
  const est = apres?.type === "preventif";
  if (!etait && !est) return null;
  if (etait && est && apres.date === avant.date && apres.kit === avant.kit) return null;
  if (!etait || ferme.dernierEntretien !== avant.date) return est ? suiviNouveauPreventif(ferme, apres.date, apres.kit) : null;
  // Un autre robot a été fait le même jour avec le même kit : supprimer l'un des deux rapports ne change rien.
  if (!apres && restants.some((r) => r.date === avant.date && (r.kit === null || r.kit === avant.kit))) return null;
  const tries = [...restants].sort((a, b) => b.date.localeCompare(a.date));
  const dernier = tries[0];
  const aRefaire = kitValide(avant.kit);
  // Plus aucun préventif : la visite retirée reste à faire, à sa date et avec son kit.
  if (!dernier) return { dernierEntretien: null, prochainEntretien: avant.date, dernierKit: null, ...(aRefaire ? { prochainKit: aRefaire } : {}) };
  const kit = kitValide(tries.find((r) => memeCampagnePreventive(dernier.date, r.date) && kitValide(r.kit) !== null)?.kit);
  if (kit) return suiviApresEntretien(dernier.date, kit);
  return { ...suiviApresEntretien(dernier.date, null), ...(aRefaire ? { dernierKit: kitPrecedent(aRefaire), prochainKit: aRefaire } : {}) };
}

// ---------------------------------------------------------------------------
// Feuille d'astreinte : une saisie manuelle se découpe comme une intervention
// ---------------------------------------------------------------------------

/** Avec ses deux heures, une saisie manuelle devient les mêmes portions qu'une intervention (week-end et jours fériés compris). */
export function lignesSaisieAstreinte<T extends { date: string; debut: string; fin: string; minutes: number; periode: PeriodeAstreinte }>(saisie: T): T[] {
  if (!saisie.debut || !saisie.fin) return [saisie];
  return segmentsAstreinte(saisie.date, saisie.debut, saisie.fin, saisie.minutes).map((portion) => ({ ...saisie, ...portion }));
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

// ---------------------------------------------------------------------------
// Catalogue : ne jamais écraser en silence une pièce déjà enregistrée
// ---------------------------------------------------------------------------

/** La fiche qui porte déjà cette référence (ou ce code-barres), sans tenir compte des espaces ni des majuscules. */
export function pieceEnDoublon<P extends { reference: string; codeBarres: string }>(pieces: readonly P[], saisie: { reference: string; codeBarres: string }): P | null {
  const reference = normaliserReference(saisie.reference);
  const code = normaliserReference(saisie.codeBarres);
  return (
    pieces.find((p) => reference !== "" && normaliserReference(p.reference) === reference) ??
    pieces.find((p) => normaliserReference(p.codeBarres) !== "" && [reference, code].includes(normaliserReference(p.codeBarres))) ??
    null
  );
}

/** Expression (insensible à la casse) qui retrouve en base cette référence exacte, quels que soient ses espaces. */
export function motifReferenceExacte(reference: string): string {
  const signes = [...normaliserReference(reference)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return `^\\s*${signes.join("\\s*")}\\s*$`;
}

/** Ne jamais afficher les erreurs de transport/SQL brutes au technicien. */
export function messageErreurModification(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message.trim() : "";
  if (estPanneReseau(erreur)) return "La modification n’a pas pu être envoyée. Vérifiez le réseau puis réessayez ; votre saisie est conservée.";
  if (/unauthorized|jwt|session.*expired|invalid.*token/i.test(texte)) return "Votre session a expiré. Reconnectez-vous avant de réessayer.";
  if (/forbidden|permission denied|row.level security|not authorized/i.test(texte)) return "Vous n’avez pas l’autorisation de modifier cette intervention.";
  if (/invalid input|invalid_type|too_big|too_small|expected|validation error/i.test(texte)) return "Une valeur saisie est invalide. Vérifiez les dates, les horaires et les quantités.";
  if (/constraint|duplicate key|violates|column|relation|internal server|server function|undefined|not found|error/i.test(texte) || /^[\[{]/.test(texte)) return "La modification n’a pas pu être enregistrée. Réessayez ; votre saisie est conservée.";
  return /(?:\b(?:la|le|les|une|un|ce|cette|votre|vos|vous|impossible|modification|intervention|rapport|ferme|robot|renseignez|rechargez)\b|[àâçéèêëîïôùûüœ])/i.test(texte) ? texte : "La modification n’a pas pu être enregistrée. Réessayez ; votre saisie est conservée.";
}
