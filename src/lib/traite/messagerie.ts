// Messagerie : types, titres des canaux, non lus et notifications.

import type { Role } from "./commun";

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

/** Le canal des techniciens : techniciens et Super-Admin seulement ; ni les admins de concession ni le secrétariat. */
export function accesCanalTechniciens(compte: { role: Role; superAdmin: boolean }): boolean {
  return compte.superAdmin || compte.role === "tech";
}

/** L'invitation aux notifications ne s'affiche qu'une fois : jamais répondue sur cet appareil ni sur ce compte, et navigateur encore indécis. */
export function doitProposerNotifications(permission: string | null, faitSurAppareil: boolean, faitSurCompte: boolean): boolean {
  return permission === "default" && !faitSurAppareil && !faitSurCompte;
}

/** Ce que la relance propose : activer, débloquer dans les réglages, ou d'abord installer l'application (iPhone). */
export type RelanceNotifications = "activer" | "bloquees" | "iphone";

/**
 * Relance des techniciens (30/12/2026) : à la prochaine ouverture, ceux dont l'appareil n'a pas les notifications sont
 * redemandés, même s'ils avaient déjà répondu à la première invitation. `permission` vaut null quand le navigateur ne
 * propose pas les notifications. null : rien à demander.
 */
export function relanceTechnicien(c: { role: Role; permission: string | null; coupe: boolean; iphoneHorsEcran: boolean; faite: boolean }): RelanceNotifications | null {
  if (c.role !== "tech" || c.faite) return null;
  if (c.permission === null) return c.iphoneHorsEcran ? "iphone" : null;
  if (c.permission === "denied") return "bloquees";
  // Autorisées et non coupées dans Paramètres : l'appareil s'inscrit tout seul.
  return c.permission === "granted" && !c.coupe ? null : "activer";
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
