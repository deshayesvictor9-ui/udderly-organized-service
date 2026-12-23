// Import d'un catalogue d'articles (CSV propre ou export Codial .xlsx) : règles pures, sans réseau ni écran.
// Le catalogue reste la table `parts_catalog` ; les colonnes facultatives ne sont écrites que si elles y existent.
import { devinerColonnesCodial, motsRecherche, normaliserReference, pieceCorrespond, sansAccents, type LigneCatalogue, type Profil } from "./traite";

/** Articles envoyés au serveur par requête. */
export const LOT_IMPORT = 200;

export type ChampFacultatif = "fournisseur" | "marque" | "prix_ht" | "prix_ttc" | "stock" | "famille" | "sous_famille";
export type ChampArticle = "reference" | "designation" | ChampFacultatif;

/** Colonnes facultatives, dans l'ordre d'affichage ; le nom est aussi celui de la colonne en base. */
export const CHAMPS_FACULTATIFS: readonly { champ: ChampFacultatif; libelle: string; nombre: boolean; alias: readonly string[] }[] = [
  { champ: "fournisseur", libelle: "Fournisseur", nombre: false, alias: ["fournisseur", "fourn", "nomfournisseur"] },
  { champ: "marque", libelle: "Marque", nombre: false, alias: ["marque"] },
  { champ: "prix_ht", libelle: "Prix HT", nombre: true, alias: ["prixht", "prixvht", "prixventeht", "pvht", "puht", "prixunitaireht"] },
  { champ: "prix_ttc", libelle: "Prix TTC", nombre: true, alias: ["prixttc", "prixvttc", "prixventettc", "pvttc", "puttc", "prixunitairettc"] },
  { champ: "stock", libelle: "Stock", nombre: true, alias: ["stock", "stockreel", "qtestock", "quantitestock", "quantiteenstock"] },
  { champ: "famille", libelle: "Famille", nombre: false, alias: ["famille", "fam"] },
  { champ: "sous_famille", libelle: "Sous-famille", nombre: false, alias: ["sousfamille", "sousfam", "sfamille", "sfam"] },
];

export const LIBELLE_CHAMP: Record<ChampArticle, string> = {
  reference: "Référence",
  designation: "Désignation",
  ...(Object.fromEntries(CHAMPS_FACULTATIFS.map((c) => [c.champ, c.libelle])) as Record<ChampFacultatif, string>),
};

/** Script à lancer une fois dans Supabase pour garder fournisseur, marque, prix, stock et familles. */
export const SQL_COLONNES_CATALOGUE = `ALTER TABLE public.parts_catalog
  ADD COLUMN IF NOT EXISTS fournisseur text,
  ADD COLUMN IF NOT EXISTS marque text,
  ADD COLUMN IF NOT EXISTS prix_ht numeric,
  ADD COLUMN IF NOT EXISTS prix_ttc numeric,
  ADD COLUMN IF NOT EXISTS stock numeric,
  ADD COLUMN IF NOT EXISTS famille text,
  ADD COLUMN IF NOT EXISTS sous_famille text;
NOTIFY pgrst, 'reload schema';`;

/** Import du catalogue : admin, secrétariat et Super-Admin, jamais pendant la consultation d'une concession cliente. */
export function peutImporterCatalogue(p: Pick<Profil, "role" | "superAdmin" | "inspection">): boolean {
  return (p.superAdmin || p.role === "admin" || p.role === "secretaire") && !p.inspection;
}

export type ColonnesArticles = Record<ChampArticle, number>;

/**
 * Position de chaque colonne d'après la ligne de titres, sans tenir compte de la casse, des accents ni de la ponctuation
 * (« Prix V. HT » = « prix_ht », « Sous Fam. » = « sous_famille ») ; -1 si absente. Une colonne inconnue (« N. ») est laissée de côté.
 */
export function reconnaitreColonnes(entete: string[]): ColonnesArticles {
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const { reference, designation } = devinerColonnesCodial(entete);
  const prises = new Set([reference, designation].filter((n) => n >= 0));
  const colonnes = { reference, designation } as ColonnesArticles;
  // Titre exact d'abord pour tous les champs, puis seulement un titre qui commence pareil.
  for (const exact of [true, false]) {
    for (const { champ, alias } of CHAMPS_FACULTATIFS) {
      if (colonnes[champ] !== undefined && colonnes[champ] >= 0) continue;
      const n = cles.findIndex((c, i) => !prises.has(i) && c !== "" && alias.some((a) => (exact ? c === a : c.startsWith(a))));
      colonnes[champ] = n;
      if (n >= 0) prises.add(n);
    }
  }
  return colonnes;
}

/** « 1 234,56 € », « 12.5 », « -3 » ou « 1.234,56 » en nombre ; null si la case est vide ou illisible. */
export function nombreArticle(texte: string): number | null {
  let t = texte.replace(/[\s\u00a0\u202f€$]/g, "").replace(/^\+/, "");
  if (t === "") return null;
  const virgule = t.lastIndexOf(",");
  const point = t.lastIndexOf(".");
  // Les deux présents : le dernier est la décimale, l'autre sépare les milliers.
  if (virgule >= 0 && point >= 0) t = virgule > point ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else if (virgule >= 0) t = t.replace(",", ".");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const propre = (v: string | undefined, max: number) => (v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

export type ArticleAEcrire = {
  /** Numéro de la ligne dans le fichier (titres = ligne 1), pour le détail des erreurs. */
  ligne: number;
  /** Code-barres de la pièce déjà au catalogue, sinon la référence elle-même. */
  codeBarres: string;
  reference: string;
  designation: string;
} & { [C in ChampFacultatif]?: string | number | null | undefined };

export type LigneIgnoree = { ligne: number; reference: string; raison: string };
export type PlanArticles = { aEcrire: ArticleAEcrire[]; nouvelles: number; existantes: number; dejaAJour: number; ignorees: LigneIgnoree[] };

/**
 * Prépare l'import (lignes sans les titres). Référence comparée sans casse ni espaces : déjà au catalogue = mise à jour de
 * la même fiche (code-barres et anciennes références gardés), sinon nouvelle pièce dont la référence sert de code-barres.
 * Lignes sans référence et doublons du fichier écartés avec leur raison. `champs` : colonnes facultatives à écrire.
 */
export function preparerArticles(lignes: string[][], colonnes: ColonnesArticles, champs: readonly ChampFacultatif[], catalogue: LigneCatalogue[]): PlanArticles {
  const parRef = new Map<string, LigneCatalogue>();
  const parCode = new Map<string, LigneCatalogue>();
  for (const p of catalogue) {
    const ref = normaliserReference(p.reference);
    if (ref && !parRef.has(ref)) parRef.set(ref, p);
    parCode.set(normaliserReference(p.codeBarres), p);
  }
  const plan: PlanArticles = { aEcrire: [], nouvelles: 0, existantes: 0, dejaAJour: 0, ignorees: [] };
  const vues = new Set<string>();
  const codes = new Set<string>();
  const actifs = CHAMPS_FACULTATIFS.filter((c) => champs.includes(c.champ) && colonnes[c.champ] >= 0);
  lignes.forEach((l, n) => {
    const ligne = n + 2;
    const reference = propre(l[colonnes.reference], 200);
    const designation = colonnes.designation >= 0 ? propre(l[colonnes.designation], 300) : "";
    const cle = normaliserReference(reference);
    if (!cle) return void plan.ignorees.push({ ligne, reference: designation, raison: "Référence manquante" });
    if (vues.has(cle)) return void plan.ignorees.push({ ligne, reference, raison: "Référence en double dans le fichier" });
    vues.add(cle);
    const connue = parRef.get(cle) ?? parCode.get(cle);
    if (connue && codes.has(connue.codeBarres)) return void plan.ignorees.push({ ligne, reference, raison: "Même pièce du catalogue qu'une ligne précédente" });
    const article: ArticleAEcrire = { ligne, codeBarres: connue ? connue.codeBarres : reference, reference: connue ? connue.reference : reference, designation: designation || (connue?.designation ?? "") };
    for (const { champ, nombre } of actifs) {
      const brut = propre(l[colonnes[champ]], 300);
      if (!nombre) {
        article[champ] = brut || null;
        continue;
      }
      const valeur = nombreArticle(brut);
      if (brut !== "" && valeur === null) return void plan.ignorees.push({ ligne, reference, raison: `${LIBELLE_CHAMP[champ]} illisible (« ${brut.slice(0, 30)} »)` });
      article[champ] = valeur;
    }
    // Sans colonne facultative à écrire, une pièce connue dont le nom ne change pas n'est pas renvoyée.
    if (connue && actifs.length === 0 && article.designation === connue.designation) return void plan.dejaAJour++;
    codes.add(article.codeBarres);
    plan.aEcrire.push(article);
    if (connue) plan.existantes++;
    else plan.nouvelles++;
  });
  return plan;
}

export type BilanArticles = { crees: number; misAJour: number; dejaAJour: number; ignorees: LigneIgnoree[] };

const NOMBRE = new Intl.NumberFormat("fr-FR");
/** « 1 580 » : séparateur de milliers français. */
export const nombreFr = (n: number) => NOMBRE.format(n).replace(/[\u202f\u00a0]/g, " ");

/** « 1 200 articles créés, 380 mis à jour, 2 lignes ignorées ». */
export function resumeArticles(b: BilanArticles): string {
  const s = (n: number) => (n > 1 ? "s" : "");
  const morceaux = [`${nombreFr(b.crees)} article${s(b.crees)} créé${s(b.crees)}`, `${nombreFr(b.misAJour)} mis à jour`];
  if (b.dejaAJour > 0) morceaux.push(`${nombreFr(b.dejaAJour)} déjà à jour`);
  morceaux.push(`${nombreFr(b.ignorees.length)} ligne${s(b.ignorees.length)} ignorée${s(b.ignorees.length)}`);
  return morceaux.join(", ");
}

/** « Import en cours : 600 / 1 580 articles… » */
export const progressionArticles = (faites: number, total: number) => `Import en cours : ${nombreFr(faites)} / ${nombreFr(total)} articles…`;

/** Import arrêté avant la fin : ce qui a déjà été écrit reste indiqué. */
export class ImportInterrompu extends Error {
  readonly bilan: BilanArticles;
  constructor(message: string, bilan: BilanArticles) {
    super(message);
    this.bilan = bilan;
  }
}

// ---------------------------------------------------------------------------
// Prix et stock concession : affichés UNIQUEMENT dans l'onglet Pièces des Paramètres.
// Ils ne font volontairement pas partie de `PieceCatalogue` : ni les interventions, ni le stock camion, ni les PDF
// ou les mails ne peuvent donc les recevoir.
// ---------------------------------------------------------------------------

export type InfosArticle = { fournisseur: string; marque: string; prixHt: number | null; prixTtc: number | null; stock: number | null };

export const AIDE_STOCK_CONCESSION = "Stock global indicatif Codial — magasin + ensemble des techniciens";

const PRIX = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const QUANTITE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const espaces = (t: string) => t.replace(/[\u202f\u00a0]/g, " ").replace("\u2212", "-");

/** « 235,77 € HT » ; « — » si le prix est absent ou nul. */
export function prixFr(prix: number | null | undefined, taxe: "HT" | "TTC"): string {
  return prix === null || prix === undefined || !Number.isFinite(prix) || prix <= 0 ? "—" : `${espaces(PRIX.format(prix))} € ${taxe}`;
}

/** « 4 », « 12,5 » ou « -3 » ; « — » si le stock n'a pas été importé. */
export function stockFr(stock: number | null | undefined): string {
  return stock === null || stock === undefined || !Number.isFinite(stock) ? "—" : espaces(QUANTITE.format(stock));
}

export type FiltreFournisseur = "tous" | "delaval" | "autres";
export const FILTRES_FOURNISSEUR: readonly { id: FiltreFournisseur; libelle: string }[] = [
  { id: "tous", libelle: "Tous" },
  { id: "delaval", libelle: "DeLaval" },
  { id: "autres", libelle: "Autres" },
];

/** Article DeLaval d'après son fournisseur (à défaut sa marque), sans casse ni accents. */
export function estDeLaval(infos: Pick<InfosArticle, "fournisseur" | "marque"> | undefined): boolean {
  if (!infos) return false;
  return sansAccents(infos.fournisseur || infos.marque).replace(/[^a-z0-9]/g, "").includes("delaval");
}

export type FiltreArticles = { recherche: string; fournisseur: FiltreFournisseur; enStock: boolean };

/**
 * Liste de l'onglet Pièces : chaque mot tapé doit figurer dans la référence (début, milieu ou fin), la désignation, le
 * code-barres ou une ancienne référence, dans n'importe quel ordre, sans accents, majuscules, espaces ni tirets
 * (« kit 3 v300 » trouve « KIT ENTRETIEN 3 V300 »). Les filtres fournisseur et « en stock » ne jouent que si les infos existent.
 */
export function filtrerArticles<T extends LigneCatalogue & { id: string }>(catalogue: readonly T[], infos: ReadonlyMap<string, InfosArticle> | null, filtre: FiltreArticles): T[] {
  const tape = filtre.recherche.trim() !== "";
  const mots = motsRecherche(filtre.recherche);
  if (tape && mots.length === 0) return [];
  return catalogue.filter((p) => {
    if (tape && !pieceCorrespond(p, mots)) return false;
    if (!infos) return true;
    const i = infos.get(p.id);
    if (filtre.enStock && !((i?.stock ?? 0) > 0)) return false;
    if (filtre.fournisseur === "delaval") return estDeLaval(i);
    if (filtre.fournisseur === "autres") return !estDeLaval(i);
    return true;
  });
}

/** « 1 580 articles » */
export const compteArticles = (n: number) => `${nombreFr(n)} article${n > 1 ? "s" : ""}`;
