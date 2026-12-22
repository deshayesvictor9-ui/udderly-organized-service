// Brouillon d'intervention gardé sur l'appareil : un par équipement, et un par ferme pour « Autre (hors robot) ».
import { aujourdhui, brouillonDepuisDepannage, brouillonEnAttente, type BrouillonEnAttente, type CopieIntervention } from "./traite";

export const cleBrouillon = (equipementId: string) => `traitetrack:brouillon:${equipementId}`;

const CIBLE_FERME = "ferme:";
/** Cible du brouillon « Autre (hors robot) » d'une ferme (à la place d'un identifiant d'équipement). */
export const cibleFerme = (fermeId: string) => `${CIBLE_FERME}${fermeId}`;
/** Ferme d'une cible « hors robot », null quand la cible est un équipement. */
export const fermeDeCible = (cible: string): string | null => (cible.startsWith(CIBLE_FERME) ? cible.slice(CIBLE_FERME.length) : null);

/** Brouillon avec une vraie saisie sur cette cible (texte, pièce ou envoi échoué) ? */
export function brouillonRempli(cible: string): boolean {
  try {
    return brouillonEnAttente(cible, JSON.parse(window.localStorage.getItem(cleBrouillon(cible)) ?? "null")) !== null;
  } catch {
    return false;
  }
}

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

/**
 * Passerelle Liste dépannage → Nouvelle intervention : dépose le texte du dépannage comme brouillon de la cible
 * (équipement ou « ferme:… »), affiché dès l'ouverture du formulaire. Un ancien brouillon rempli est conservé dessous.
 */
export function deposerDepannage(cible: string, texte: string, technicien: string): boolean {
  try {
    let ancien: unknown = null;
    try {
      ancien = JSON.parse(window.localStorage.getItem(cleBrouillon(cible)) ?? "null");
    } catch {
      // Ancien brouillon illisible : remplacé.
    }
    window.localStorage.setItem(cleBrouillon(cible), JSON.stringify(brouillonDepuisDepannage(ancien, texte, aujourdhui(), technicien)));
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
