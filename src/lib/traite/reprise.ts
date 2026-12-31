// Rapport déjà arrivé en base alors que la réponse s'est perdue : ce que le technicien a ajouté avant de renvoyer est
// reporté sur le rapport enregistré, sans jamais écraser le texte qui s'y trouve.

import { reconnaitreHeure } from "./astreinte";
import type { Piece, TypeIntervention } from "./commun";
import type { SaisieFacture } from "./facturation";
import { AUTRE_LIBELLE_MAX, normaliserReference } from "./commun";

export const DEJA_ENREGISTRE = "Ce rapport a déjà été enregistré avant la coupure";

/** L'envoi a retrouvé un rapport déjà enregistré avec un contenu différent : `id` est celui de ce rapport. */
export class RapportDejaEnregistre extends Error {
  readonly id: string;
  constructor(message: string, id: string) {
    super(message);
    this.name = "RapportDejaEnregistre";
    this.id = id;
  }
}

/** Champs du formulaire « Modifier l'intervention ». */
export type SaisieEditable = {
  /** Robots cochés de la ferme. */
  equipementIds: string[];
  /** « Autre (hors robot) » coché, seul ou en plus des robots. */
  autre: boolean;
  autreLibelle: string;
  type: TypeIntervention;
  date: string;
  heures: string;
  minutes: string;
  compteRendu: string;
  remarques: string;
  /** Numéro de visite préventive ; null : aucun. */
  visite: number | null;
  heureDebut: string;
  heureFin: string;
  /** null = suit la détection automatique d'après le jour et les heures. */
  astreinte: boolean | null;
  trajetMinutes?: number;
  pieces: Piece[];
  /** Photos déjà enregistrées que l'auteur garde. */
  photosGardees: string[];
  clientPresent: boolean | null;
  /** Facturation du rapport ; absent : sans facturation. */
  facture?: SaisieFacture;
  /** Nom du technicien porté par le rapport. */
  technicien?: string;
};

/** Ce que porte le brouillon au moment de la reprise (le type et les photos enregistrées restent ceux du rapport). */
export type AjoutEnAttente = Omit<SaisieEditable, "type" | "photosGardees">;

/** Texte enregistré complété par la saisie : rien de ce qui est enregistré n'est retiré ni répété. */
export function reporterTexte(enregistre: string, saisi: string): string {
  const garde = enregistre.trim();
  const ajout = saisi.trim();
  if (!ajout || garde.includes(ajout)) return enregistre;
  if (!garde || ajout.includes(garde)) return ajout;
  const presentes = new Set(garde.split("\n").map((l) => l.trim()));
  const nouvelles = ajout.split("\n").filter((l) => !presentes.has(l.trim())).join("\n").trim();
  return nouvelles ? `${garde}\n${nouvelles}` : enregistre;
}

/** Pièces enregistrées, complétées par celles du brouillon : chaque ligne enregistrée n'est rapprochée qu'une fois. */
function reporterPieces(enregistrees: readonly Piece[], saisies: readonly Piece[]): { pieces: Piece[]; change: boolean } {
  const pieces = enregistrees.map((p) => ({ ...p }));
  const prises = new Set<number>();
  let change = false;
  for (const s of saisies) {
    const reference = normaliserReference(s.reference);
    if (!reference) continue;
    const libre = (p: Piece, rang: number) => !prises.has(rang) && normaliserReference(p.reference) === reference;
    // D'abord la ligne du même robot ; une pièce du brouillon sans robot choisi accepte n'importe lequel.
    let rang = pieces.findIndex((p, n) => libre(p, n) && p.equipementId === s.equipementId);
    if (rang < 0 && s.equipementId === undefined) rang = pieces.findIndex(libre);
    const p = pieces[rang];
    if (!p) {
      prises.add(pieces.push({ ...s }) - 1);
      change = true;
      continue;
    }
    prises.add(rang);
    const quantite = Math.max(p.quantite, s.quantite);
    const aRecommander = p.aRecommander || s.aRecommander;
    // Choix de facturation fait à la main dans le brouillon : la coupure a pu empêcher de l'enregistrer.
    const facture = s.aFacturer === undefined ? null : { aFacturer: s.aFacturer, tempsFacturableMinutes: s.aFacturer ? (s.tempsFacturableMinutes ?? 0) : 0 };
    if (quantite !== p.quantite || aRecommander !== p.aRecommander || (facture && (facture.aFacturer !== p.aFacturer || facture.tempsFacturableMinutes !== (p.tempsFacturableMinutes ?? 0)))) change = true;
    pieces[rang] = { ...p, quantite, aRecommander, ...facture, ...(s.empruntA ? { empruntA: s.empruntA } : {}) };
  }
  return { pieces, change };
}

const minutesSaisies = (s: { heures: string; minutes: string }) => (Number(s.heures) || 0) * 60 + (Number(s.minutes) || 0);

/**
 * Facturation du brouillon reportée sur le rapport retrouvé ; null : rien à changer. Un rapport encore sans facturation
 * vient d'un envoi interrompu avant la fin : il reprend celle du brouillon. Sinon rien d'enregistré n'est retiré.
 */
function reporterFacture(enregistre: SaisieFacture | undefined, saisie: SaisieFacture): SaisieFacture | null {
  if (!enregistre) return saisie;
  const voulu = { ...enregistre };
  if (saisie.tout !== null) voulu.tout = saisie.tout;
  const horsRobot = saisie.horsRobot && Boolean(saisie.type || saisie.description.trim() || saisie.minutes);
  if (horsRobot) Object.assign(voulu, { horsRobot: true, type: saisie.type || "Autre", precision: saisie.precision, description: saisie.description, minutes: saisie.minutes });
  else if (saisie.tout && saisie.type) Object.assign(voulu, { type: saisie.type, precision: saisie.precision });
  return JSON.stringify(voulu) === JSON.stringify(enregistre) ? null : voulu;
}

/**
 * Saisie proposée à la modification : le rapport enregistré, plus ce que le brouillon apporte.
 * Les textes, pièces et robots s'ajoutent ; une valeur simple (date, temps, astreinte, présence, visite) n'est reprise
 * que si le brouillon en porte une différente. `reportes` nomme ce qui a changé, pour que le technicien le vérifie.
 */
export function reporterAjout(enregistre: SaisieEditable, ajout: AjoutEnAttente): { saisie: SaisieEditable; reportes: string[] } {
  const saisie: SaisieEditable = { ...enregistre };
  const reportes: string[] = [];
  const reprendre = (libelle: string, valeurs: Partial<SaisieEditable>) => {
    Object.assign(saisie, valeurs);
    reportes.push(libelle);
  };
  const conseil = enregistre.type === "conseil_performance";

  const compteRendu = reporterTexte(enregistre.compteRendu, ajout.compteRendu);
  if (compteRendu !== enregistre.compteRendu) reprendre(conseil ? "conseils" : "compte-rendu", { compteRendu });
  const remarques = reporterTexte(enregistre.remarques, ajout.remarques);
  if (remarques !== enregistre.remarques) reprendre("remarques", { remarques });

  const robots = [...new Set([...enregistre.equipementIds, ...ajout.equipementIds])];
  const autre = enregistre.autre || ajout.autre;
  const autreLibelle = reporterTexte(enregistre.autreLibelle, ajout.autreLibelle).replace(/\n/g, " / ").slice(0, AUTRE_LIBELLE_MAX);
  if (robots.length !== enregistre.equipementIds.length || autre !== enregistre.autre || autreLibelle !== enregistre.autreLibelle) reprendre("robots", { equipementIds: robots, autre, autreLibelle });

  if (!conseil) {
    const { pieces, change } = reporterPieces(enregistre.pieces, ajout.pieces);
    saisie.pieces = pieces;
    if (change) reportes.push("pièces");
  }
  const facture = !conseil && ajout.facture ? reporterFacture(enregistre.facture, ajout.facture) : null;
  if (facture) reprendre("facturation", { facture });
  if (ajout.technicien?.trim() && ajout.technicien !== enregistre.technicien) reprendre("technicien", { technicien: ajout.technicien });
  if (ajout.date && ajout.date !== enregistre.date) reprendre("date", { date: ajout.date });
  const duree = minutesSaisies(ajout);
  if (duree > 0 && duree !== minutesSaisies(enregistre)) reprendre("temps passé", { heures: String(Math.floor(duree / 60)), minutes: String(duree % 60) });
  if (!conseil) {
    if (ajout.astreinte !== null && ajout.astreinte !== enregistre.astreinte) reprendre("astreinte", { astreinte: ajout.astreinte });
    const heureDebut = ajout.astreinte ? (reconnaitreHeure(ajout.heureDebut) ?? "") : "";
    const heureFin = ajout.astreinte ? (reconnaitreHeure(ajout.heureFin) ?? "") : "";
    if ((heureDebut && heureDebut !== enregistre.heureDebut) || (heureFin && heureFin !== enregistre.heureFin))
      reprendre("horaires", { heureDebut: heureDebut || enregistre.heureDebut, heureFin: heureFin || enregistre.heureFin });
    if ((ajout.trajetMinutes ?? 0) > 0 && ajout.trajetMinutes !== enregistre.trajetMinutes) reprendre("temps de trajet", { trajetMinutes: ajout.trajetMinutes ?? 0 });
    if (ajout.clientPresent !== null && ajout.clientPresent !== enregistre.clientPresent) reprendre("client présent", { clientPresent: ajout.clientPresent });
    if (ajout.visite !== null && ajout.visite !== enregistre.visite) reprendre("numéro de visite", { visite: ajout.visite });
  }
  return { saisie, reportes };
}
