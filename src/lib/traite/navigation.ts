// Menu, barre du bas et itinéraires GPS.

import type { Ferme, Profil } from "./commun";
import { voitSecretariat, voitStats } from "./droits";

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
  { id: "conseil-performance", label: "Conseil de performance", court: "Conseil" },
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

type CompteBarre = Pick<Profil, "role" | "superAdmin"> & { nomComplet?: string | undefined; valeurPieces?: boolean | undefined; /** Droits « Conseil de performance » ; absents : module pas activé. */ conseil?: { onglet: boolean } | undefined };

/** Règles communes au menu et à la barre : Secrétariat, Stats et Conseil de performance selon les droits. */
const ongletPermis = (id: string, p: CompteBarre): boolean => (id !== "secretariat" || voitSecretariat(p)) && (id !== "stats" || voitStats(p)) && (id !== "conseil-performance" || p.conseil?.onglet === true);

/** Onglets que ce compte a le droit d'ouvrir : Secrétariat et Stats suivent les mêmes règles que le menu. */
export function ongletsAutorises(p: CompteBarre, menu?: readonly string[]): OngletBarre[] {
  const droits = ONGLETS_BARRE.map((o) => o.id).filter((id) => ongletPermis(id, p));
  // Sans réglage du menu connu : les onglets masqués d'origine (Stock camion) ne sont pas proposés.
  if (!menu) return droits.filter((id) => !MENU_MASQUES_DEFAUT.includes(id));
  // Avec « Mes onglets & menu » : seuls les onglets affichés, dans l'ordre choisi ; « Pièces » (catalogue des Paramètres) reste proposé.
  const rang = (id: OngletBarre) => (id === "pieces" ? menu.length : menu.indexOf(id));
  return droits.filter((id) => id === "pieces" || menu.includes(id)).sort((a, b) => rang(a) - rang(b));
}

/** Disposition d'origine : Fermes, Préventifs, +, Chronologie, Messages (Secrétariat à la place des Préventifs pour la secrétaire). */
export function barreParDefaut(p: CompteBarre): ReglageBarre {
  const secretaire = p.role === "secretaire" && !p.superAdmin;
  const conseiller = p.role === "conseiller_performance" && p.conseil?.onglet === true;
  return { onglets: ["fermes", secretaire ? "secretariat" : conseiller ? "conseil-performance" : "preventifs", "chronologie", "messages"], plus: true };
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
  { id: "conseil-performance", label: "Conseil de performance" },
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
  const ids = ONGLETS_MENU.map((o) => o.id).filter((id) => ongletPermis(id, p) && (id !== "super-admin" || p.superAdmin));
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
