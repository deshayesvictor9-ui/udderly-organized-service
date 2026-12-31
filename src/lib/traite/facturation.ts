// Facturation d'un dépannage : chaque pièce est « À facturer » ou non ; la garantie est une information séparée
// (robot ou pièce réellement sous garantie). Seuil de franchise de 50 € HT, main-d'œuvre et hors robot comptés à part.

import type { HorsRobotFacture, Intervention, Piece, TypeHorsRobot } from "./commun";
import { normaliserReference } from "./commun";

/** En dessous de ce prix unitaire HT (strictement), une pièce n'est pas prise en garantie. */
export const SEUIL_FRANCHISE_HT = 50;

export const BADGE_SOUS_SEUIL = "Prix < 50 € (hors garantie)";

export const TYPES_HORS_ROBOT: readonly TypeHorsRobot[] = ["HN", "OCC", "Autre"];
/** Raccourcis de temps, en minutes : sur une pièce, puis pour le dépannage hors robot. */
export const TEMPS_PIECE: readonly number[] = [10, 15, 20, 30, 45, 60];
export const TEMPS_HORS_ROBOT: readonly number[] = [15, 30, 45, 60, 90];

/** Prix connu et strictement entre 0 et 50 € : un prix absent ou nul ne décide rien. */
export function prixSousSeuil(prix: number | null | undefined): boolean {
  return typeof prix === "number" && Number.isFinite(prix) && prix > 0 && prix < SEUIL_FRANCHISE_HT;
}

/** Ce qui décide du statut d'une pièce pendant la saisie. */
export type RegleFacturation = {
  /** Intervention « 100 % à facturer » (hors robot). */
  toutFacturer: boolean;
  /** La durée totale compte comme main-d'œuvre : aucun temps n'est demandé pièce par pièce. */
  dureeComptee: boolean;
  /** Références (normalisées) dont le prix du catalogue est connu et sous le seuil. */
  sousSeuil: ReadonlySet<string>;
};

/** Le choix fait à la main l'emporte ; sinon : mode 100 %, pièce hors robot (`cible` null) ou prix sous le seuil. */
export function pieceAFacturer(p: Pick<Piece, "reference" | "aFacturer">, cible: string | null, regle: RegleFacturation): boolean {
  return p.aFacturer ?? (regle.toutFacturer || cible === null || regle.sousSeuil.has(normaliserReference(p.reference)));
}

/** Pièces d'une saisie sans robot à choisir (« Marquer fait ») : statut fixé avant l'envoi.
 * `garantie` est la garantie constructeur réelle du robot ; « pas à facturer » ne la déclenche jamais.
 */
export function piecesDecidees(pieces: readonly Piece[], regle: RegleFacturation, garantie = false): Piece[] {
  return pieces.map((p) => {
    const aFacturer = pieceAFacturer(p, "robot", regle);
    return { ...p, aFacturer, sousGarantie: p.sousGarantie ?? garantie, tempsFacturableMinutes: aFacturer && !regle.dureeComptee ? minutesPropres(p.tempsFacturableMinutes) : 0 };
  });
}

/** Minutes saisies remises au propre : entier entre 0 et 48 h. */
export function minutesPropres(valeur: unknown): number {
  const n = Math.round(Number(valeur));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 2880) : 0;
}

/** « 0 min », « 45 min », « 1 h 05 ». */
export function formatMinutes(minutes: number): string {
  const total = minutesPropres(minutes);
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, "0")}`;
}

/** « HN », « OCC », « Autre » ou « Autre — compresseur ». */
export function libelleHorsRobot(h: Pick<HorsRobotFacture, "type" | "precision">): string {
  const precision = h.precision.trim();
  return h.type === "Autre" && precision ? `Autre — ${precision}` : h.type;
}

/** Relit le type tel qu'il est enregistré (une seule colonne) ; null : aucun. */
export function lireTypeHorsRobot(texte: string | null | undefined): { type: TypeHorsRobot; precision: string } | null {
  const t = (texte ?? "").trim();
  if (!t) return null;
  if (t === "HN" || t === "OCC") return { type: t, precision: "" };
  return { type: "Autre", precision: t.replace(/^Autre(\s*—\s*)?/, "") };
}

export type BilanFacturation = {
  /** Faux : rien à facturer, rien à ajouter aux écrans ni au PDF. */
  aFacturer: boolean;
  toutFacturer: boolean;
  /** La main-d'œuvre est la durée totale : les temps par pièce ne s'ajoutent pas. */
  dureeComptee: boolean;
  pieces: Piece[];
  horsRobot: HorsRobotFacture | null;
  /** Total main-d'œuvre à facturer, distinct de la durée totale sur site. */
  minutes: number;
};

/**
 * Mode 100 % avec une durée : la durée totale de l'intervention, sans ajouter les temps par pièce.
 * Sinon (dont un préventif, sans temps passé) : temps des pièces « À facturer » + temps du dépannage hors robot.
 */
export function bilanFacturation(i: Pick<Intervention, "pieces" | "dureeMinutes" | "toutFacturer" | "horsRobotFacture">): BilanFacturation {
  const pieces = i.pieces.filter((p) => p.aFacturer === true);
  const horsRobot = i.horsRobotFacture ?? null;
  const toutFacturer = i.toutFacturer === true;
  const dureeComptee = toutFacturer && minutesPropres(i.dureeMinutes) > 0;
  const minutes = dureeComptee
    ? minutesPropres(i.dureeMinutes)
    : pieces.reduce((total, p) => total + minutesPropres(p.tempsFacturableMinutes), 0) + minutesPropres(horsRobot?.minutes);
  return { aFacturer: toutFacturer || pieces.length > 0 || horsRobot !== null, toutFacturer, dureeComptee, pieces, horsRobot, minutes };
}

/** Saisie du formulaire (gardée dans le brouillon). */
export type SaisieFacture = {
  /** Ancien mode 100 % : conservé seulement sur les rapports et brouillons qui le portaient déjà. */
  tout: boolean | null;
  /** Interrupteur « Ajouter un dépannage hors robot à facturer ». */
  horsRobot: boolean;
  type: TypeHorsRobot | "";
  precision: string;
  description: string;
  minutes: string;
};

export const FACTURE_VIDE: SaisieFacture = { tout: null, horsRobot: false, type: "", precision: "", description: "", minutes: "" };

export const toutEffectif = (saisie: Pick<SaisieFacture, "tout">): boolean => saisie.tout === true;

/** Saisie reprise d'un rapport enregistré (modification). */
export function saisieFacture(i: Pick<Intervention, "toutFacturer" | "horsRobotFacture">): SaisieFacture {
  const h = i.horsRobotFacture;
  return {
    tout: typeof i.toutFacturer === "boolean" ? i.toutFacturer : null,
    horsRobot: Boolean(h) && i.toutFacturer !== true,
    type: h?.type ?? "",
    precision: h?.precision ?? "",
    description: h?.description ?? "",
    minutes: h && h.minutes > 0 ? String(h.minutes) : "",
  };
}

export type FacturationEnregistree = { toutFacturer: boolean; horsRobot: HorsRobotFacture | null };

/**
 * Ce qui est enregistré. En mode 100 %, seul le matériel choisi est gardé (le temps est la durée totale) ; sinon le
 * dépannage hors robot n'est retenu que si l'interrupteur est activé et qu'une information y figure.
 */
export function factureAEnregistrer(saisie: SaisieFacture, tout: boolean): FacturationEnregistree {
  const precision = saisie.type === "Autre" ? saisie.precision.trim().slice(0, 100) : "";
  if (tout) return { toutFacturer: true, horsRobot: saisie.type ? { type: saisie.type, precision, description: "", minutes: 0 } : null };
  const description = saisie.description.trim().slice(0, 1000);
  const minutes = minutesPropres(saisie.minutes);
  if (!saisie.horsRobot || (!saisie.type && !description && !minutes)) return { toutFacturer: false, horsRobot: null };
  return { toutFacturer: false, horsRobot: { type: saisie.type || "Autre", precision, description, minutes } };
}

/** Bloc à coller dans Codial : pièces à facturer, hors robot et total de main-d'œuvre ; "" s'il n'y a rien à facturer. */
export function texteFacturation(i: Pick<Intervention, "pieces" | "dureeMinutes" | "toutFacturer" | "horsRobotFacture">): string {
  const b = bilanFacturation(i);
  if (!b.aFacturer) return "";
  const h = b.horsRobot;
  return [
    "À FACTURER AU CLIENT",
    ...(b.toutFacturer ? [`Intervention 100 % à facturer${h ? ` (${libelleHorsRobot(h)})` : ""}`] : []),
    ...b.pieces.map((p) => {
      const mo = !b.dureeComptee && minutesPropres(p.tempsFacturableMinutes) > 0 ? ` (MO ${formatMinutes(p.tempsFacturableMinutes ?? 0)})` : "";
      return `${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${mo}`;
    }),
    ...(!b.toutFacturer && h ? [`Hors robot ${libelleHorsRobot(h)}${h.description ? ` : ${h.description}` : ""}${h.minutes > 0 ? ` (${formatMinutes(h.minutes)})` : ""}`] : []),
    `Total main-d'œuvre à facturer : ${formatMinutes(b.minutes)}`,
  ].join("\n");
}
