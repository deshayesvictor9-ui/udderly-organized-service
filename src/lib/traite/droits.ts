// Droits d'accès : suppression, modification, secrétariat, statistiques et messages de compte.

import type { Intervention, Profil } from "./commun";
import { sansAccents } from "./commun";

// ---------------------------------------------------------------------------
// Comptes de l'équipe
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
  if (p.role !== "tech" && p.role !== "conseiller_performance") return false;
  return p.valeurPieces ?? (p.role === "tech" && estAurelienLeroy(p.nomComplet));
}

/** Encadré « Éléments à facturer » : prix des seules pièces à facturer, aussi pour le secrétariat qui les saisit dans Codial. */
export function voitPrixAFacturer(p: CompteValeur): boolean {
  return p.role === "secretaire" || voitValeurPieces(p);
}

/** Onglet Stats : l'administration, et le technicien autorisé à voir la valeur des pièces (il n'y voit que cela). */
export function voitStats(p: CompteValeur): boolean {
  return estAdminConcession(p) || voitValeurPieces(p);
}

/** Lien « Secrétariat » du menu : secrétaire, admin et Super-Admin ; masqué pour un technicien standard. */
export function voitSecretariat(p: Pick<Profil, "role" | "superAdmin">): boolean {
  return p.superAdmin || p.role === "admin" || p.role === "secretaire";
}

// ---------------------------------------------------------------------------
// Modification d'une intervention
// ---------------------------------------------------------------------------

/** Seul l'auteur d'une intervention peut la modifier ; jamais pendant la consultation d'une concession cliente. */
export function peutModifierIntervention(profil: Pick<Profil, "id" | "inspection">, i: Pick<Intervention, "techId">): boolean {
  return !profil.inspection && Boolean(i.techId) && i.techId === profil.id;
}
