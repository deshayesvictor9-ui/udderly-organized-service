// Brouillon d'intervention gardé sur l'appareil : un par équipement, et un par ferme pour « Autre (hors robot) ».
import { aujourdhui, brouillonDepuisDepannage, brouillonDepuisIa, brouillonEnAttente, type BrouillonEnAttente, type CopieIntervention } from "./traite";

import { deplacerPhotosBrouillon } from "./photos-brouillon";

const PREFIXE = "traitetrack:brouillon:";
/** Compte connecté : chaque brouillon est rangé sous son identifiant, invisible d'un autre compte sur le même appareil. */
let compte = "";
const prefixeCompte = () => `${PREFIXE}${compte ? `${compte}:` : ""}`;
export const cleBrouillon = (equipementId: string) => `${prefixeCompte()}${equipementId}`;

/** Clé d'avant la séparation par compte : directement la cible (équipement, ou « ferme:… »). */
const ANCIENNE_CIBLE = /^(ferme:)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * À appeler dès que le compte connecté est connu (garde d'accès). Les brouillons enregistrés avant la séparation
 * par compte sont repris une seule fois, photos comprises, par le compte qui ouvre l'application.
 */
export async function definirCompteBrouillons(userId: string): Promise<void> {
  if (compte === userId) return;
  compte = userId;
  const deplacements: Promise<void>[] = [];
  try {
    const anciennes: string[] = [];
    for (let n = 0; n < window.localStorage.length; n++) {
      const cle = window.localStorage.key(n);
      if (cle?.startsWith(PREFIXE) && ANCIENNE_CIBLE.test(cle.slice(PREFIXE.length))) anciennes.push(cle);
    }
    for (const ancienne of anciennes) {
      const nouvelle = cleBrouillon(ancienne.slice(PREFIXE.length));
      const contenu = window.localStorage.getItem(ancienne);
      if (contenu !== null && window.localStorage.getItem(nouvelle) === null) {
        window.localStorage.setItem(nouvelle, contenu);
        deplacements.push(deplacerPhotosBrouillon(ancienne, nouvelle));
      }
      window.localStorage.removeItem(ancienne);
    }
  } catch {
    // Stockage indisponible : rien à reprendre.
  }
  await Promise.all(deplacements);
}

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

/** Passerelle IA Dépannage → Nouvelle intervention : voir `brouillonDepuisIa`. */
export function deposerIa(cible: string, resume: string, pieces: readonly { reference: string; designation: string }[], technicien: string): boolean {
  try {
    let ancien: unknown = null;
    try {
      ancien = JSON.parse(window.localStorage.getItem(cleBrouillon(cible)) ?? "null");
    } catch {
      // Ancien brouillon illisible : remplacé.
    }
    window.localStorage.setItem(cleBrouillon(cible), JSON.stringify(brouillonDepuisIa(ancien, resume, pieces, aujourdhui(), technicien)));
    return true;
  } catch {
    return false;
  }
}

/** Rapports du compte connecté restés sur cet appareil (saisie commencée ou envoi échoué), tous équipements confondus. */
export function listerBrouillons(): BrouillonEnAttente[] {
  const trouves: BrouillonEnAttente[] = [];
  try {
    for (let n = 0; n < window.localStorage.length; n++) {
      const cle = window.localStorage.key(n);
      if (!cle?.startsWith(prefixeCompte())) continue;
      try {
        const b = brouillonEnAttente(cle.slice(prefixeCompte().length), JSON.parse(window.localStorage.getItem(cle) ?? "null"));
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
