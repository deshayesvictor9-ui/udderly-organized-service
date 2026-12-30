// Pièces posées, garanties, catalogue, recherche, commandes et pièces à redonner.

import type { Equipement, Intervention, Piece, PieceCatalogue, PreteurPiece, Role } from "./commun";
import { ALERTE_DEFAUT, AUTRE_EQUIPEMENT, ajouterMois, concerneRobot, formatDateCourte, normaliserReference, prenomDe, robotsDe, sansAccents, trierParDateDesc } from "./commun";
import { minutesPropres, pieceAFacturer, type RegleFacturation } from "./facturation";
import type { Precision, Robots } from "./interne";
import { joursEntre } from "./interne";

// ---------------------------------------------------------------------------
// Quantités
// ---------------------------------------------------------------------------

/** Boutons − / + d'une pièce : jamais sous 1 (la corbeille seule retire la pièce). */
export function quantiteAjustee(actuelle: number, delta: number): number {
  const base = Number.isFinite(actuelle) && actuelle >= 1 ? Math.round(actuelle) : 1;
  return Math.max(1, base + delta);
}

export function aRecommander(i: Pick<Intervention, "pieces">): boolean {
  return i.pieces.some((p) => p.aRecommander);
}

// ---------------------------------------------------------------------------
// Garantie constructeur (1 an à partir de la mise en route)
// ---------------------------------------------------------------------------

/** Premier jour hors garantie : mise en route + 1 an. */
export function finGarantie(miseEnRoute: string): string {
  return ajouterMois(miseEnRoute, 12);
}

/** Sous garantie à la date `jour` : mise en route renseignée ET jour strictement avant mise en route + 1 an. */
export function sousGarantie(miseEnRoute: string | null | undefined, jour: string): boolean {
  return Boolean(miseEnRoute) && jour < finGarantie(miseEnRoute as string);
}

/** Intervention "GARANTIE" : robot sous garantie à la date de l'intervention, ou au moins une pièce marquée sous garantie. */
export function interventionSousGarantie(i: Pick<Intervention, "date" | "pieces" | "toutFacturer">, equipement: Partial<Pick<Equipement, "miseEnRoute">> | undefined): boolean {
  return (i.toutFacturer !== true && sousGarantie(equipement?.miseEnRoute, i.date)) || i.pieces.some((p) => p.sousGarantie === true);
}

// ---------------------------------------------------------------------------
// Pièces par robot et garantie « pièce de moins d'un an »
// ---------------------------------------------------------------------------

/** Une même pièce reposée sur le même robot strictement moins de 365 jours après la pose précédente passe en garantie. */
export const JOURS_GARANTIE_PIECE = 365;

export const BADGE_PIECE_MOINS_UN_AN = "Pièce < 1 an";

type Pose = Pick<Intervention, "id" | "date" | "equipementId" | "pieces"> & { equipementIds?: readonly string[] | undefined; autreLibelle?: string | undefined };

/** Robot d'une pièce déjà enregistrée : celui de la ligne, sinon (anciennes fiches) le seul robot de l'intervention ; undefined : inconnu. */
export function robotDePiece(p: Pick<Piece, "equipementId">, i: Robots & Precision): string | null | undefined {
  if (p.equipementId !== undefined) return p.equipementId;
  const ids = robotsDe(i);
  if (ids.length === 0) return null;
  return ids.length === 1 && !i.autreLibelle?.trim() ? ids[0] : undefined;
}

/**
 * Date de la dernière pose de cette même pièce (référence normalisée, anciennes références comprises) sur CE robot,
 * strictement moins de 365 jours avant `date` (jamais après) ; null s'il n'y en a pas. `exclureId` : l'intervention en cours de modification.
 */
export function posePrecedente(
  historique: readonly Pose[],
  reference: string,
  equipementId: string,
  date: string,
  exclureId?: string | null,
  remplacements?: ReadonlyMap<string, string>,
): string | null {
  const cle = (r: string) => {
    const ref = normaliserReference(r);
    return remplacements?.get(ref) ?? ref;
  };
  const ref = cle(reference);
  if (!ref || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  let trouvee: string | null = null;
  for (const i of historique) {
    if (i.id === exclureId || i.date > date) continue;
    const ecart = joursEntre(i.date, date);
    if (!(ecart >= 0 && ecart < JOURS_GARANTIE_PIECE)) continue;
    if (!i.pieces.some((p) => cle(p.reference) === ref && robotDePiece(p, i) === equipementId)) continue;
    if (trouvee === null || i.date > trouvee) trouvee = i.date;
  }
  return trouvee;
}

/** Ce qu'il faut pour situer et juger les pièces d'une intervention en cours de saisie. */
export type ContextePieces = {
  /** Robots cochés sur l'intervention, dans l'ordre affiché. */
  robots: readonly Pick<Equipement, "id" | "nom" | "miseEnRoute">[];
  /** « Autre (hors robot) » est coché. */
  autre: boolean;
  date: string;
  /** Historique complet des robots cochés. */
  historique: readonly Pose[];
  exclureId?: string | null;
  remplacements?: ReadonlyMap<string, string>;
  /** Facturation active : la case « Garantie » laisse la place au choix « Garantie / À facturer ». */
  facturation?: RegleFacturation;
};

export type EtatPiece = {
  /** Robot retenu pour la pièce ; null : « Autre (hors robot) ». */
  equipementId: string | null;
  robot: string;
  /** Pose de moins d'un an sur ce robot, null sinon. */
  posePrecedente: string | null;
  /** Case « Garantie » : le choix fait à la main, sinon pose de moins d'un an ou robot sous garantie constructeur. */
  sousGarantie: boolean;
  /** Statut de facturation ; null quand la facturation n'est pas active. */
  aFacturer: boolean | null;
};

/** Cible d'une pièce parmi celles cochées : son robot s'il l'est encore, sinon « Autre » s'il a été choisi, sinon le premier robot coché. */
export function ciblePiece(p: Pick<Piece, "equipementId">, c: Pick<ContextePieces, "robots" | "autre">): string | null {
  if (typeof p.equipementId === "string" && c.robots.some((r) => r.id === p.equipementId)) return p.equipementId;
  if (p.equipementId === null && c.autre) return null;
  return c.robots[0]?.id ?? null;
}

/** Une cible décochée perd ses pièces ; aucune réattribution au robot restant. */
export function piecesDesCibles(pieces: readonly Piece[], robots: readonly string[], autre: boolean): Piece[] {
  return pieces.filter((p) => p.equipementId === undefined || (p.equipementId === null ? autre : robots.includes(p.equipementId)));
}

export function etatPiece(p: Piece, c: ContextePieces): EtatPiece {
  const equipementId = ciblePiece(p, c);
  const robot = equipementId ? c.robots.find((r) => r.id === equipementId) : undefined;
  const precedente = equipementId && p.reference.trim() ? posePrecedente(c.historique, p.reference, equipementId, c.date, c.exclureId, c.remplacements) : null;
  // Facturation active : un seul choix décide des deux, une pièce à facturer n'est jamais « sous garantie ».
  const aFacturer = c.facturation ? pieceAFacturer(p, equipementId, c.facturation) : null;
  return {
    equipementId,
    robot: robot?.nom ?? AUTRE_EQUIPEMENT,
    posePrecedente: precedente,
    sousGarantie: aFacturer === null ? (p.sousGarantie ?? (precedente !== null || sousGarantie(robot?.miseEnRoute, c.date))) : !aFacturer,
    aFacturer,
  };
}

/**
 * Pièces affichées dans le formulaire : les lignes d'une même référence (une par robot) forment une seule pièce.
 * Renvoie les numéros de ligne de chaque pièce. `isole` : lignes dont la référence est en cours de saisie,
 * gardées ensemble et à part pour ne pas se mélanger à une autre pièce pendant la frappe.
 */
export function grouperPieces(pieces: readonly Pick<Piece, "reference">[], isole: readonly number[] = []): number[][] {
  const groupes: number[][] = [];
  const parRef = new Map<string, number[]>();
  let aPart: number[] | undefined;
  pieces.forEach((p, n) => {
    if (isole.includes(n)) {
      if (!aPart) groupes.push((aPart = []));
      aPart.push(n);
      return;
    }
    const ref = normaliserReference(p.reference);
    const existant = ref ? parRef.get(ref) : undefined;
    if (existant) return void existant.push(n);
    const nouveau = [n];
    if (ref) parRef.set(ref, nouveau);
    groupes.push(nouveau);
  });
  return groupes;
}

/** Pièces prêtes à enregistrer : lignes sans référence écartées, robot, garantie et pose précédente fixés. */
export function piecesAEnregistrer(pieces: readonly Piece[], c: ContextePieces): (Piece & { equipementId: string | null; sousGarantie: boolean; garantieAuto: boolean; posePrecedente: string | null })[] {
  if (pieces.some((p) => !p.reference.trim())) throw new Error("Renseignez la référence de chaque pièce avant de valider l’intervention.");
  return pieces
    .filter((p) => p.equipementId === undefined || p.equipementId === null || c.robots.some((r) => r.id === p.equipementId))
    .map((p) => {
      const e = etatPiece(p, c);
      const auto = e.posePrecedente !== null && e.sousGarantie;
      return {
        reference: p.reference.trim(),
        designation: p.designation.trim(),
        quantite: Math.max(1, Math.round(p.quantite) || 1),
        aRecommander: p.aRecommander,
        equipementId: e.equipementId,
        sousGarantie: e.sousGarantie,
        garantieAuto: auto,
        posePrecedente: auto ? e.posePrecedente : null,
        // Quand la durée totale est facturée, aucun temps par pièce.
        ...(e.aFacturer === null ? {} : { aFacturer: e.aFacturer, tempsFacturableMinutes: e.aFacturer && !c.facturation?.dureeComptee ? minutesPropres(p.tempsFacturableMinutes) : 0 }),
      };
    });
}

/** Au moins une pièce passée en garantie parce qu'elle avait moins d'un an sur son robot. */
export function aPieceMoinsUnAn(i: Pick<Intervention, "pieces">): boolean {
  return i.pieces.some((p) => p.garantieAuto === true);
}

/** « Déjà posée le 12/04/2026 sur VMS 1 » ; "" sans pose précédente. */
export function rappelPosePrecedente(date: string | null | undefined, robot?: string): string {
  return date ? `Déjà posée le ${formatDateCourte(date)}${robot ? ` sur ${robot}` : ""}` : "";
}

/**
 * Interventions concernant ce robot, avec seulement les pièces posées sur lui (ou dont le robot n'est pas précisé) :
 * une pièce posée sur le robot voisin lors de la même intervention ne compte pas dans ses pannes récurrentes.
 */
export function interventionsDuRobot<T extends Robots & Pick<Intervention, "pieces"> & Precision>(interventions: readonly T[], equipementId: string): T[] {
  return interventions
    .filter((i) => concerneRobot(i, equipementId))
    .map((i) => {
      const pieces = i.pieces.filter((p) => {
        const robot = robotDePiece(p, i);
        return robot === undefined || robot === equipementId;
      });
      return pieces.length === i.pieces.length ? i : { ...i, pieces };
    });
}

export function nombrePieces(i: Pick<Intervention, "pieces">): number {
  return i.pieces.reduce((n, p) => n + p.quantite, 0);
}

export type Recurrence = {
  reference: string;
  nombre: number;
  remplacements: { date: string; technicien: string }[];
};

/**
 * Pannes récurrentes d'un équipement : une même référence de pièce (normalisée) posée lors d'au
 * moins `regle.min` interventions sur les `regle.jours` derniers jours (2 et 90 par défaut,
 * réglables par concession). Liste vide s'il n'y a aucune récurrence.
 * `interventions` : celles de CET équipement uniquement.
 */
export function pannesRecurrentes(
  interventions: Pick<Intervention, "date" | "technicien" | "pieces">[],
  jour: string,
  regle: { min: number; jours: number } = ALERTE_DEFAUT,
  /** Ancienne référence -> nouvelle (voir `tableRemplacements`) : les deux sont comptées ensemble. */
  remplacements?: ReadonlyMap<string, string>,
): Recurrence[] {
  const min = Math.max(2, Math.round(regle.min) || ALERTE_DEFAUT.min);
  const jours = Math.max(1, Math.round(regle.jours) || ALERTE_DEFAUT.jours);
  const limite = new Date(`${jour}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - jours);
  const debut = limite.toISOString().slice(0, 10);
  const parRef = new Map<string, { date: string; technicien: string }[]>();
  for (const i of interventions) {
    if (i.date < debut || i.date > jour) continue;
    const refs = new Set(
      i.pieces
        .map((p) => {
          const ref = normaliserReference(p.reference);
          return remplacements?.get(ref) ?? ref;
        })
        .filter(Boolean),
    );
    for (const ref of refs) {
      const liste = parRef.get(ref) ?? [];
      liste.push({ date: i.date, technicien: i.technicien });
      parRef.set(ref, liste);
    }
  }
  return [...parRef]
    .filter(([, liste]) => liste.length >= min)
    .map(([reference, liste]) => ({
      reference,
      nombre: liste.length,
      remplacements: trierParDateDesc(liste),
    }))
    .sort((a, b) => b.nombre - a.nombre || a.reference.localeCompare(b.reference));
}

// ---------------------------------------------------------------------------
// Catalogue de pièces (codes-barres)
// ---------------------------------------------------------------------------

export type LigneCatalogue = Omit<PieceCatalogue, "id">;

export function filtrerCatalogue<T extends LigneCatalogue>(catalogue: T[], recherche: string): T[] {
  const q = sansAccents(recherche.trim());
  if (!q) return catalogue;
  return catalogue.filter((p) => sansAccents(`${p.codeBarres} ${p.reference} ${p.designation} ${p.anciennesRefs ?? ""}`).includes(q));
}

export function trouverParCodeBarres<T extends LigneCatalogue>(catalogue: T[], code: string): T | undefined {
  const c = code.trim();
  return c ? catalogue.find((p) => p.codeBarres === c) : undefined;
}

/** Suggestions pendant la saisie d'une référence ou d'une désignation : une ligne par référence. */
export function suggererPieces<T extends LigneCatalogue>(catalogue: T[], texte: string, max = 5): T[] {
  const q = sansAccents(texte.trim());
  if (!q) return [];
  const qRef = normaliserReference(texte);
  const vues = new Set<string>();
  const debut: T[] = [];
  const reste: T[] = [];
  for (const p of catalogue) {
    const ref = normaliserReference(p.reference);
    if (vues.has(ref)) continue;
    if (qRef && ref.startsWith(qRef)) debut.push(p);
    else if (sansAccents(`${p.reference} ${p.designation}`).includes(q) || (qRef && ref.includes(qRef))) reste.push(p);
    else continue;
    vues.add(ref);
  }
  return [...debut, ...reste].slice(0, max);
}

/**
 * Ajoute à l'intervention une pièce venue d'un scan. Si sa référence y est déjà, aucune ligne
 * n'est créée : la quantité de la ligne existante augmente de 1 (`quantite` renvoie le nouveau total).
 * `ligne` : numéro de la ligne à remplir quand le scan vient du bouton d'une ligne existante.
 */
export function ajouterPieceScannee(
  pieces: Piece[],
  piece: { reference: string; designation: string },
  aRecommanderParDefaut: boolean,
  ligne?: number,
  /** Plusieurs cibles cochées (robots, « Autre ») : une référence déjà présente va d'abord sur la cible qui ne l'a pas encore. */
  cibles?: Pick<ContextePieces, "robots" | "autre">,
): { pieces: Piece[]; quantite: number | null; /** Cible de la nouvelle ligne quand plusieurs sont cochées. */ cible?: string | null } {
  const ref = normaliserReference(piece.reference);
  const deja = ref ? pieces.findIndex((p) => normaliserReference(p.reference) === ref) : -1;
  const toutes: (string | null)[] = cibles ? [...cibles.robots.map((r) => r.id), ...(cibles.autre ? [null] : [])] : [];
  if (cibles && toutes.length > 1 && ligne === undefined) {
    const prises = new Set(pieces.filter((p) => normaliserReference(p.reference) === ref).map((p) => ciblePiece(p, cibles)));
    const libre = toutes.find((c) => !prises.has(c));
    if (deja < 0 || libre !== undefined) {
      const cible = libre ?? toutes[0] ?? null;
      return { pieces: [...pieces, { reference: piece.reference, designation: piece.designation, quantite: 1, aRecommander: aRecommanderParDefaut, equipementId: cible }], quantite: null, cible };
    }
  }
  if (deja >= 0) {
    const quantite = Math.max(1, pieces[deja]?.quantite || 1) + 1;
    return { pieces: pieces.map((p, n) => (n === deja ? { ...p, quantite } : p)), quantite };
  }
  if (ligne !== undefined && pieces[ligne]) {
    return {
      pieces: pieces.map((p, n) => (n === ligne ? { ...p, reference: piece.reference, designation: piece.designation || p.designation } : p)),
      quantite: null,
    };
  }
  return {
    pieces: [...pieces, { reference: piece.reference, designation: piece.designation, quantite: 1, aRecommander: aRecommanderParDefaut }],
    quantite: null,
  };
}

/** Complète depuis le catalogue la désignation des pièces qui n'en ont pas (dictée vocale). */
export function completerDesignations(pieces: Piece[], catalogue: LigneCatalogue[]): Piece[] {
  if (catalogue.length === 0) return pieces;
  const parRef = new Map<string, string>();
  for (const c of catalogue) {
    const ref = normaliserReference(c.reference);
    if (ref && c.designation && !parRef.has(ref)) parRef.set(ref, c.designation);
  }
  return pieces.map((p) => (p.designation.trim() ? p : { ...p, designation: parRef.get(normaliserReference(p.reference)) ?? "" }));
}

/** Rapport : complète seulement les noms absents, sans changer la référence posée ni charger tout le catalogue. */
export async function completerPiecesDuRapport(
  pieces: Piece[],
  catalogue: LigneCatalogue[],
  chercher?: (reference: string, codeBarres: string) => Promise<LigneCatalogue | null>,
): Promise<Piece[]> {
  const completees = completerDesignations(pieces, catalogue);
  const recherches = new Map<string, Promise<LigneCatalogue | null>>();
  return Promise.all(completees.map(async (p) => {
    if (p.designation.trim() || !p.reference.trim() || !chercher) return p;
    const cle = normaliserReference(p.reference);
    let recherche = recherches.get(cle);
    if (!recherche) {
      recherche = chercher(p.reference, "").catch(() => null);
      recherches.set(cle, recherche);
    }
    const trouvee = await recherche;
    return trouvee && normaliserReference(trouvee.reference) === cle && trouvee.designation.trim()
      ? { ...p, designation: trouvee.designation.trim() }
      : p;
  }));
}

/** Lit un fichier CSV en UTF-8, ou en Windows-1252 (export Excel) si ce n'est pas de l'UTF-8 valide. */
export function decoderCsv(octets: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(octets);
  } catch {
    return new TextDecoder("windows-1252").decode(octets);
  }
}

function lignesCsv(texte: string, separateur: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let guillemets = false;
  for (let n = 0; n < texte.length; n++) {
    const c = texte[n];
    if (guillemets) {
      if (c === '"' && texte[n + 1] === '"') {
        champ += '"';
        n++;
      } else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"' && champ === "") guillemets = true;
    else if (c === separateur) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texte[n + 1] === "\n") n++;
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  if (champ !== "" || ligne.length > 0) {
    ligne.push(champ);
    lignes.push(ligne);
  }
  return lignes.filter((l) => l.some((c) => c.trim() !== ""));
}

const COLONNES_CSV = {
  codeBarres: ["barcode", "codebarres", "codebarre", "ean", "code"],
  reference: ["partref", "reference", "ref", "referencepiece"],
  designation: ["partname", "designation", "nom", "libelle", "description"],
  anciennesRefs: ["oldrefs", "oldref", "anciennesreferences", "anciennereference", "anciennesrefs", "ancienneref"],
} as const;

export type ImportCsv = { lignes: LigneCatalogue[]; ignorees: number; erreur: string };

/**
 * Lit un catalogue au format CSV : séparateur `;` ou `,` détecté tout seul, colonnes
 * barcode / part_ref / part_name ou code_barres / reference / designation.
 * Un même code-barres présent plusieurs fois ne garde que sa dernière ligne.
 * Colonne facultative old_refs (ou anciennes_references) : anciennes références de la pièce.
 */
export function analyserCsvCatalogue(texte: string): ImportCsv {
  const propre = texte.replace(/^\uFEFF/, "");
  const premiere = propre.split(/\r?\n/, 1)[0] ?? "";
  const separateur = (premiere.match(/;/g)?.length ?? 0) >= (premiere.match(/,/g)?.length ?? 0) ? ";" : ",";
  const [entete, ...corps] = lignesCsv(propre, separateur);
  if (!entete) return { lignes: [], ignorees: 0, erreur: "Le fichier est vide." };
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const colonne = (noms: readonly string[]) => cles.findIndex((c) => noms.includes(c));
  const iCode = colonne(COLONNES_CSV.codeBarres);
  const iRef = colonne(COLONNES_CSV.reference);
  const iNom = colonne(COLONNES_CSV.designation);
  const iAnciennes = colonne(COLONNES_CSV.anciennesRefs);
  if (iCode < 0 || iRef < 0) {
    return { lignes: [], ignorees: 0, erreur: "Colonnes introuvables : il faut au moins « barcode » (ou « code_barres ») et « part_ref » (ou « reference »)." };
  }
  const parCode = new Map<string, LigneCatalogue>();
  let ignorees = 0;
  for (const l of corps) {
    const codeBarres = (l[iCode] ?? "").trim().slice(0, 200);
    const reference = (l[iRef] ?? "").trim().slice(0, 200);
    if (!codeBarres || !reference) {
      ignorees++;
      continue;
    }
    // Colonne présente : une case vide efface les anciennes références. Colonne absente : elles ne sont pas touchées.
    const anciennesRefs = iAnciennes >= 0 ? formaterAnciennesRefs(l[iAnciennes] ?? "").slice(0, 1000) : undefined;
    parCode.set(codeBarres, {
      codeBarres,
      reference,
      designation: (iNom >= 0 ? (l[iNom] ?? "") : "").trim().slice(0, 300),
      ...(anciennesRefs !== undefined ? { anciennesRefs } : {}),
    });
  }
  return { lignes: [...parCode.values()], ignorees, erreur: "" };
}

/** Catalogue au format CSV (séparateur `;`, relisible par l'import). */
export function exporterCsvCatalogue(catalogue: LigneCatalogue[]): string {
  const champ = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [["barcode", "part_ref", "part_name", "old_refs"], ...catalogue.map((p) => [p.codeBarres, p.reference, p.designation, p.anciennesRefs ?? ""])]
    .map((l) => l.map(champ).join(";"))
    .join("\r\n");
}

// ---------------------------------------------------------------------------
// Anciennes références ↔ nouvelle référence
// ---------------------------------------------------------------------------

/** "90128130, 1790128130" -> ["90128130", "1790128130"] (références normalisées, sans doublon). */
export function listeAnciennesRefs(texte: string | undefined): string[] {
  return [...new Set((texte ?? "").split(/[,;\n]/).map(normaliserReference).filter(Boolean))];
}

/** Saisie remise au propre avant enregistrement : "a ;b,, c" -> "a, b, c". */
export function formaterAnciennesRefs(texte: string): string {
  return texte
    .split(/[,;\n]/)
    .map((r) => r.trim())
    .filter(Boolean)
    .join(", ");
}

/** Pièce du catalogue qui remplace cette référence (présente dans ses anciennes références), s'il y en a une. */
export function remplacementDe<T extends LigneCatalogue>(catalogue: T[], reference: string): T | undefined {
  const ref = normaliserReference(reference);
  if (!ref) return undefined;
  return catalogue.find((p) => normaliserReference(p.reference) !== ref && listeAnciennesRefs(p.anciennesRefs).includes(ref));
}

/** Table "ancienne référence -> nouvelle référence" du catalogue, pour le détecteur de pannes récurrentes. */
export function tableRemplacements(catalogue: LigneCatalogue[]): Map<string, string> {
  const table = new Map<string, string>();
  for (const p of catalogue) {
    const nouvelle = normaliserReference(p.reference);
    if (!nouvelle) continue;
    for (const ancienne of listeAnciennesRefs(p.anciennesRefs)) if (ancienne !== nouvelle && !table.has(ancienne)) table.set(ancienne, nouvelle);
  }
  return table;
}

// ---------------------------------------------------------------------------
// Secrétariat : récapitulatif des pièces à commander
// ---------------------------------------------------------------------------

export type LigneCommande = { reference: string; designation: string; quantite: number; fermes: string[] };

/**
 * Panier groupé : pièces « À recommander » des rapports pas encore saisis dans Codial, cumulées par référence
 * (à défaut par désignation), avec la quantité totale et les fermes concernées.
 */
export function recapCommandes(lignes: { i: Pick<Intervention, "pieces" | "saisiCodial">; ferme: string }[]): LigneCommande[] {
  const parCle = new Map<string, LigneCommande>();
  for (const { i, ferme } of lignes) {
    if (i.saisiCodial) continue;
    for (const p of i.pieces) {
      if (!p.aRecommander) continue;
      const cle = normaliserReference(p.reference) || `nom:${sansAccents(p.designation.trim())}`;
      const ligne = parCle.get(cle) ?? { reference: p.reference.trim(), designation: "", quantite: 0, fermes: [] };
      ligne.quantite += Math.max(1, p.quantite || 1);
      if (!ligne.designation && p.designation.trim()) ligne.designation = p.designation.trim();
      if (ferme && ferme !== "—" && !ligne.fermes.includes(ferme)) ligne.fermes.push(ferme);
      parCle.set(cle, ligne);
    }
  }
  return [...parCle.values()]
    .map((l) => ({ ...l, fermes: [...l.fermes].sort((a, b) => a.localeCompare(b, "fr")) }))
    .sort((a, b) => (a.reference || a.designation).localeCompare(b.reference || b.designation, "fr", { numeric: true }));
}

/** Texte du récapitulatif à coller dans Codial ou à envoyer au magasinier : une pièce par ligne. */
export function texteRecapCommandes(recap: LigneCommande[]): string {
  return recap
    .map((l) => `${l.reference || "(sans référence)"} x ${l.quantite}${l.designation ? ` - ${l.designation}` : ""}${l.fermes.length > 0 ? ` (${l.fermes.join(", ")})` : ""}`)
    .join("\n");
}

// ---------------------------------------------------------------------------
// Recherche de pièces (référence ou nom, plusieurs mots) et import du catalogue Codial
// ---------------------------------------------------------------------------

export const RECHERCHE_PIECES_MIN = 2;

export const RECHERCHE_PIECES_MAX = 25;

/** Mots d'une recherche de pièce : sans accents ni majuscules, coupés sur tout ce qui n'est ni lettre ni chiffre (6 au plus). */
export function motsRecherche(texte: string): string[] {
  return [...new Set(sansAccents(texte).split(/[^a-z0-9]+/).filter(Boolean))].slice(0, 6);
}

/** Texte comparable : sans accents, majuscules, espaces, tirets ni ponctuation (« 927-123 45 » se trouve en tapant « 92712 »). */
function compact(texte: string): string {
  return sansAccents(texte).replace(/[^a-z0-9]/g, "");
}

/** La pièce correspond si CHACUN des mots figure dans sa référence, son nom, son code-barres ou ses anciennes références. */
export function pieceCorrespond(p: LigneCatalogue, mots: string[]): boolean {
  if (mots.length === 0) return false;
  const champs = [compact(p.reference), compact(p.designation), compact(p.codeBarres), compact(p.anciennesRefs ?? "")];
  return mots.every((m) => champs.some((c) => c.includes(m)));
}

/**
 * Les meilleures pièces pour une recherche : d'abord celles dont la référence commence par un mot tapé,
 * puis celles dont la référence le contient, puis celles trouvées par le nom ; une seule ligne par référence.
 */
export function classerPieces<T extends LigneCatalogue>(pieces: T[], texte: string, max = RECHERCHE_PIECES_MAX): T[] {
  const mots = motsRecherche(texte);
  const vues = new Set<string>();
  const notees: { p: T; note: number }[] = [];
  for (const p of pieces) {
    if (!pieceCorrespond(p, mots)) continue;
    const cle = normaliserReference(p.reference);
    if (vues.has(cle)) continue;
    vues.add(cle);
    const ref = compact(p.reference);
    const nom = sansAccents(p.designation);
    let note = 3;
    if (mots.some((m) => ref.startsWith(m))) note = 0;
    else if (mots.some((m) => ref.includes(m))) note = 1;
    else if (mots.some((m) => nom.split(/[^a-z0-9]+/).some((mot) => mot.startsWith(m)))) note = 2;
    notees.push({ p, note });
  }
  return notees
    .sort((a, b) => a.note - b.note || a.p.reference.localeCompare(b.p.reference, "fr", { numeric: true }))
    .slice(0, max)
    .map((x) => x.p);
}

const VARIANTES: Record<string, string> = { a: "aàâäÀÂÄ", c: "cçÇ", e: "eéèêëÉÈÊË", i: "iîïÎÏ", o: "oôöÔÖ", u: "uùûüÙÛÜ", y: "yÿ", n: "nñÑ" };

/**
 * Motif de recherche envoyé à la base pour un mot (lettres et chiffres uniquement) : insensible aux accents,
 * et tolérant aux espaces, tirets, points ou barres glissés entre deux caractères d'une référence.
 */
export function motifRecherche(mot: string): string {
  return [...mot.replace(/[^a-z0-9]/g, "")].map((c) => (VARIANTES[c] ? `[${VARIANTES[c]}]` : c)).join("[ ._/-]*");
}

/** Découpe un texte pour mettre en évidence les mots recherchés (sans tenir compte des accents ni des majuscules). */
export function surlignerRecherche(texte: string, mots: string[]): { texte: string; trouve: boolean }[] {
  // Un caractère affiché = un caractère comparé, pour que les positions correspondent.
  const simple = [...texte].map((c) => sansAccents(c)[0] ?? " ");
  const marque: boolean[] = simple.map(() => false);
  const lettres = simple.join("");
  for (const m of mots) {
    for (let n = lettres.indexOf(m); n >= 0; n = lettres.indexOf(m, n + 1)) for (let k = n; k < n + m.length; k++) marque[k] = true;
  }
  const morceaux: { texte: string; trouve: boolean }[] = [];
  [...texte].forEach((c, n) => {
    const dernier = morceaux[morceaux.length - 1];
    const trouve = marque[n] === true;
    if (dernier && dernier.trouve === trouve) dernier.texte += c;
    else morceaux.push({ texte: c, trouve });
  });
  return morceaux;
}

/** Texte tapé dans la recherche, rangé pour « Créer une nouvelle pièce » : surtout des chiffres = référence, sinon nom. */
export function preRemplissagePiece(texte: string): { reference: string; designation: string } {
  const t = texte.trim();
  const chiffres = t.replace(/\D/g, "").length;
  const lettres = t.replace(/[^\p{L}]/gu, "").length;
  return chiffres > 0 && chiffres >= lettres ? { reference: t, designation: "" } : { reference: "", designation: t };
}

/** Lit un CSV en tableau de cellules, séparateur `;` ou `,` détecté sur la première ligne ; lignes vides retirées. */
export function tableauCsv(texte: string): string[][] {
  const propre = texte.replace(/^\uFEFF/, "");
  const premiere = propre.split(/\r?\n/, 1)[0] ?? "";
  const separateur = (premiere.match(/;/g)?.length ?? 0) >= (premiere.match(/,/g)?.length ?? 0) ? ";" : ",";
  return lignesCsv(propre, separateur);
}

const COLONNES_CODIAL = {
  reference: ["reference", "ref", "code", "codearticle", "reffournisseur", "referencefournisseur", "refarticle", "referencearticle", "article", "partref"],
  designation: ["designation", "libelle", "nom", "libellearticle", "designationarticle", "description", "partname"],
} as const;

/** Colonnes « Référence » et « Nom / Désignation » devinées d'après les en-têtes courants d'un export Codial ; -1 si rien ne ressemble. */
export function devinerColonnesCodial(entete: string[]): { reference: number; designation: number } {
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const trouver = (noms: readonly string[]) => {
    for (const nom of noms) {
      const exact = cles.indexOf(nom);
      if (exact >= 0) return exact;
    }
    for (const nom of noms) {
      const debut = cles.findIndex((c) => c.startsWith(nom));
      if (debut >= 0) return debut;
    }
    return -1;
  };
  const reference = trouver(COLONNES_CODIAL.reference);
  const designation = cles.findIndex((c, n) => n !== reference && COLONNES_CODIAL.designation.some((nom) => c === nom || c.startsWith(nom)));
  return { reference, designation };
}

// ---------------------------------------------------------------------------
// Recherche : fusion des résultats
// ---------------------------------------------------------------------------

/**
 * Résultats d'une recherche de pièces : ceux du catalogue gardé sur l'appareil et ceux de la base, classés ENSEMBLE
 * par la même règle. Une pièce affichée tout de suite ne disparaît donc pas à l'arrivée de la réponse de la base,
 * qui ne peut qu'en ajouter (catalogue de l'appareil pas encore à jour).
 */
export function fusionnerRecherche<T extends LigneCatalogue>(local: readonly T[], serveur: readonly T[], texte: string): T[] {
  return classerPieces([...local, ...serveur], texte);
}

// ---------------------------------------------------------------------------
// Pièces empruntées à un collègue : « Pièces à redonner » (strictement interne à l'équipe)
// ---------------------------------------------------------------------------

/** Une pièce empruntée sur une intervention : quantité totale de cette référence prêtée par ce collègue. */
export type Emprunt = { reference: string; designation: string; quantite: number; preteurId: string };

const cleEmprunt = (reference: string, preteurId: string | null) => `${normaliserReference(reference)}|${preteurId ?? ""}`;

/** Emprunts d'une intervention : une ligne par référence et par prêteur (les lignes d'une même pièce sur plusieurs robots s'additionnent). */
export function empruntsDe(pieces: readonly Piece[]): Emprunt[] {
  const parCle = new Map<string, Emprunt>();
  for (const p of pieces) {
    const reference = p.reference.trim();
    if (!reference || !p.empruntA?.id) continue;
    const cle = cleEmprunt(reference, p.empruntA.id);
    const quantite = Math.max(1, Math.round(p.quantite) || 1);
    const deja = parCle.get(cle);
    if (deja) deja.quantite += quantite;
    else parCle.set(cle, { reference, designation: p.designation.trim(), quantite, preteurId: p.empruntA.id });
  }
  return [...parCle.values()];
}

export type LigneEmprunt = { id: string; reference: string; designation: string; quantite: number; preteurId: string | null; rendue: boolean };

/**
 * Ce qu'il faut écrire pour que les lignes « à redonner » d'une intervention suivent ses pièces, sans doublon :
 * une ligne en attente par référence et par prêteur. Une pièce déjà redonnée n'est jamais recréée ni touchée.
 */
export function planEmprunts(existantes: readonly LigneEmprunt[], voulus: readonly Emprunt[]): { ajouter: Emprunt[]; modifier: { id: string; quantite: number; designation: string }[]; retirer: string[] } {
  const gardees = new Set<string>();
  const ajouter: Emprunt[] = [];
  const modifier: { id: string; quantite: number; designation: string }[] = [];
  for (const v of voulus) {
    const cle = cleEmprunt(v.reference, v.preteurId);
    const memes = existantes.filter((e) => cleEmprunt(e.reference, e.preteurId) === cle);
    const attente = memes.find((e) => !e.rendue && !gardees.has(e.id));
    if (attente) {
      gardees.add(attente.id);
      if (attente.quantite !== v.quantite || attente.designation !== (v.designation || v.reference)) modifier.push({ id: attente.id, quantite: v.quantite, designation: v.designation || v.reference });
    } else if (!memes.some((e) => e.rendue)) ajouter.push(v);
  }
  return { ajouter, modifier, retirer: existantes.filter((e) => !e.rendue && !gardees.has(e.id)).map((e) => e.id) };
}

export type PieceARedonner = {
  id: string;
  /** Celui qui a emprunté, donc qui doit redonner. */
  emprunteurId: string | null;
  emprunteur: string;
  /** Celui qui a prêté, donc à qui la pièce revient. */
  preteurId: string | null;
  preteur: string;
  reference: string;
  designation: string;
  quantite: number;
  rendue: boolean;
  creeLe: string;
  rendueLe: string | null;
  interventionId: string | null;
  /** Ferme de l'intervention liée ; "" pour un ajout manuel. */
  fermeNom: string;
};

export type FiltreARedonner = "tout" | "je-dois" | "on-me-doit";

/** « Je dois redonner » : ce que j'ai emprunté ; « On me doit » : ce que j'ai prêté. */
export function filtrerARedonner<L extends Pick<PieceARedonner, "emprunteurId" | "preteurId">>(lignes: readonly L[], filtre: FiltreARedonner, moi: string): L[] {
  if (filtre === "je-dois") return lignes.filter((l) => l.emprunteurId === moi);
  if (filtre === "on-me-doit") return lignes.filter((l) => l.preteurId === moi);
  return [...lignes];
}

/** Pastille du menu : nombre de pièces en attente que ce compte doit redonner. */
export function nombreARedonner(lignes: readonly Pick<PieceARedonner, "emprunteurId" | "rendue">[], moi: string): number {
  return lignes.filter((l) => !l.rendue && l.emprunteurId === moi).length;
}

/** « 2 × [92745101] Électrovanne » ; sans référence (ajout manuel en texte libre) : « 2 × Électrovanne ». */
export function libellePieceARedonner(l: Pick<PieceARedonner, "quantite" | "reference" | "designation">): string {
  const nom = l.designation.trim() && l.designation.trim() !== l.reference.trim() ? ` ${l.designation.trim()}` : "";
  return l.reference.trim() ? `${l.quantite} × [${l.reference.trim()}]${nom}` : `${l.quantite} × ${l.designation.trim()}`;
}

/** Question de la deuxième étape, avant de valider une restitution. */
export function phraseRestitution(l: Pick<PieceARedonner, "emprunteur" | "preteur" | "quantite" | "reference" | "designation">): string {
  return `${prenomDe(l.emprunteur) || "Le technicien"} a bien redonné ${l.quantite} × ${l.designation.trim() || l.reference.trim()} à ${prenomDe(l.preteur) || "son collègue"} ?`;
}

/** Collègues proposés comme prêteurs : jamais soi-même, les techniciens d'abord, puis le reste de l'équipe. */
export function colleguesPret<M extends { id: string; role: Role | null }>(equipe: readonly M[], moi: string): M[] {
  const autres = equipe.filter((m) => m.id !== moi);
  return [...autres.filter((m) => m.role === "tech"), ...autres.filter((m) => m.role !== "tech")];
}

/** Modification d'une intervention : repose sur ses pièces les emprunts encore en attente (même référence). */
export function avecEmprunts(pieces: readonly Piece[], lignes: readonly Pick<PieceARedonner, "reference" | "preteurId" | "preteur" | "rendue">[]): Piece[] {
  const parRef = new Map<string, PreteurPiece>();
  for (const l of lignes) if (!l.rendue && l.preteurId && l.reference.trim()) parRef.set(normaliserReference(l.reference), { id: l.preteurId, nom: l.preteur });
  return pieces.map((p) => {
    const preteur = parRef.get(normaliserReference(p.reference));
    return preteur ? { ...p, empruntA: preteur } : { ...p };
  });
}

// ---------------------------------------------------------------------------
// Catalogue : ne jamais écraser en silence une pièce déjà enregistrée
// ---------------------------------------------------------------------------

/** La fiche qui porte déjà cette référence (ou ce code-barres), sans tenir compte des espaces ni des majuscules. */
export function pieceEnDoublon<P extends { reference: string; codeBarres: string }>(pieces: readonly P[], saisie: { reference: string; codeBarres: string }): P | null {
  const reference = normaliserReference(saisie.reference);
  const code = normaliserReference(saisie.codeBarres);
  return (
    pieces.find((p) => reference !== "" && normaliserReference(p.reference) === reference) ??
    pieces.find((p) => normaliserReference(p.codeBarres) !== "" && [reference, code].includes(normaliserReference(p.codeBarres))) ??
    null
  );
}

/** Expression (insensible à la casse) qui retrouve en base cette référence exacte, quels que soient ses espaces. */
export function motifReferenceExacte(reference: string): string {
  const signes = [...normaliserReference(reference)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return `^\\s*${signes.join("\\s*")}\\s*$`;
}
