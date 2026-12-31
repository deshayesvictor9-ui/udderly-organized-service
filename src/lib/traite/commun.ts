// Types partagés et aides communes : dates, textes, cible d'une intervention (robot, ferme, hors robot), file hors ligne.

import type { Categorie, Generation, Modele, OptionEquipement, Orientation } from "./equipements";
import type { Precision, Robots } from "./interne";

export type TypeIntervention = "depannage" | "preventif" | "conseil_performance";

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

export type Role = "admin" | "tech" | "secretaire" | "conseiller_performance";

export const LIBELLE_ROLE: Record<Role, string> = {
  admin: "Admin",
  tech: "Technicien",
  secretaire: "Secrétaire",
  conseiller_performance: "Conseiller en performance",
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
  /** Nouvelle concession pas encore acceptée par le Super-Admin : l'application reste fermée. */
  enAttente?: boolean;
  /** Onglet et case « Conseil de performance » de ce compte ; absent tant que le module n'est pas activé dans la base. */
  conseil?: { onglet: boolean; creer: boolean; /** Script pas encore exécuté (affiché au Super-Admin seulement). */ inactif?: boolean };
};

export type EtatAcces = Pick<Profil, "nomComplet" | "role" | "concessionId" | "concessionNom" | "superAdmin" | "suspendue" | "inspection" | "enAttente"> & {
  /** Choix du Super-Admin pour « Conseil de performance » ; absent tant que le script SQL n'est pas exécuté. */
  choixConseil?: { onglet: boolean | null; creer: boolean | null };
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
    role: role === "admin" || role === "secretaire" || role === "conseiller_performance" ? role : "tech",
    concessionId,
    concessionNom: texte("concession_nom"),
    superAdmin,
    // Le Super-Admin n'est jamais bloqué : il doit pouvoir réactiver une concession.
    suspendue: !superAdmin && e["concession_active"] === false,
    ...(!superAdmin && e["concession_statut"] === "en_attente" ? { enAttente: true } : {}),
    ...("peut_creer_conseil" in e ? { choixConseil: { onglet: typeof e["acces_onglet_conseil"] === "boolean" ? e["acces_onglet_conseil"] : null, creer: typeof e["peut_creer_conseil"] === "boolean" ? e["peut_creer_conseil"] : null } } : {}),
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

export type Membre = { id: string; nomComplet: string; role: Role; actif?: boolean; /** Choix du Super-Admin ; null : défaut du rôle ; absent : module pas activé. */ conseilOnglet?: boolean | null; conseilCreer?: boolean | null };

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
  /** true : à facturer ; false : pas à facturer (sans présumer d'une garantie) ; absent : choix automatique ou ancien rapport. */
  aFacturer?: boolean;
  /** Main-d'œuvre facturée pour cette pièce, en minutes. */
  tempsFacturableMinutes?: number;
};

export type TypeHorsRobot = "HN" | "OCC" | "Autre";

/** Dépannage hors robot facturé en plus d'une intervention. */
export type HorsRobotFacture = { type: TypeHorsRobot; precision: string; description: string; minutes: number };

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
  /** « 100 % à facturer » ; null ou absent : rapport sans décision de facturation. */
  toutFacturer?: boolean | null;
  horsRobotFacture?: HorsRobotFacture | null;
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
  /** Trajet aller/retour facultatif, ajouté uniquement à la feuille d’astreinte. */
  trajetMinutes?: number;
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

// ---------------------------------------------------------------------------
// Libellés, dates et petites aides
// ---------------------------------------------------------------------------

export const LIBELLE_TYPE: Record<TypeIntervention, string> = {
  depannage: "Dépannage",
  preventif: "Maintenance préventive",
  conseil_performance: "Conseil de performance",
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

/** Texte sans accents ni majuscules, pour les recherches. */
export function sansAccents(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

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

// ---------------------------------------------------------------------------
// Jours, week-ends et jours fériés
// ---------------------------------------------------------------------------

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

/** "6h45", "0h30". */
export function formatDuree(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Annulation d'un changement refusé
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Secteurs géographiques des fermes
// ---------------------------------------------------------------------------

export const SANS_SECTEUR = "Sans secteur";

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

// ---------------------------------------------------------------------------
// Prénom
// ---------------------------------------------------------------------------

/** Prénom affiché sur le badge : le premier mot du nom complet. */
export function prenomDe(nomComplet: string): string {
  return nomComplet.trim().split(/\s+/)[0] ?? "";
}
