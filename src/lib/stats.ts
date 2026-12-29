// Statistiques de la concession (vue parc) et bilan par client (renouvellement de contrat).
// Règles pures, sans écran ni base : tout est agrégé au niveau de la ferme, jamais robot par robot
// (les anciennes fiches Excel n'ont pas toujours le bon numéro de robot).
import {
  ajouterJours,
  ajouterMois,
  estWeekend,
  fermeIdDe,
  INTERVALLE_PREVENTIF_MOIS,
  MENTION_ARCHIVE_EXCEL,
  nomEquipementDe,
  normaliserReference,
  robotDePiece,
  texteCompteRendu,
  type Equipement,
  type Ferme,
  type Intervention, estConseil } from "./traite";

// ---------------------------------------------------------------------------
// Période et comparaison
// ---------------------------------------------------------------------------

export const PERIODES_BILAN = [
  { id: "12m", label: "12 derniers mois" },
  { id: "annee", label: "Année en cours" },
  { id: "n-1", label: "Année N-1" },
  { id: "24m", label: "24 derniers mois" },
  { id: "36m", label: "36 derniers mois" },
  { id: "tout", label: "Tout l'historique" },
  { id: "perso", label: "Plage personnalisée" },
] as const;
export type PeriodeBilan = (typeof PERIODES_BILAN)[number]["id"];
export const periodeBilanDepuisUrl = (v: unknown): PeriodeBilan => PERIODES_BILAN.find((p) => p.id === v)?.id ?? "12m";

/** Bornes comprises, "AAAA-MM-JJ". */
export type Bornes = { debut: string; fin: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MOIS_GLISSANTS: Partial<Record<PeriodeBilan, number>> = { "12m": 12, "24m": 24, "36m": 36 };
const tempsDe = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

export const ANNEE_MIN = 2000;

/**
 * Date utilisable dans un calcul : complète, réelle et à partir de 2000. Pendant la frappe d'une année, un champ date
 * passe par « 0002 », « 0020 »… : rien n'est calculé avant qu'elle soit entière.
 */
export function dateSaisieValide(iso: string | null | undefined): iso is string {
  if (!iso || !DATE.test(iso) || Number(iso.slice(0, 4)) < ANNEE_MIN) return false;
  const temps = tempsDe(iso);
  return !Number.isNaN(temps) && new Date(temps).toISOString().slice(0, 10) === iso;
}

/** Nombre de jours de la première date à la seconde (0 pour le même jour). */
export function joursEntre(debut: string, fin: string): number {
  return Math.round((tempsDe(fin) - tempsDe(debut)) / 86_400_000);
}

/**
 * Bornes de la période choisie. `premiere` : date de la plus ancienne intervention connue (pour « Tout l'historique »),
 * celle de la ferme seule pour le bilan d'un client.
 * Une plage personnalisée incomplète, à l'envers ou antérieure à 2000 retombe sur les 12 derniers mois.
 */
export function bornesPeriode(periode: PeriodeBilan, jour: string, perso: { du?: string | undefined; au?: string | undefined } = {}, premiere: string | null = null): Bornes {
  const annee = Number(jour.slice(0, 4));
  if (periode === "annee") return { debut: `${annee}-01-01`, fin: jour };
  if (periode === "n-1") return { debut: `${annee - 1}-01-01`, fin: `${annee - 1}-12-31` };
  if (periode === "tout") return { debut: premiere && premiere <= jour ? premiere : ajouterJours(ajouterMois(jour, -12), 1), fin: jour };
  if (periode === "perso" && dateSaisieValide(perso.du) && dateSaisieValide(perso.au) && perso.du <= perso.au) return { debut: perso.du, fin: perso.au };
  return { debut: ajouterJours(ajouterMois(jour, -(MOIS_GLISSANTS[periode] ?? 12)), 1), fin: jour };
}

/** Une ferme récente ne paie jamais les années vides des autres clients. */
export function bornesClient(b: Bornes, premiere: string | null | undefined): Bornes {
  return premiere && dateSaisieValide(premiere) && premiere >= b.debut && premiere <= b.fin ? { debut: premiere, fin: b.fin } : b;
}

/**
 * Période de comparaison : l'année d'avant pour une année (N-1), la même durée juste avant pour une période glissante
 * ou personnalisée ; aucune pour « Tout l'historique ».
 */
export function periodePrecedente(periode: PeriodeBilan, b: Bornes): Bornes | null {
  if (periode === "tout") return null;
  if (periode === "perso") {
    const fin = ajouterJours(b.debut, -1);
    return { debut: ajouterJours(fin, -joursEntre(b.debut, b.fin)), fin };
  }
  const mois = MOIS_GLISSANTS[periode] ?? 12;
  return { debut: ajouterMois(b.debut, -mois), fin: ajouterMois(b.fin, -mois) };
}

/** Durée de la période en années (bornes comprises), jamais nulle. */
export function anneesDe(b: Bornes): number {
  return Math.max(1, joursEntre(b.debut, b.fin) + 1) / 365.25;
}

/** Mois "AAAA-MM" couverts par la période, dans l'ordre. */
export function moisDeLaPeriode(b: Bornes): string[] {
  const mois: string[] = [];
  // Garde-fou : une année à un ou deux chiffres ferait défiler des milliers de mois.
  if (!dateSaisieValide(b.debut) || !dateSaisieValide(b.fin) || b.debut > b.fin) return mois;
  for (let m = b.debut.slice(0, 7); m <= b.fin.slice(0, 7); m = ajouterMois(`${m}-01`, 1).slice(0, 7)) mois.push(m);
  return mois;
}

// ---------------------------------------------------------------------------
// Sélection des interventions
// ---------------------------------------------------------------------------

type Inter = Pick<Intervention, "id" | "techId" | "equipementId" | "fermeId" | "autreLibelle" | "clientPresent" | "date" | "type" | "technicien" | "dureeMinutes" | "probleme" | "travaux" | "pieces" | "numeroVisite" | "astreinte">;

/** Intervention importée des anciennes fiches Excel (sans auteur, mention d'archive). */
export function estArchiveExcel(i: Pick<Intervention, "techId" | "travaux">): boolean {
  return !i.techId && i.travaux.trim() === MENTION_ARCHIVE_EXCEL;
}

/** Une intervention et sa ferme, retrouvée par `ferme_id` sinon par l'équipement (les « Autre (hors robot) » comptent). */
export type Situee<I extends Inter = Inter> = { i: I; fermeId: string };

/** Interventions de la période rattachées à une ferme connue ; `archives` à faux écarte les fiches Excel. */
export function selectionner<I extends Inter>(interventions: readonly I[], equipements: readonly Pick<Equipement, "id" | "fermeId">[], b: Bornes, archives: boolean): Situee<I>[] {
  const parId = new Map(equipements.map((e) => [e.id, e]));
  const resultat: Situee<I>[] = [];
  for (const i of interventions) {
    // Un conseil de performance n'est pas une intervention technique : aucune statistique ne le compte.
    if (i.date < b.debut || i.date > b.fin || (!archives && estArchiveExcel(i)) || estConseil(i)) continue;
    const fermeId = fermeIdDe(i, i.equipementId ? parId.get(i.equipementId) : null);
    if (fermeId) resultat.push({ i, fermeId });
  }
  return resultat;
}

export const CATEGORIES_BILAN = ["depannage", "preventif", "astreinte", "autre"] as const;
export type CategorieBilan = (typeof CATEGORIES_BILAN)[number];
export const LIBELLE_CATEGORIE: Record<CategorieBilan, string> = { depannage: "Dépannage", preventif: "Préventif", astreinte: "Astreinte", autre: "Autre (hors robot)" };

/** Une seule catégorie par intervention pour les graphiques : astreinte d'abord, puis hors robot, puis le type. */
export function categorieDe(i: Pick<Intervention, "astreinte" | "equipementId" | "type">): CategorieBilan {
  if (i.astreinte) return "astreinte";
  if (i.equipementId === null) return "autre";
  // Les conseils sont écartés des statistiques en amont (`selectionner`).
  return i.type === "preventif" ? "preventif" : "depannage";
}

// ---------------------------------------------------------------------------
// Indicateurs
// ---------------------------------------------------------------------------

export type Indicateurs = {
  total: number;
  /** Sur un robot, par type ; `autres` : interventions « Autre (hors robot) ». */
  depannages: number;
  preventifs: number;
  autres: number;
  astreintes: number;
  /** Part des interventions en astreinte, en % arrondi. */
  partAstreinte: number;
  minutes: number;
  /** Durée moyenne des interventions dont le temps est renseigné, en minutes. */
  dureeMoyenne: number;
  minutesParMois: number;
  pieces: number;
  references: number;
  piecesGarantie: number;
  interventionsGarantie: number;
  robots: number;
  /** Ratios par robot et par an ; null sans robot. */
  heuresRobotAn: number | null;
  depannagesRobotAn: number | null;
};

const minutesDe = (i: Pick<Intervention, "dureeMinutes">): number => Math.max(0, i.dureeMinutes ?? 0);
const quantiteDe = (q: number): number => Math.max(1, q || 1);

export function indicateurs(liste: readonly Inter[], b: Bornes, robots: number): Indicateurs {
  const minutes = liste.reduce((n, i) => n + minutesDe(i), 0);
  const chronometrees = liste.filter((i) => minutesDe(i) > 0).length;
  const astreintes = liste.filter((i) => i.astreinte).length;
  const references = new Set<string>();
  let pieces = 0;
  let piecesGarantie = 0;
  let interventionsGarantie = 0;
  for (const i of liste) {
    let garantie = false;
    for (const p of i.pieces) {
      const ref = normaliserReference(p.reference);
      if (!ref) continue;
      references.add(ref);
      pieces += quantiteDe(p.quantite);
      if (p.sousGarantie) {
        piecesGarantie += quantiteDe(p.quantite);
        garantie = true;
      }
    }
    if (garantie) interventionsGarantie++;
  }
  const annees = anneesDe(b);
  const tousDepannages = liste.filter((i) => i.type === "depannage").length;
  return {
    total: liste.length,
    depannages: liste.filter((i) => i.equipementId !== null && i.type === "depannage").length,
    preventifs: liste.filter((i) => i.equipementId !== null && i.type === "preventif").length,
    autres: liste.filter((i) => i.equipementId === null).length,
    astreintes,
    partAstreinte: liste.length ? Math.round((astreintes / liste.length) * 100) : 0,
    minutes,
    dureeMoyenne: chronometrees ? Math.round(minutes / chronometrees) : 0,
    minutesParMois: Math.round(minutes / (annees * 12)),
    pieces,
    references: references.size,
    piecesGarantie,
    interventionsGarantie,
    robots,
    heuresRobotAn: robots > 0 ? minutes / 60 / robots / annees : null,
    depannagesRobotAn: robots > 0 ? tousDepannages / robots / annees : null,
  };
}

/** Évolution en % arrondi par rapport à la période précédente ; null si elle était vide (pas de pourcentage trompeur). */
export function evolution(actuel: number, precedent: number): number | null {
  return precedent > 0 ? Math.round(((actuel - precedent) / precedent) * 100) : null;
}

export const signe = (pourcent: number): string => `${pourcent > 0 ? "+" : pourcent < 0 ? "−" : ""}${Math.abs(pourcent)} %`;

export const TOLERANCE_MOYENNE = 10;

/** Badge de comparaison à la moyenne du parc : « Dans la moyenne » à ±10 %, sinon l'écart en %. */
export function comparaisonParc(valeur: number | null, moyenne: number | null): { libelle: string; ecart: number } | null {
  if (valeur === null || moyenne === null || moyenne <= 0) return null;
  const ecart = Math.round(((valeur - moyenne) / moyenne) * 100);
  return { ecart, libelle: Math.abs(ecart) <= TOLERANCE_MOYENNE ? "Dans la moyenne" : `${signe(ecart)} vs moyenne parc` };
}

// ---------------------------------------------------------------------------
// Séries mensuelles et répartitions
// ---------------------------------------------------------------------------

export type PointMensuel = { mois: string; total: number; minutes: number } & Record<CategorieBilan, number>;

export function serieMensuelle(liste: readonly Pick<Intervention, "date" | "astreinte" | "equipementId" | "type" | "dureeMinutes">[], b: Bornes): PointMensuel[] {
  const parMois = new Map<string, PointMensuel>(moisDeLaPeriode(b).map((mois) => [mois, { mois, total: 0, minutes: 0, depannage: 0, preventif: 0, astreinte: 0, autre: 0 }]));
  for (const i of liste) {
    const point = parMois.get(i.date.slice(0, 7));
    if (!point) continue;
    point.total++;
    point.minutes += minutesDe(i);
    point[categorieDe(i)]++;
  }
  return [...parMois.values()];
}

export type PointCompare = PointMensuel & { totalPrecedent: number | null; minutesPrecedent: number | null };

/** Superpose la période précédente mois par mois (1er mois avec 1er mois) ; null quand il n'y a pas de comparaison. */
export function comparerSeries(actuelle: readonly PointMensuel[], precedente: readonly PointMensuel[] | null): PointCompare[] {
  return actuelle.map((p, rang) => ({ ...p, totalPrecedent: precedente ? (precedente[rang]?.total ?? 0) : null, minutesPrecedent: precedente ? (precedente[rang]?.minutes ?? 0) : null }));
}

export function repartitionTypes(liste: readonly Pick<Intervention, "astreinte" | "equipementId" | "type">[]): { cle: CategorieBilan; libelle: string; nombre: number }[] {
  return CATEGORIES_BILAN.map((cle) => ({ cle, libelle: LIBELLE_CATEGORIE[cle], nombre: liste.filter((i) => categorieDe(i) === cle).length }));
}

/** Semaine en journée, astreinte en semaine, week-end. */
export function repartitionJours(liste: readonly Pick<Intervention, "date" | "astreinte">[]): { cle: "semaine" | "astreinte" | "weekend"; libelle: string; nombre: number }[] {
  const weekend = liste.filter((i) => estWeekend(i.date)).length;
  const astreinte = liste.filter((i) => !estWeekend(i.date) && i.astreinte).length;
  return [
    { cle: "semaine", libelle: "Semaine (journée)", nombre: liste.length - weekend - astreinte },
    { cle: "astreinte", libelle: "Astreinte en semaine", nombre: astreinte },
    { cle: "weekend", libelle: "Week-end", nombre: weekend },
  ];
}

// ---------------------------------------------------------------------------
// Pièces
// ---------------------------------------------------------------------------

export const SEUIL_RECURRENCE = 3;
export type PosePiece = { interventionId: string; fermeId: string; date: string; quantite: number; sousGarantie: boolean };
export type PieceBilan = {
  reference: string;
  designation: string;
  quantite: number;
  /** Nombre d'interventions où la pièce a été posée. */
  interventions: number;
  dernierePose: string;
  /** Poses sous garantie. */
  garanties: number;
  /** Nombre de fermes différentes concernées. */
  fermes: number;
  /** Posée 3 fois ou plus sur 12 mois glissants chez un même client. */
  recurrente: boolean;
  /** Toutes les poses, de la plus récente à la plus ancienne. */
  poses: PosePiece[];
};

/** Trois poses (interventions) ou plus dans une fenêtre de 12 mois glissants. */
export function poseRecurrente(dates: readonly string[]): boolean {
  const tri = [...dates].sort();
  return tri.some((d, rang) => {
    const troisieme = tri[rang + SEUIL_RECURRENCE - 1];
    return troisieme !== undefined && troisieme <= ajouterMois(d, 12);
  });
}

/** Pièces posées, cumulées par référence normalisée ; une intervention compte une fois par référence. */
export function piecesPosees(situees: readonly Situee[]): PieceBilan[] {
  const parRef = new Map<string, PieceBilan>();
  for (const { i, fermeId } of situees) {
    const duRapport = new Map<string, PosePiece>();
    for (const p of i.pieces) {
      const ref = normaliserReference(p.reference);
      if (!ref) continue;
      const piece = parRef.get(ref) ?? { reference: ref, designation: "", quantite: 0, interventions: 0, dernierePose: "", garanties: 0, fermes: 0, recurrente: false, poses: [] };
      if (!piece.designation && p.designation.trim()) piece.designation = p.designation.trim();
      piece.quantite += quantiteDe(p.quantite);
      parRef.set(ref, piece);
      const pose = duRapport.get(ref) ?? { interventionId: i.id, fermeId, date: i.date, quantite: 0, sousGarantie: false };
      pose.quantite += quantiteDe(p.quantite);
      pose.sousGarantie ||= p.sousGarantie === true;
      duRapport.set(ref, pose);
    }
    for (const [ref, pose] of duRapport) parRef.get(ref)?.poses.push(pose);
  }
  return [...parRef.values()].map((p) => {
    const poses = p.poses.sort((a, b) => b.date.localeCompare(a.date));
    const parFerme = new Map<string, string[]>();
    for (const pose of poses) parFerme.set(pose.fermeId, [...(parFerme.get(pose.fermeId) ?? []), pose.date]);
    return {
      ...p,
      poses,
      interventions: poses.length,
      dernierePose: poses[0]?.date ?? "",
      garanties: poses.filter((x) => x.sousGarantie).length,
      fermes: parFerme.size,
      recurrente: [...parFerme.values()].some(poseRecurrente),
    };
  });
}

export const TRIS_PIECES = [
  { id: "quantite", label: "Quantité totale" },
  { id: "interventions", label: "Nb d'interventions" },
  { id: "derniere", label: "Dernière pose" },
  { id: "garantie", label: "Sous garantie" },
  { id: "fermes", label: "Fermes touchées" },
] as const;
export type TriPieces = (typeof TRIS_PIECES)[number]["id"];

export function trierPieces(pieces: readonly PieceBilan[], tri: TriPieces): PieceBilan[] {
  const valeur = (p: PieceBilan): number | string => (tri === "interventions" ? p.interventions : tri === "derniere" ? p.dernierePose : tri === "garantie" ? p.garanties : tri === "fermes" ? p.fermes : p.quantite);
  return [...pieces].sort((a, b) => {
    const [x, y] = [valeur(a), valeur(b)];
    const ecart = typeof x === "string" || typeof y === "string" ? String(y).localeCompare(String(x)) : y - x;
    return ecart || b.quantite - a.quantite || a.reference.localeCompare(b.reference);
  });
}

// ---------------------------------------------------------------------------
// Valeur des pièces posées par robot (donnée financière interne : jamais dans un PDF, un CSV ni un mail)
// ---------------------------------------------------------------------------

/** Tarif € HT par référence normalisée. Plusieurs articles pour une référence : le premier qui a un prix. */
export function tarifsParReference(articles: readonly (readonly [reference: string, prixHt: number | null])[]): Map<string, number> {
  const tarifs = new Map<string, number>();
  for (const [reference, prix] of articles) {
    const ref = normaliserReference(reference);
    if (ref && typeof prix === "number" && Number.isFinite(prix) && prix > 0 && !tarifs.has(ref)) tarifs.set(ref, prix);
  }
  return tarifs;
}

export type ValeurRobot = {
  /** null : pièces posées hors robot, ou sur une fiche à plusieurs robots sans robot précisé. */
  equipementId: string | null;
  fermeId: string;
  /** € HT : quantité × prix unitaire du catalogue ; une pièce sans tarif compte pour 0 €. */
  valeur: number;
  /** Nombre de pièces posées (quantités). */
  pieces: number;
  /** Dont pièces sans prix au catalogue. */
  sansTarif: number;
};

type AvecPieces = Pick<Intervention, "equipementId" | "equipementIds" | "autreLibelle" | "pieces">;
const centimes = (n: number): number => Math.round(n * 100) / 100;

/** Valeur des pièces posées sur la période, robot par robot (le robot est celui noté sur la pièce), de la plus élevée à la plus faible. */
export function valeurPiecesParRobot(situees: readonly { i: AvecPieces; fermeId: string }[], tarifs: ReadonlyMap<string, number>): ValeurRobot[] {
  const parRobot = new Map<string, ValeurRobot>();
  for (const { i, fermeId } of situees) {
    for (const p of i.pieces) {
      const equipementId = robotDePiece(p, i) ?? null;
      const cle = `${fermeId}|${equipementId ?? ""}`;
      const ligne = parRobot.get(cle) ?? { equipementId, fermeId, valeur: 0, pieces: 0, sansTarif: 0 };
      const quantite = quantiteDe(p.quantite);
      const prix = tarifs.get(normaliserReference(p.reference));
      ligne.pieces += quantite;
      if (prix === undefined) ligne.sansTarif += quantite;
      else ligne.valeur += quantite * prix;
      parRobot.set(cle, ligne);
    }
  }
  return [...parRobot.values()].map((l) => ({ ...l, valeur: centimes(l.valeur) })).sort((a, b) => b.valeur - a.valeur || b.pieces - a.pieces);
}

export function totalValeur(lignes: readonly ValeurRobot[]): Pick<ValeurRobot, "valeur" | "pieces" | "sansTarif"> {
  return { valeur: centimes(lignes.reduce((n, l) => n + l.valeur, 0)), pieces: lignes.reduce((n, l) => n + l.pieces, 0), sansTarif: lignes.reduce((n, l) => n + l.sansTarif, 0) };
}

/** « 1 234,50 € HT ». */
export function eurosHt(montant: number): string {
  return `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(montant).replace(/[\u202f\u00a0]/g, " ")} € HT`;
}

/** « dont 2 pièces sans tarif », ou rien. */
export const mentionSansTarif = (n: number): string => (n > 0 ? `dont ${n} pièce${n > 1 ? "s" : ""} sans tarif` : "");

// ---------------------------------------------------------------------------
// Suivi d'entretien et qualité de contrat
// ---------------------------------------------------------------------------

export type SuiviPreventifs = {
  /** Journées de maintenance préventive (une journée couvre toute la ferme, quel que soit le nombre de rapports). */
  journees: number;
  /** Kits validés (numéros de visite), dans l'ordre des dates. */
  kits: number[];
  /** Écart moyen réel entre deux journées, en mois (1 décimale) ; null avec moins de deux journées. */
  ecartMoyenMois: number | null;
  cibleMois: number;
};

export function suiviPreventifs(liste: readonly Pick<Intervention, "date" | "type" | "numeroVisite">[]): SuiviPreventifs {
  const preventifs = liste.filter((i) => i.type === "preventif").sort((a, b) => a.date.localeCompare(b.date));
  const dates = [...new Set(preventifs.map((i) => i.date))];
  const kits: number[] = [];
  for (const i of preventifs) if (i.numeroVisite && kits[kits.length - 1] !== i.numeroVisite) kits.push(i.numeroVisite);
  const premier = dates[0];
  const dernier = dates[dates.length - 1];
  const ecart = premier && dernier && dates.length > 1 ? joursEntre(premier, dernier) / (dates.length - 1) / 30.4375 : null;
  return { journees: dates.length, kits, ecartMoyenMois: ecart === null ? null : Math.round(ecart * 10) / 10, cibleMois: INTERVALLE_PREVENTIF_MOIS };
}

export function parTechnicien(liste: readonly Pick<Intervention, "technicien" | "dureeMinutes">[]): { technicien: string; visites: number; minutes: number }[] {
  const parNom = new Map<string, { technicien: string; visites: number; minutes: number }>();
  for (const i of liste) {
    const nom = i.technicien.trim() || "Non précisé";
    const t = parNom.get(nom) ?? { technicien: nom, visites: 0, minutes: 0 };
    t.visites++;
    t.minutes += minutesDe(i);
    parNom.set(nom, t);
  }
  return [...parNom.values()].sort((a, b) => b.visites - a.visites || b.minutes - a.minutes || a.technicien.localeCompare(b.technicien, "fr"));
}

/** Taux de présence du client ; null si aucune fiche de la période n'a la réponse (rien à afficher). */
export function presenceClient(liste: readonly Pick<Intervention, "clientPresent">[]): { renseignees: number; presents: number; taux: number } | null {
  const renseignees = liste.filter((i) => typeof i.clientPresent === "boolean");
  if (renseignees.length === 0) return null;
  const presents = renseignees.filter((i) => i.clientPresent).length;
  return { renseignees: renseignees.length, presents, taux: Math.round((presents / renseignees.length) * 100) };
}

// ---------------------------------------------------------------------------
// Parc : classement des fermes et moyennes
// ---------------------------------------------------------------------------

export type LigneClassement = {
  fermeId: string;
  nom: string;
  robots: number;
  interventions: number;
  depannages: number;
  minutes: number;
  astreintes: number;
  pieces: number;
  /** null pour une ferme sans robot. */
  heuresRobotAn: number | null;
  /** Durée propre à cette ferme quand sa période commence à sa première intervention (« Tout l'historique »). */
  annees?: number;
};

/** Date de la première intervention enregistrée de chaque ferme (jusqu'à `jour`). */
export function debutsParFerme(interventions: readonly Inter[], equipements: readonly Pick<Equipement, "id" | "fermeId">[], jour: string, archives: boolean): Map<string, string> {
  const debuts = new Map<string, string>();
  for (const { i, fermeId } of selectionner(interventions, equipements, { debut: "", fin: jour }, archives)) {
    const connu = debuts.get(fermeId);
    if (connu === undefined || i.date < connu) debuts.set(fermeId, i.date);
  }
  return debuts;
}

export const estRobot = (e: Pick<Equipement, "categorie">): boolean => e.categorie === "Station de traite";

/**
 * Une ligne par ferme de la concession (même sans intervention sur la période, pour une moyenne honnête).
 * `debuts` (« Tout l'historique ») : les moyennes d'une ferme partent de sa première intervention.
 */
export function classementFermes(situees: readonly Situee[], fermes: readonly Pick<Ferme, "id" | "nom">[], equipements: readonly Pick<Equipement, "fermeId" | "categorie">[], b: Bornes, debuts?: ReadonlyMap<string, string>): LigneClassement[] {
  const parFerme = new Map<string, Inter[]>();
  for (const { i, fermeId } of situees) parFerme.set(fermeId, [...(parFerme.get(fermeId) ?? []), i]);
  return fermes.map((f) => {
    const robots = equipements.filter((e) => e.fermeId === f.id && estRobot(e)).length;
    const liste = parFerme.get(f.id) ?? [];
    const debut = debuts?.get(f.id);
    const periode = bornesClient(b, debut);
    const ind = indicateurs(liste, periode, robots);
    return { fermeId: f.id, nom: f.nom, robots, interventions: ind.total, depannages: liste.filter((i) => i.type === "depannage").length, minutes: ind.minutes, astreintes: ind.astreintes, pieces: ind.pieces, heuresRobotAn: ind.heuresRobotAn, ...(debut ? { annees: anneesDe(periode) } : {}) };
  });
}

/** Moyennes du parc par robot et par an, sur les fermes qui ont au moins un robot. */
export function moyennesParc(classement: readonly LigneClassement[], b: Bornes): { robots: number; heuresRobotAn: number | null; depannagesRobotAn: number | null } {
  const equipees = classement.filter((l) => l.robots > 0);
  const robots = equipees.reduce((n, l) => n + l.robots, 0);
  if (robots === 0) return { robots: 0, heuresRobotAn: null, depannagesRobotAn: null };
  // Somme des années-robot : chaque ferme pèse le temps pendant lequel elle a été suivie.
  const robotsAns = equipees.reduce((n, l) => n + l.robots * (l.annees ?? anneesDe(b)), 0);
  return { robots, heuresRobotAn: equipees.reduce((n, l) => n + l.minutes, 0) / 60 / robotsAns, depannagesRobotAn: equipees.reduce((n, l) => n + l.depannages, 0) / robotsAns };
}

export const TRIS_CLASSEMENT = [
  { id: "interventions", label: "Interventions" },
  { id: "minutes", label: "Heures totales" },
  { id: "astreintes", label: "Astreintes" },
  { id: "pieces", label: "Pièces posées" },
  { id: "heuresRobotAn", label: "Heures / robot / an" },
] as const;
export type TriClassement = (typeof TRIS_CLASSEMENT)[number]["id"];

export function trierClassement(lignes: readonly LigneClassement[], tri: TriClassement): LigneClassement[] {
  return [...lignes].sort((a, b) => (b[tri] ?? -1) - (a[tri] ?? -1) || b.interventions - a.interventions || a.nom.localeCompare(b.nom, "fr"));
}

// ---------------------------------------------------------------------------
// Exports CSV (Excel : séparateur « ; », UTF-8 avec BOM, virgule décimale)
// ---------------------------------------------------------------------------

/** Nom de fichier sans accent ni espace. */
export const nomDeFichier = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";

export const nombreFr = (n: number, decimales = 1): string => n.toFixed(decimales).replace(".", ",");
export const heuresFr = (minutes: number): string => nombreFr(minutes / 60, 2);

export function versCsv(lignes: readonly (readonly (string | number)[])[]): string {
  const cellule = (v: string | number): string => {
    const brut = String(v);
    // Une cellule qui commence par = + - @ serait lue comme une formule par Excel.
    const texte = typeof v === "string" && /^[=+\-@]/.test(brut) ? `'${brut}` : brut;
    return /[";\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  return "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n") + "\r\n";
}

const dateFr = (iso: string): string => (DATE.test(iso) ? iso.split("-").reverse().join("/") : "");

export function csvPieces(pieces: readonly PieceBilan[], parc = false): string {
  return versCsv([
    ["Référence", "Désignation", "Quantité totale", "Nb interventions", "Dernière pose", "Occurrences garantie", parc ? "Fermes touchées" : "Récurrente"],
    ...pieces.map((p) => [p.reference, p.designation, p.quantite, p.interventions, dateFr(p.dernierePose), p.garanties, parc ? p.fermes : p.recurrente ? "Oui" : "Non"]),
  ]);
}

/** Détail des interventions de la période : jamais les notes entre techs. */
export function csvInterventions(liste: readonly Inter[], equipements: readonly Pick<Equipement, "id" | "nom">[]): string {
  const noms = new Map(equipements.map((e) => [e.id, e]));
  return versCsv([
    ["Date", "Type", "Équipement", "Technicien", "Astreinte", "Durée (h)", "Compte-rendu", "Pièces"],
    ...[...liste]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((i) => [
        dateFr(i.date),
        i.type === "depannage" ? "Dépannage" : i.numeroVisite ? `Préventif (visite ${i.numeroVisite})` : "Préventif",
        nomEquipementDe(i, null, (id) => noms.get(id)?.nom),
        i.technicien,
        i.astreinte ? "Oui" : "Non",
        minutesDe(i) > 0 ? heuresFr(minutesDe(i)) : "",
        texteCompteRendu(i).replace(/\s+/g, " ").trim(),
        i.pieces.map((p) => `${quantiteDe(p.quantite)} x ${normaliserReference(p.reference)}${p.designation.trim() ? ` ${p.designation.trim()}` : ""}`).join(" | "),
      ]),
  ]);
}

export function csvClassement(lignes: readonly LigneClassement[]): string {
  return versCsv([
    ["Ferme", "Robots", "Interventions", "Dépannages", "Heures totales", "Astreintes", "Pièces posées", "Heures / robot / an"],
    ...lignes.map((l) => [l.nom, l.robots, l.interventions, l.depannages, heuresFr(l.minutes), l.astreintes, l.pieces, l.heuresRobotAn === null ? "" : nombreFr(l.heuresRobotAn)]),
  ]);
}

// ---------------------------------------------------------------------------
// Bilan client (PDF) : document pour le rendez-vous, sans mention interne de commande
// ---------------------------------------------------------------------------

export type DonneesBilanContrat = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  ferme: string;
  ville: string;
  periode: Bornes;
  archives: boolean;
  robots: string[];
  indicateurs: Indicateurs;
  /** Indicateurs de la période de comparaison ; null sans comparaison. */
  precedent: Indicateurs | null;
  parc: { heuresRobotAn: number | null; depannagesRobotAn: number | null };
  mois: PointMensuel[];
  /** Les 15 pièces les plus posées. */
  pieces: PieceBilan[];
  preventifs: SuiviPreventifs;
  suivi: { libelle: string; dernier: string; prochain: string }[];
  techniciens: { technicien: string; visites: number; minutes: number }[];
  presence: { renseignees: number; presents: number; taux: number } | null;
};

export const TOP_PIECES_PDF = 15;
