// Détection d'une nouvelle publication et mise à l'abri de la saisie avant de recharger.
// Chaque construction écrit son identifiant dans le code et dans /version.json (voir vite.config.ts).

import { perimerCoquille } from "./service-worker";

declare const __VERSION_APPLICATION__: string | undefined;

/** Identifiant de la version ouverte ; "" en développement et dans les tests (aucune vérification). */
export const VERSION_ACTUELLE: string = typeof __VERSION_APPLICATION__ === "string" ? __VERSION_APPLICATION__ : "";

/** Identifiant de la version en ligne, ou null si elle ne peut pas être lue (réseau coupé, fichier absent). */
export async function versionEnLigne(): Promise<string | null> {
  try {
    const reponse = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!reponse.ok) return null;
    const { version } = (await reponse.json()) as { version?: unknown };
    return typeof version === "string" && version ? version : null;
  } catch {
    return null;
  }
}

export const estNouvelleVersion = (actuelle: string, enLigne: string | null): boolean => Boolean(actuelle && enLigne && actuelle !== enLigne);

/** Réponse d'un écran qui a une saisie en cours : prêt (avec une dernière action éventuelle) ou pas encore. */
export type MiseALAbri = { ok: true; avantRechargement?: () => void } | { ok: false; motif: string };
export type Gardien = () => Promise<MiseALAbri>;

const gardiens = new Set<Gardien>();

/** Un écran qui tient une saisie s'inscrit ici ; la fonction rendue le désinscrit. */
export function surveillerRechargement(gardien: Gardien): () => void {
  gardiens.add(gardien);
  return () => void gardiens.delete(gardien);
}

const ECHEC_BROUILLON = "Le brouillon n'a pas pu être enregistré sur cet appareil. Terminez votre saisie avant de mettre à jour.";

/**
 * Recharge la page seulement si le réseau répond (sans lui, l'application ne se rouvrirait pas) et si chaque saisie en
 * cours est bien enregistrée sur l'appareil. Rend le motif quand rien n'est rechargé.
 */
export async function mettreAJour(recharger: () => void = () => window.location.reload()): Promise<string | null> {
  if (!(await versionEnLigne())) return "Pas de réseau pour le moment : réessayez dès qu'il revient.";
  const dernieres: (() => void)[] = [];
  for (const gardien of gardiens) {
    const reponse = await gardien().catch((): MiseALAbri => ({ ok: false, motif: ECHEC_BROUILLON }));
    if (!reponse.ok) return reponse.motif;
    if (reponse.avantRechargement) dernieres.push(reponse.avantRechargement);
  }
  await perimerCoquille();
  dernieres.forEach((action) => action());
  recharger();
  return null;
}
