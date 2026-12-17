// Brouillon d'intervention gardé sur l'appareil (un par équipement).
import type { CopieIntervention } from "./traite";

export const cleBrouillon = (equipementId: string) => `traitetrack:brouillon:${equipementId}`;

/** Un brouillon est-il en cours sur cet équipement ? */
export function brouillonExiste(equipementId: string): boolean {
  try {
    return window.localStorage.getItem(cleBrouillon(equipementId)) !== null;
  } catch {
    return false;
  }
}

/**
 * Dépose la copie d'une intervention comme brouillon d'un autre équipement : le formulaire
 * "Nouvelle intervention" s'ouvre pré-rempli (date du jour et technicien connecté), rien n'est enregistré.
 */
export function deposerCopie(equipementId: string, copie: CopieIntervention): boolean {
  try {
    window.localStorage.setItem(cleBrouillon(equipementId), JSON.stringify({ ...copie, heures: "", minutes: "", aPrevoir: "" }));
    return true;
  } catch {
    return false;
  }
}
