// Règles de l'onglet Agenda : roulement d'astreinte cyclique, remplacements d'une semaine et garde jour par jour.
// Rien ici ne touche à la feuille de déclaration des heures d'astreinte.
import { ajouterJours, formatDate, jourSemaine, sansAccents, semaineDe } from "./traite";

/** Un technicien du roulement : relié à un compte (`id`) ou simple libellé en secours (`id` null). */
export type Personne = { id: string | null; nom: string };
/** Un créneau du cycle : `ordre` 1, 2, 3… ; `reference` est le lundi où le créneau n° 1 est d'astreinte. */
export type Creneau = { ordre: number; reference: string; techs: Personne[] };
/** 1 : premier technicien du binôme, 2 : second, null : « À définir ». */
export type Garde = 1 | 2 | null;
/** `jour` -1 : équipe de remplacement pour toute la semaine (`techs`) ; 0 à 6 (lundi à dimanche) : garde de ce jour. */
export type Surcharge = { semaine: string; jour: number; techs: Personne[]; garde: Garde };
export type SemaineAstreinte = {
  lundi: string;
  dimanche: string;
  /** Aucun, un ou deux techniciens ; vide tant qu'aucun roulement n'est réglé. */
  techs: Personne[];
  /** L'équipe vient d'un remplacement exceptionnel et non du roulement. */
  remplacee: boolean;
  binome: boolean;
  /** Lundi à dimanche. Semaine à un seul technicien : toujours lui (1). */
  jours: Garde[];
};
export type Membre = { id: string; nom: string };

export const JOURS_COURTS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] as const;
export const JOURS_LONGS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;
export const NOM_MAX = 80;
export const CYCLE_MAX = 12;

const JOUR_MS = 86_400_000;
const estDate = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(new Date(`${iso}T00:00:00Z`).getTime());

/** Lundi de la semaine qui contient ce jour. */
export const lundiDe = (jour: string): string => semaineDe(jour).debut;
export const estLundi = (iso: string): boolean => estDate(iso) && jourSemaine(iso) === 1;

/** Nombre de semaines entières entre deux lundis (négatif si `lundi` est avant `reference`). */
export function ecartSemaines(reference: string, lundi: string): number {
  return Math.round((new Date(`${lundi}T00:00:00Z`).getTime() - new Date(`${reference}T00:00:00Z`).getTime()) / (7 * JOUR_MS));
}

const equipe = (techs: readonly Personne[]): Personne[] => techs.filter((t) => t.nom.trim()).slice(0, 2);

/** Créneau du cycle qui tombe cette semaine-là, avant ou après le lundi de référence ; null sans roulement. */
export function creneauDeLaSemaine(lundi: string, creneaux: readonly Creneau[]): Creneau | null {
  const cycle = [...creneaux].sort((a, b) => a.ordre - b.ordre);
  const premier = cycle[0];
  if (!premier || !estDate(lundi) || !estDate(premier.reference)) return null;
  const rang = ecartSemaines(lundiDe(premier.reference), lundi);
  return cycle[((rang % cycle.length) + cycle.length) % cycle.length] ?? null;
}

/**
 * Qui est d'astreinte une semaine donnée : le remplacement s'il y en a un (sans décaler le reste du roulement),
 * sinon le créneau du cycle. En binôme, chaque jour porte le technicien choisi ou reste « À définir ».
 */
export function semaineAstreinte(jour: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[]): SemaineAstreinte {
  const lundi = lundiDe(jour);
  const delaSemaine = surcharges.filter((s) => s.semaine === lundi);
  const remplacement = equipe(delaSemaine.find((s) => s.jour === -1)?.techs ?? []);
  const techs = remplacement.length > 0 ? remplacement : equipe(creneauDeLaSemaine(lundi, creneaux)?.techs ?? []);
  const binome = techs.length === 2;
  const jours = JOURS_COURTS.map((_, n): Garde => {
    if (!binome) return techs.length === 1 ? 1 : null;
    const garde = delaSemaine.find((s) => s.jour === n)?.garde;
    return garde === 1 || garde === 2 ? garde : null;
  });
  return { lundi, dimanche: ajouterJours(lundi, 6), techs, remplacee: remplacement.length > 0, binome, jours };
}

/** `nombre` semaines consécutives à partir du lundi de `depuis`. */
export function planningAstreinte(depuis: string, nombre: number, creneaux: readonly Creneau[], surcharges: readonly Surcharge[]): SemaineAstreinte[] {
  const debut = lundiDe(depuis);
  return Array.from({ length: Math.max(0, nombre) }, (_, n) => semaineAstreinte(ajouterJours(debut, 7 * n), creneaux, surcharges));
}

/** Technicien de garde ce jour-là (0 = lundi) ; null : « À définir » ou semaine sans équipe. */
export function personneDuJour(semaine: SemaineAstreinte, jour: number): Personne | null {
  const garde = semaine.jours[jour];
  return garde ? (semaine.techs[garde - 1] ?? null) : null;
}

/** Un appui : Technicien 1 → Technicien 2 → À définir → Technicien 1. */
export function gardeSuivante(garde: Garde): Garde {
  return garde === 1 ? 2 : garde === 2 ? null : 1;
}

export const estDeLaSemaine = (semaine: SemaineAstreinte, userId: string): boolean => semaine.techs.some((t) => t.id === userId);

/** Peut régler la garde jour par jour : les deux techniciens du binôme, et l'administration. */
export function peutAttribuerJour(semaine: SemaineAstreinte, userId: string, gestion: boolean): boolean {
  return semaine.binome && (gestion || estDeLaSemaine(semaine, userId));
}

export type ResumeAstreinte =
  | { type: "cette-semaine"; semaine: SemaineAstreinte; collegue: Personne | null; /** Mes jours de garde (0 = lundi). */ mesJours: number[]; aDefinir: number }
  | { type: "prochaine"; semaine: SemaineAstreinte; collegue: Personne | null }
  | { type: "aucune" };

/** Bandeau de « Mon agenda » : d'astreinte cette semaine (avec qui), sinon ma prochaine semaine dans les 2 ans. */
export function resumeAstreinte(userId: string, jour: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[], horizon = 104): ResumeAstreinte {
  const collegueDe = (s: SemaineAstreinte) => s.techs.find((t) => t.id !== userId) ?? null;
  const courante = semaineAstreinte(jour, creneaux, surcharges);
  if (estDeLaSemaine(courante, userId)) {
    const moi = courante.techs.findIndex((t) => t.id === userId) + 1;
    const mesJours = courante.jours.flatMap((g, n) => (g === moi ? [n] : []));
    return { type: "cette-semaine", semaine: courante, collegue: collegueDe(courante), mesJours, aDefinir: courante.jours.filter((g) => g === null).length };
  }
  for (let n = 1; n <= horizon; n++) {
    const s = semaineAstreinte(ajouterJours(courante.lundi, 7 * n), creneaux, surcharges);
    if (estDeLaSemaine(s, userId)) return { type: "prochaine", semaine: s, collegue: collegueDe(s) };
  }
  return { type: "aucune" };
}

/** Nom comparable : sans accents, sans majuscules, sans mention entre parenthèses, mots triés (« Deshayes Victor » = « Victor Deshayes »). */
export function cleNom(nom: string): string {
  return sansAccents(nom.replace(/\([^)]*\)/g, " ")).split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
}

/**
 * Relie un nom du roulement à un compte de la concession : l'identifiant s'il existe encore, sinon le compte dont
 * le nom correspond (un seul possible) ; à défaut, le libellé reste tel quel.
 */
export function relierPersonne(p: Personne, membres: readonly Membre[]): Personne {
  const nom = p.nom.trim().slice(0, NOM_MAX);
  if (p.id && membres.some((m) => m.id === p.id)) return { id: p.id, nom: nom || (membres.find((m) => m.id === p.id)?.nom ?? "") };
  const cle = cleNom(nom);
  const candidats = cle ? membres.filter((m) => cleNom(m.nom) === cle) : [];
  return { id: candidats.length === 1 ? (candidats[0]?.id ?? null) : null, nom };
}

/** Prénom seul quand il suffit à distinguer les deux techniciens, sinon le nom entier. */
export function nomCourt(p: Personne, autre?: Personne | null): string {
  const premier = (n: string) => n.trim().split(/\s+/)[0] ?? n;
  const court = premier(p.nom);
  return autre && sansAccents(premier(autre.nom)) === sansAccents(court) ? p.nom : court;
}

export const nomsEquipe = (techs: readonly Personne[]): string => techs.map((t) => t.nom).join(" & ");

/** « 14–20 déc. 2026 », « 30 nov. – 6 déc. 2026 », « 28 déc. 2026 – 3 janv. 2027 ». */
export function libelleSemaine(lundi: string): string {
  const dimanche = ajouterJours(lundi, 6);
  const fin = formatDate(dimanche);
  if (lundi.slice(0, 7) === dimanche.slice(0, 7)) return `${Number(lundi.slice(8))}–${fin}`;
  const debut = formatDate(lundi);
  return lundi.slice(0, 4) === dimanche.slice(0, 4) ? `${debut.slice(0, debut.lastIndexOf(" "))} – ${fin}` : `${debut} – ${fin}`;
}

/** Roulement proposé à la création : 4 semaines à partir du lundi 14 décembre 2026. */
export const REFERENCE_DEFAUT = "2026-12-14";

/** Une semaine dont la garde changerait avec le nouveau roulement. */
export type SemaineModifiee = { lundi: string; avant: Personne[]; apres: Personne[]; /** Jours de garde déjà réglés sur cette semaine. */ joursRegles: number };

/** Semaines d'historique conservées quand le nouveau roulement ne s'applique qu'à partir d'une date. */
export const SEMAINES_CONSERVEES = 52;

const signature = (techs: readonly Personne[]) => techs.map((t) => t.id ?? cleNom(t.nom)).join("|");

/**
 * Semaines, parmi celles-ci et celles qui ont des jours de garde réglés à partir de `depuis`, dont l'équipe changerait
 * (l'ordre du binôme compte : il dit qui fait les jours « 1 » et « 2 »). Une semaine déjà remplacée ne bouge jamais.
 */
export function semainesModifiees(avant: readonly Creneau[], apres: readonly Creneau[], surcharges: readonly Surcharge[], depuis: string, nombre: number): SemaineModifiee[] {
  if (avant.length === 0) return [];
  const debut = lundiDe(depuis);
  const lundis = new Set(Array.from({ length: Math.max(0, nombre) }, (_, n) => ajouterJours(debut, 7 * n)));
  for (const s of surcharges) if (s.jour >= 0 && s.garde && s.semaine >= debut) lundis.add(s.semaine);
  return [...lundis].sort().flatMap((lundi) => {
    const ancienne = semaineAstreinte(lundi, avant, surcharges);
    if (ancienne.remplacee || ancienne.techs.length === 0) return [];
    const nouvelle = semaineAstreinte(lundi, apres, surcharges);
    if (signature(ancienne.techs) === signature(nouvelle.techs)) return [];
    const joursRegles = surcharges.filter((s) => s.semaine === lundi && s.jour >= 0 && s.garde).length;
    return [{ lundi, avant: ancienne.techs, apres: nouvelle.techs, joursRegles }];
  });
}

/**
 * « Appliquer à partir du … » : les semaines à garder telles quelles (en remplacement d'une semaine) pour que le
 * nouveau roulement ne touche ni les semaines d'avant cette date, ni celles dont les jours de garde sont déjà réglés.
 */
export function semainesAConserver(avant: readonly Creneau[], apres: readonly Creneau[], surcharges: readonly Surcharge[], aPartirDe: string, aujourdHui: string): SemaineModifiee[] {
  const depuis = ajouterJours(lundiDe(aujourdHui), -7 * SEMAINES_CONSERVEES);
  // Les semaines d'avant la date, plus celles aux jours de garde réglés (ajoutées par `semainesModifiees`, quelle que soit leur date).
  return semainesModifiees(avant, apres, surcharges, depuis, ecartSemaines(depuis, lundiDe(aPartirDe)));
}
