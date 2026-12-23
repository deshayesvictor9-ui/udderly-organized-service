// Règles de « Pièces reçues / Stock camion » : suivi personnel des pièces commandées et du stock du camion.
import { normaliserReference, sansAccents } from "./traite";

/** Une pièce commandée lors d'une intervention, attendue (ou déjà reçue) par le technicien. */
export type CommandeCamion = { id: string; reference: string; designation: string; quantite: number; recue: boolean; creeLe: string; recueLe: string | null; fermeNom: string };
/** Une référence présente dans le camion (quantité 0 : rupture). */
export type LigneStock = { id: string; reference: string; designation: string; quantite: number; majLe: string };
/** Une pièce repérée par sa clé stable, quantités d'une même pièce additionnées. */
export type PieceSuivie = { cle: string; partId: string | null; reference: string; designation: string; quantite: number };
export type PieceSaisie = { reference: string; designation: string; quantite: number };
export type VueStock = "a-recevoir" | "stock";

/** Clé stable d'une pièce : sa fiche catalogue si elle existe, sinon sa référence normalisée, sinon son nom normalisé. */
export function clePiece(p: { partId?: string | null; reference: string; designation: string }): string {
  if (p.partId) return p.partId;
  const ref = normaliserReference(p.reference);
  if (ref) return `ref:${ref}`;
  return `name:${sansAccents(p.designation).replace(/\s+/g, " ").trim()}`;
}

function grouper(pieces: readonly PieceSaisie[], idCatalogue: (reference: string) => string | null): PieceSuivie[] {
  const parCle = new Map<string, PieceSuivie>();
  for (const p of pieces) {
    const reference = p.reference.trim();
    const designation = p.designation.trim();
    const quantite = Math.round(p.quantite);
    if ((!reference && !designation) || !(quantite > 0)) continue;
    const partId = reference ? idCatalogue(reference) : null;
    const cle = clePiece({ partId, reference, designation });
    const deja = parCle.get(cle);
    if (deja) deja.quantite += quantite;
    else parCle.set(cle, { cle, partId, reference, designation: designation || reference, quantite });
  }
  return [...parCle.values()];
}

/** Pièces cochées « À commander » d'une intervention : une ligne par pièce (les lignes de plusieurs robots s'additionnent). */
export function commandesVoulues(pieces: readonly (PieceSaisie & { aRecommander: boolean })[], idCatalogue: (reference: string) => string | null): PieceSuivie[] {
  return grouper(pieces.filter((p) => p.aRecommander), idCatalogue);
}

/** Pièces posées qui sortent du camion du technicien : tout sauf ce qui a été emprunté à un collègue. */
export function posesHorsEmprunt(pieces: readonly PieceSaisie[], emprunts: readonly { reference: string; quantite: number }[], idCatalogue: (reference: string) => string | null): PieceSuivie[] {
  const pretees = new Map<string, number>();
  for (const e of emprunts) pretees.set(normaliserReference(e.reference), (pretees.get(normaliserReference(e.reference)) ?? 0) + e.quantite);
  return grouper(pieces, idCatalogue).flatMap((p) => {
    const quantite = p.quantite - (pretees.get(normaliserReference(p.reference)) ?? 0);
    return quantite > 0 ? [{ ...p, quantite }] : [];
  });
}

/**
 * Ce qu'il faut écrire pour que les « pièces à recevoir » d'une intervention suivent ses pièces « À commander » :
 * jamais de doublon (rejouer l'envoi ou modifier la fiche), une pièce déjà reçue n'est jamais recréée ni touchée.
 */
export function planCommandes(existantes: readonly { id: string; cle: string; quantite: number; recue: boolean }[], voulues: readonly PieceSuivie[]): { ajouter: PieceSuivie[]; modifier: { id: string; quantite: number }[]; retirer: string[] } {
  const ajouter: PieceSuivie[] = [];
  const modifier: { id: string; quantite: number }[] = [];
  const gardees = new Set<string>();
  for (const v of voulues) {
    const memes = existantes.filter((e) => e.cle === v.cle);
    if (memes.length === 0) {
      ajouter.push(v);
      continue;
    }
    const attente = memes.find((e) => !e.recue);
    if (!attente) continue;
    gardees.add(attente.id);
    if (attente.quantite !== v.quantite) modifier.push({ id: attente.id, quantite: v.quantite });
  }
  return { ajouter, modifier, retirer: existantes.filter((e) => !e.recue && !gardees.has(e.id)).map((e) => e.id) };
}

/** Quantité du camion après une entrée ou une sortie : jamais négative. */
export function stockApres(quantite: number, delta: number): number {
  return Math.max(0, Math.round(quantite) + Math.round(delta));
}

/** Recherche par référence ou désignation ; `tout` montre aussi les références tombées à 0 (ruptures camion). */
export function filtrerStock(lignes: readonly LigneStock[], recherche: string, tout: boolean): LigneStock[] {
  const q = sansAccents(recherche.trim());
  const qRef = normaliserReference(recherche);
  return lignes.filter((l) => (tout || l.quantite > 0) && (!q || sansAccents(`${l.reference} ${l.designation}`).includes(q) || (qRef !== "" && normaliserReference(l.reference).includes(qRef))));
}

/** « 2 × 92745101 — Électrovanne ». */
export function libellePieceCamion(p: PieceSaisie): string {
  const nom = [p.reference.trim(), p.designation.trim() !== p.reference.trim() ? p.designation.trim() : ""].filter(Boolean).join(" — ");
  return `${p.quantite} × ${nom || "pièce"}`;
}

/** Question de la deuxième étape, avant de valider une réception. */
export function phraseReception(p: PieceSaisie): string {
  return `Confirmer que vous avez bien reçu ${libellePieceCamion(p)} et que vous la mettez dans votre camion ?`;
}
