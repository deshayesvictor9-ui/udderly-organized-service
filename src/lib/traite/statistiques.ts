// Statistiques, bilans, chronologie, historique récent et accès à la valeur des pièces.

import { estConseil, horsConseil } from "./conseil";
import type { LigneAstreinte } from "./astreinte";
import type { Concession, Equipement, Ferme, Intervention, TypeIntervention } from "./commun";
import { AUTRE_EQUIPEMENT, ajouterJours, ajouterMois, concerneRobot, estDeLaFerme, formatDateCourte, nomEquipementDe, normaliserReference, robotsDe, sansAccents } from "./commun";
import { libelleModele } from "./equipements";
import type { LigneSecretariat } from "./interventions";
import { compteRendu, filtrerLignes, formatTemps } from "./interventions";
import { echeanceCompresseur, echeanceOptitraite } from "./preventif";

// ---------------------------------------------------------------------------
// Chronologie : toutes les interventions de la concession
// ---------------------------------------------------------------------------

export type FiltresChronologie = { q: string; ferme: string; equipement: string; tech: string; type: "" | TypeIntervention; astreinte: boolean };

export function filtrerChronologie(lignes: LigneSecretariat[], f: FiltresChronologie): LigneSecretariat[] {
  return filtrerLignes(lignes, { q: f.q, ferme: f.ferme, tech: f.tech, nonSaisis: false, aCommander: false }).filter(
    ({ i }) => (!f.equipement || concerneRobot(i, f.equipement)) && (!f.type || i.type === f.type) && (!f.astreinte || i.astreinte),
  );
}

// ---------------------------------------------------------------------------
// Bilan annuel d'une ferme (PDF client) : jamais les « Notes entre techs »
// ---------------------------------------------------------------------------

export type PieceCumulee = { reference: string; designation: string; quantite: number };

/** Quantités posées par référence (normalisée), de la plus consommée à la moins consommée. */
export function cumulerPieces(interventions: Pick<Intervention, "pieces">[]): PieceCumulee[] {
  const parRef = new Map<string, PieceCumulee>();
  for (const i of interventions) {
    for (const p of i.pieces) {
      const ref = normaliserReference(p.reference);
      if (!ref) continue;
      const cumul = parRef.get(ref) ?? { reference: ref, designation: "", quantite: 0 };
      cumul.quantite += Math.max(1, p.quantite || 1);
      if (!cumul.designation && p.designation.trim()) cumul.designation = p.designation.trim();
      parRef.set(ref, cumul);
    }
  }
  return [...parRef.values()].sort((a, b) => b.quantite - a.quantite || a.reference.localeCompare(b.reference));
}

export type DonneesBilan = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  annee: number;
  ferme: string;
  ville: string;
  equipements: { nom: string; detail: string }[];
  preventifs: number;
  depannages: number;
  minutesDepannage: number;
  lignes: { date: string; equipement: string; libelle: string; technicien: string; temps: string; resume: string }[];
  pieces: PieceCumulee[];
  /** État du suivi au jour de l'édition (préventif, Optitraite par robot, compresseur) ; absent si le jour n'est pas fourni. */
  suivi?: { libelle: string; dernier: string; prochain: string }[];
};

/**
 * Bilan de l'année pour une ferme. Chaque champ est recopié un par un depuis la ferme, ses équipements
 * (nom, modèle, n° de série) et ses interventions : les notes entre techs n'en font volontairement pas partie.
 */
export function donneesBilan(
  concession: Pick<Concession, "nom" | "adresse" | "telephone">,
  ferme: Pick<Ferme, "id" | "nom" | "commune"> & Partial<Pick<Ferme, "dernierEntretien" | "prochainEntretien" | "dernierKit" | "prochainKit" | "dernierCompresseur" | "intervalleCompresseur">>,
  equipements: (Pick<Equipement, "id" | "fermeId" | "nom" | "categorie" | "numeroSerie" | "modele" | "generation"> & Partial<Pick<Equipement, "dernierOptitraite">>)[],
  interventions: Intervention[],
  annee: number,
  /** Jour de l'édition : ajoute l'état du suivi (préventif, Optitraite, compresseur). */
  jour?: string,
): DonneesBilan {
  const eqs = equipements.filter((e) => e.fermeId === ferme.id);
  const noms = new Map(eqs.map((e) => [e.id, e.nom]));
  const prefixe = `${annee}-`;
  const ids = new Set(noms.keys());
  const liste = interventions.filter((i) => estDeLaFerme(i, ferme.id, ids) && i.date.startsWith(prefixe)).sort((a, b) => a.date.localeCompare(b.date));
  const depannages = liste.filter((i) => i.type === "depannage");
  return {
    concession: concession.nom,
    adresse: concession.adresse,
    telephone: concession.telephone,
    annee,
    ferme: ferme.nom,
    ville: ferme.commune,
    equipements: eqs.map((e) => ({ nom: e.nom, detail: [libelleModele(e) || e.categorie, e.numeroSerie ? `N° ${e.numeroSerie}` : ""].filter(Boolean).join(" · ") })),
    preventifs: liste.filter((i) => i.type === "preventif").length,
    depannages: depannages.length,
    minutesDepannage: depannages.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    lignes: liste.map((i) => ({
      date: i.date,
      equipement: nomEquipementDe(i, null, (id) => noms.get(id)).replace(/^—$/, ""),
      libelle: i.type === "depannage" ? "Dépannage" : estConseil(i) ? "Conseil de performance" : i.numeroVisite ? `Préventif — Visite ${i.numeroVisite}` : "Préventif",
      technicien: i.technicien,
      temps: i.type === "depannage" ? formatTemps(i) : "",
      resume: [compteRendu(i).principal, compteRendu(i).complement, i.type === "depannage" ? "" : i.remarques].map((t) => t.trim()).filter(Boolean).join(" — "),
    })),
    pieces: cumulerPieces(liste),
    ...(jour ? { suivi: suiviBilan(ferme, eqs.filter((e) => e.categorie === "Station de traite").map((e) => ({ nom: e.nom, dernierOptitraite: e.dernierOptitraite ?? null })), jour) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Statistiques (admin)
// ---------------------------------------------------------------------------

export const PERIODES_STATS = [
  { id: "30j", label: "30 jours" },
  { id: "90j", label: "90 jours" },
  { id: "12m", label: "12 mois" },
  { id: "annee", label: "Année en cours" },
] as const;

export type PeriodeStats = (typeof PERIODES_STATS)[number]["id"];

/** Premier jour de la période qui se termine aujourd'hui. */
export function debutPeriode(periode: PeriodeStats, jour: string): string {
  if (periode === "annee") return `${jour.slice(0, 4)}-01-01`;
  if (periode === "12m") return ajouterJours(ajouterMois(jour, -12), 1);
  return ajouterJours(jour, periode === "30j" ? -29 : -89);
}

export type Statistiques = {
  total: number;
  depannages: number;
  preventifs: number;
  minutesDepannage: number;
  /** Rapports de la période pas encore saisis dans Codial. */
  enAttenteCodial: number;
  minutesAstreinte: number;
  topEquipements: { equipementId: string; equipement: string; ferme: string; depannages: number; minutes: number }[];
  topPieces: PieceCumulee[];
  parTechnicien: { technicien: string; nombre: number }[];
};

const HORS_ROBOT = "hors-robot:";

/** Indicateurs entre deux dates (bornes comprises). */
export function statistiques(
  interventions: Intervention[],
  equipements: Pick<Equipement, "id" | "nom" | "fermeId">[],
  fermes: Pick<Ferme, "id" | "nom">[],
  astreintes: Pick<LigneAstreinte, "date" | "minutes">[],
  debut: string,
  fin: string,
): Statistiques {
  const liste = horsConseil(interventions.filter((i) => i.date >= debut && i.date <= fin));
  const depannages = liste.filter((i) => i.type === "depannage");
  const parEquipement = new Map<string, { depannages: number; minutes: number }>();
  for (const i of depannages) {
    // Hors robot : regroupé par ferme sous « Autre (hors robot) ».
    // Dépannage sur plusieurs robots : compté pour chacun, le temps partagé à parts égales.
    const ids = robotsDe(i);
    const cles = ids.length > 0 ? ids : [`${HORS_ROBOT}${i.fermeId ?? ""}`];
    for (const cle of cles) {
      const cumul = parEquipement.get(cle) ?? { depannages: 0, minutes: 0 };
      cumul.depannages++;
      cumul.minutes += Math.round(Math.max(0, i.dureeMinutes ?? 0) / cles.length);
      parEquipement.set(cle, cumul);
    }
  }
  const parTech = new Map<string, number>();
  for (const i of liste) parTech.set(i.technicien, (parTech.get(i.technicien) ?? 0) + 1);
  return {
    total: liste.length,
    depannages: depannages.length,
    preventifs: liste.length - depannages.length,
    minutesDepannage: depannages.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    enAttenteCodial: liste.filter((i) => !i.saisiCodial).length,
    minutesAstreinte: astreintes.filter((a) => a.date >= debut && a.date <= fin).reduce((n, a) => n + a.minutes, 0),
    topEquipements: [...parEquipement]
      .map(([equipementId, c]) => {
        const horsRobot = equipementId.startsWith(HORS_ROBOT);
        const eq = horsRobot ? undefined : equipements.find((e) => e.id === equipementId);
        const fermeId = horsRobot ? equipementId.slice(HORS_ROBOT.length) : eq?.fermeId;
        return { equipementId, equipement: horsRobot ? AUTRE_EQUIPEMENT : (eq?.nom ?? "—"), ferme: fermes.find((f) => f.id === fermeId)?.nom ?? "—", ...c };
      })
      .sort((a, b) => b.minutes - a.minutes || b.depannages - a.depannages || a.equipement.localeCompare(b.equipement))
      .slice(0, 5),
    topPieces: cumulerPieces(liste).slice(0, 5),
    parTechnicien: [...parTech].map(([technicien, nombre]) => ({ technicien, nombre })).sort((a, b) => b.nombre - a.nombre || a.technicien.localeCompare(b.technicien)),
  };
}

// ---------------------------------------------------------------------------------------------
// Statistiques enrichies : compteurs de période et top des pannes.
// ---------------------------------------------------------------------------------------------

export type CompteursPeriode = { interventions: number; minutes: number; astreinte: number; journee: number; /** Part des interventions en astreinte, en % arrondi. */ partAstreinte: number };

type InterventionStat = Pick<Intervention, "date" | "type" | "dureeMinutes" | "astreinte" | "saisiCodial" | "probleme">;

/** Interventions de la période ; `inclureArchive` à faux écarte celles déjà saisies dans Codial (dont l'historique importé). */
export function interventionsPeriode<I extends Pick<Intervention, "date" | "saisiCodial">>(interventions: readonly I[], debut: string, fin: string, inclureArchive: boolean): I[] {
  return interventions.filter((i) => i.date >= debut && i.date <= fin && (inclureArchive || !i.saisiCodial));
}

export function compteursPeriode(interventions: readonly InterventionStat[]): CompteursPeriode {
  const astreinte = interventions.filter((i) => i.astreinte).length;
  return {
    interventions: interventions.length,
    minutes: interventions.reduce((n, i) => n + Math.max(0, i.dureeMinutes ?? 0), 0),
    astreinte,
    journee: interventions.length - astreinte,
    partAstreinte: interventions.length ? Math.round((astreinte / interventions.length) * 100) : 0,
  };
}

const MOTS_VIDES_PANNE = new Set(["PB", "PBS", "PROBLEME", "PROBLEMES", "DE", "DU", "DES", "D", "LA", "LE", "LES", "L", "SUR", "AU", "AUX", "EN", "ET", "A", "UN", "UNE", "ROBOT", "ROBOTS", "CLASSIC", "V300", "VMS"]);

/**
 * Ramène une description de panne à ses mots-clés pour regrouper les variantes :
 * « PB LAVAGE VMS1 », « Pb de lavage V300 » et « PB LAVAGES » deviennent « Lavage ».
 */
export function normaliserPanne(description: string): string {
  const mots = sansAccents(description)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .split(" ")
    .filter((m) => m && !MOTS_VIDES_PANNE.has(m) && !/^\d+$/.test(m) && !/^(VMS|R|V|N)\d+$/.test(m))
    .map((m) => (m.length > 4 && m.endsWith("S") ? m.slice(0, -1) : m));
  const cle = mots.join(" ");
  return cle ? cle.charAt(0) + cle.slice(1).toLowerCase() : "Non précisé";
}

export type PanneFrequente = { panne: string; nombre: number; minutes: number; /** Part des dépannages de la sélection, en % arrondi. */ part: number };

/** Pannes les plus fréquentes parmi les dépannages reçus, regroupées par description normalisée. */
export function topPannes(interventions: readonly InterventionStat[], limite = 10): PanneFrequente[] {
  const depannages = interventions.filter((i) => i.type === "depannage");
  const cumul = new Map<string, { nombre: number; minutes: number }>();
  for (const i of depannages) {
    const cle = normaliserPanne(i.probleme);
    const c = cumul.get(cle) ?? { nombre: 0, minutes: 0 };
    c.nombre++;
    c.minutes += Math.max(0, i.dureeMinutes ?? 0);
    cumul.set(cle, c);
  }
  return [...cumul]
    .map(([panne, c]) => ({ panne, ...c, part: Math.round((c.nombre / depannages.length) * 100) }))
    .sort((a, b) => b.nombre - a.nombre || b.minutes - a.minutes || a.panne.localeCompare(b.panne, "fr"))
    .slice(0, limite);
}

// ---------------------------------------------------------------------------
// Historique récent (chargé à l'ouverture) et historique complet (à la demande)
// ---------------------------------------------------------------------------

const MOIS_HISTORIQUE_RECENT = 12;

/** Première date chargée à l'ouverture de l'application : il y a 12 mois, jour pour jour. */
export function debutHistoriqueRecent(jour: string): string {
  return ajouterMois(jour, -MOIS_HISTORIQUE_RECENT);
}

/** Réunit deux lectures d'interventions sans doublon (une même intervention peut venir des deux). */
export function fusionnerInterventions<T extends { id: string }>(recentes: T[], anciennes: T[]): T[] {
  const vues = new Set(recentes.map((i) => i.id));
  return [...recentes, ...anciennes.filter((i) => !vues.has(i.id))];
}

// ---------------------------------------------------------------------------
// Suivi des entretiens dans le bilan annuel
// ---------------------------------------------------------------------------

/** Lignes « Suivi des entretiens et contrôles » du bilan annuel : préventif de la ferme, Optitraite par robot, compresseur. */
export function suiviBilan(
  ferme: Partial<Pick<Ferme, "dernierEntretien" | "prochainEntretien" | "dernierKit" | "prochainKit" | "dernierCompresseur" | "intervalleCompresseur">>,
  stations: readonly Pick<Equipement, "nom" | "dernierOptitraite">[],
  jour: string,
): { libelle: string; dernier: string; prochain: string }[] {
  const date = (d: string | null | undefined, kit?: number | null) => (d ? formatDateCourte(d) + (kit ? ` (kit ${kit})` : "") : "Non renseigné");
  const compresseur = echeanceCompresseur(ferme.dernierCompresseur, ferme.intervalleCompresseur, jour);
  return [
    { libelle: "Maintenance préventive", dernier: date(ferme.dernierEntretien, ferme.dernierKit), prochain: date(ferme.prochainEntretien, ferme.prochainKit) },
    ...stations.map((e) => {
      const o = echeanceOptitraite(e.dernierOptitraite, jour);
      return { libelle: `Contrôle Optitraite - ${e.nom}`, dernier: date(o.dernier), prochain: o.prochain ? date(o.prochain) : "À planifier" };
    }),
    { libelle: "Entretien compresseur", dernier: date(compresseur.dernier), prochain: compresseur.echeance ? date(compresseur.echeance) : "À faire" },
  ];
}
