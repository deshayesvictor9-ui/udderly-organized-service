// Brouillon d'intervention gardé sur l'appareil (un par équipement).
import { brouillonEnAttente, type BrouillonEnAttente, type CopieIntervention } from "./traite";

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

const PREFIXE = "traitetrack:brouillon:";

/** Rapports restés sur cet appareil (saisie commencée ou envoi échoué), tous équipements confondus. */
export function listerBrouillons(): BrouillonEnAttente[] {
  const trouves: BrouillonEnAttente[] = [];
  try {
    for (let n = 0; n < window.localStorage.length; n++) {
      const cle = window.localStorage.key(n);
      if (!cle?.startsWith(PREFIXE)) continue;
      try {
        const b = brouillonEnAttente(cle.slice(PREFIXE.length), JSON.parse(window.localStorage.getItem(cle) ?? "null"));
        if (b) trouves.push(b);
      } catch {
        // Brouillon illisible : ignoré.
      }
    }
  } catch {
    // Stockage indisponible.
  }
  return trouves;
}
