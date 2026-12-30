// Horaires, périodes et feuille d'astreinte.

import { ajouterJours, estFerie, estWeekend, formatDateCourte, formatDuree, jourSemaine, nomJour } from "./commun";

// ---------------------------------------------------------------------------
// Astreinte : heures normales du lundi au vendredi de 08:00 à 17:00 ; tout le reste est de l'astreinte
// ---------------------------------------------------------------------------

export const DEBUT_JOURNEE = 8 * 60;

export const FIN_JOURNEE = 17 * 60;

const JOUR_MIN = 24 * 60;

export type PeriodeAstreinte = "semaine_hors_horaires" | "weekend";

export const PERIODES_ASTREINTE = ["semaine_hors_horaires", "weekend"] as const satisfies readonly PeriodeAstreinte[];

export const LIBELLE_PERIODE: Record<PeriodeAstreinte, string> = { semaine_hors_horaires: "Semaine", weekend: "Week-end" };

export const periodeDepuisBase = (valeur: unknown): PeriodeAstreinte => (valeur === "weekend" ? "weekend" : "semaine_hors_horaires");

/** "18:30" -> 1110 ; null si ce n'est pas une heure HH:MM. */
export function minutesDeHeure(heure: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((heure ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const heureDeMinutes = (minutes: number): string => {
  const m = ((minutes % JOUR_MIN) + JOUR_MIN) % JOUR_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const periodeDuJour = (iso: string): PeriodeAstreinte => (estWeekend(iso) || estFerie(iso) ? "weekend" : "semaine_hors_horaires");

/** Semaine du lundi au dimanche qui contient ce jour. */
export function semaineDe(jour: string): { debut: string; fin: string } {
  const debut = ajouterJours(jour, -((jourSemaine(jour) + 6) % 7));
  return { debut, fin: ajouterJours(debut, 6) };
}

/** Durée entre deux heures, passage après minuit compris : 23:00 -> 01:00 = 120. null sans les deux heures. */
export function dureeHoraire(debut: string | null | undefined, fin: string | null | undefined): number | null {
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d === null || f === null) return null;
  return (((f - d) % JOUR_MIN) + JOUR_MIN) % JOUR_MIN;
}

/**
 * L'intervention tombe-t-elle en astreinte ? Samedi ou dimanche, ou un jour de semaine avec un début
 * avant 08:00 ou après 17:00, une fin après 17:00 ou avant 08:00, ou une fin après minuit.
 */
export function astreinteDetectee(date: string, debut: string | null | undefined, fin: string | null | undefined): boolean {
  if (date && (estWeekend(date) || estFerie(date)) && (minutesDeHeure(debut) !== null || minutesDeHeure(fin) !== null)) return true;
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d !== null && (d < DEBUT_JOURNEE || d >= FIN_JOURNEE)) return true;
  if (f !== null && (f > FIN_JOURNEE || f < DEBUT_JOURNEE)) return true;
  return d !== null && f !== null && f < d;
}

/**
 * Heure tapée au clavier, ramenée à HH:MM : « 830 » ou « 0830 » → 08:30, « 1830 » → 18:30, « 8h30 », « 8.30 »,
 * « 8:30 » → 08:30, « 18 » ou « 18h » → 18:00, « 9 » → 09:00. null : vide ou heure impossible (25h, 8h75).
 */
export function reconnaitreHeure(saisie: string | null | undefined): string | null {
  const t = (saisie ?? "").toLowerCase().replace(/\s+/g, "");
  const separe = /^(\d{1,2})[h:.,](\d{0,2})$/.exec(t);
  // Sans séparateur : 1 ou 2 chiffres sont des heures, 3 ou 4 chiffres finissent par les minutes.
  const m = separe ? [separe[1], separe[2]] : /^\d{1,2}$/.test(t) ? [t, ""] : /^\d{3,4}$/.test(t) ? [t.slice(0, -2), t.slice(-2)] : null;
  if (!m) return null;
  const heures = Number(m[0]);
  const minutes = Number(m[1] || 0);
  if (heures > 23 || minutes > 59) return null;
  return `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Aide à la frappe : une saisie déjà complète (« 1830 », « 8h30 », « 18:30 ») est mise au format sans attendre. */
export function heureComplete(saisie: string): string | null {
  return /^\s*(\d{4}|\d{1,2}[hH:.,]\d{2})\s*$/.test(saisie) ? reconnaitreHeure(saisie) : null;
}

/** Jour et heure à Paris, quel que soit le fuseau de l'appareil ou du serveur. */
export function momentParis(maintenant: Date = new Date()): { date: string; heure: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(maintenant);
  const lu = (type: string) => parts.find((x) => x.type === type)?.value ?? "";
  return { date: `${lu("year")}-${lu("month")}-${lu("day")}`, heure: `${lu("hour")}:${lu("minute")}` };
}

/**
 * Case « Astreinte » cochée d'office à l'ouverture d'une nouvelle intervention : samedi et dimanche toute la journée,
 * du lundi au vendredi avant 08:00 ou à partir de 17:00 (heure de Paris). Le technicien peut toujours la décocher.
 */
export function astreinteAOuverture(maintenant: Date = new Date()): boolean {
  const { date, heure } = momentParis(maintenant);
  return astreinteDetectee(date, heure, null);
}

/** Une ligne à porter sur la feuille d'astreinte. Sans horaires, `debut` et `fin` sont vides. */
export type SegmentAstreinte = { date: string; debut: string; fin: string; minutes: number; periode: PeriodeAstreinte };

/**
 * Portions d'astreinte d'une intervention. Un jour de semaine, seule la partie hors 08:00–17:00 compte
 * (mardi 16:00 -> 18:30 = 17:00 -> 18:30 ; 06:00 -> 18:30 = deux lignes, matin et soir) ; le week-end, tout compte.
 * Sans horaires, la durée saisie est reportée telle quelle. Une intervention entièrement en heures normales
 * mais passée en astreinte à la main est comptée en entier.
 */
export function segmentsAstreinte(date: string, debut: string | null | undefined, fin: string | null | undefined, dureeMinutes: number | null): SegmentAstreinte[] {
  const d = minutesDeHeure(debut);
  const f = minutesDeHeure(fin);
  if (d === null || f === null) return [{ date, debut: "", fin: "", minutes: Math.max(0, Math.round(dureeMinutes ?? 0)), periode: periodeDuJour(date) }];
  const e = f < d ? f + JOUR_MIN : f;
  let restes: [number, number][] = [[d, e]];
  for (const k of [0, 1]) {
    if (estWeekend(ajouterJours(date, k)) || estFerie(ajouterJours(date, k))) continue;
    const [a, b] = [k * JOUR_MIN + DEBUT_JOURNEE, k * JOUR_MIN + FIN_JOURNEE];
    restes = restes.flatMap(([x, y]): [number, number][] => (y <= a || x >= b ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]]));
  }
  restes = restes.filter(([x, y]) => y > x);
  if (restes.length === 0) restes = [[d, e]];
  // Quand la nuit traverse la frontière semaine/week-end, répartir les minutes entre les deux types.
  const jourSuivant = ajouterJours(date, 1);
  const portions: [number, number][] = restes.flatMap(([x, y]): [number, number][] =>
    x < JOUR_MIN && y > JOUR_MIN && periodeDuJour(date) !== periodeDuJour(jourSuivant)
      ? [[x, JOUR_MIN], [JOUR_MIN, y]] : [[x, y]],
  );
  return portions.map(([x, y]) => {
    const jour = ajouterJours(date, Math.floor(x / JOUR_MIN));
    return { date: jour, debut: heureDeMinutes(x), fin: heureDeMinutes(y), minutes: y - x, periode: periodeDuJour(jour) };
  });
}

/** Petit texte du formulaire : ce qui sera porté sur la feuille d'astreinte. */
export function explicationAstreinte(segments: SegmentAstreinte[], debut: string | null | undefined, fin: string | null | undefined, trajetMinutes = 0): string {
  if (trajetMinutes > 0) {
    const surPlace = explicationAstreinte(segments, debut, fin);
    const total = segments.reduce((n, s) => n + s.minutes, 0) + minutesTrajet(trajetMinutes);
    return `${surPlace} Trajet ajouté : ${formatDuree(minutesTrajet(trajetMinutes))}. Total astreinte : ${formatDuree(total)}.`;
  }
  const total = segments.reduce((n, s) => n + s.minutes, 0);
  if (segments.every((s) => !s.debut)) return total > 0 ? `Sans horaires : la durée saisie (${formatDuree(total)}) sera portée sur la feuille d'astreinte.` : "Sans horaires ni durée : la ligne d'astreinte sera à compléter sur la feuille.";
  const detail = segments.map((s) => `${s.debut} → ${s.fin}`).join(" et ");
  const partiel = total < (dureeHoraire(debut, fin) ?? 0);
  return `${partiel ? "Seule la partie hors 8h–17h est comptée" : "Astreinte comptée"} : ${detail} (${formatDuree(total)}).`;
}

/** Une ligne de la feuille d'astreinte d'un technicien. */
export type LigneAstreinte = {
  id: string;
  techId: string;
  technicien: string;
  interventionId: string | null;
  ferme: string;
  date: string;
  /** "" quand les horaires ne sont pas connus. */
  debut: string;
  fin: string;
  minutes: number;
  periode: PeriodeAstreinte;
  motif: string;
  envoyee: boolean;
};

/** Lignes d'un technicien sur une période (bornes comprises), dans l'ordre chronologique. */
export function lignesAstreinte(lignes: LigneAstreinte[], techId: string, debut: string, fin: string): LigneAstreinte[] {
  return lignes
    .filter((l) => l.techId === techId && l.date >= debut && l.date <= fin)
    .sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut) || a.id.localeCompare(b.id));
}

export function totauxAstreinte(lignes: Pick<LigneAstreinte, "minutes" | "periode">[]): { semaine: number; weekend: number; total: number } {
  const semaine = lignes.filter((l) => l.periode === "semaine_hors_horaires").reduce((n, l) => n + l.minutes, 0);
  const weekend = lignes.filter((l) => l.periode === "weekend").reduce((n, l) => n + l.minutes, 0);
  return { semaine, weekend, total: semaine + weekend };
}

/** Contenu de la feuille d'astreinte (PDF et mail). */
export type DonneesAstreinte = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  technicien: string;
  debut: string;
  fin: string;
  lignes: LigneAstreinte[];
};

/** Lien mailto: vers le secrétariat avec le récapitulatif de la feuille d'astreinte. */
export function lienMailAstreinte(email: string, d: Pick<DonneesAstreinte, "technicien" | "debut" | "fin" | "lignes">): string {
  const t = totauxAstreinte(d.lignes);
  const objet = `Feuille d'astreinte Lait's Track - ${d.technicien} - ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`;
  const corps = [
    `Feuille d'astreinte - ${d.technicien}`,
    `Période : du ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`,
    "Plage normale : lundi au vendredi, 8h-17h",
    "",
    ...(d.lignes.length > 0
      ? d.lignes.map((l) => `- ${nomJour(l.date)} ${formatDateCourte(l.date)} | ${l.debut && l.fin ? `${l.debut}-${l.fin}` : "horaires non renseignés"} | ${formatDuree(l.minutes)} | ${LIBELLE_PERIODE[l.periode]} | ${l.ferme || "-"}${l.motif ? ` | ${l.motif}` : ""}`)
      : ["Aucune ligne d'astreinte sur cette période."]),
    "",
    `Total Semaine (hors 8h-17h) : ${formatDuree(t.semaine)}`,
    `Total Week-end (Sam / Dim) : ${formatDuree(t.weekend)}`,
    `Total général d'astreinte : ${formatDuree(t.total)}`,
  ].join("\n");
  const destinataire = /^[^\s@?&]+@[^\s@?&]+$/.test(email.trim()) ? email.trim() : "";
  return `mailto:${destinataire}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
}

// ---------------------------------------------------------------------------
// Enregistrement d'une intervention : ce que la création en base reçoit
// ---------------------------------------------------------------------------

/**
 * Lignes de la feuille d'astreinte telles que la base les attend, une par portion (voir `segmentsAstreinte`).
 * Seule conversion pour la création, la modification complète et la correction des horaires.
 */
export function lignesFeuilleAstreinte(date: string, debut: string | null | undefined, fin: string | null | undefined, dureeMinutes: number | null, trajetMinutes = 0) {
  const segments = segmentsAstreinte(date, debut, fin, dureeMinutes);
  const trajet = minutesTrajet(trajetMinutes);
  if (trajet > 0) segments.push({ date, debut: "", fin: "", minutes: trajet, periode: periodeDuJour(date) });
  return segments.map((s) => ({ entry_date: s.date, start_time: s.debut, end_time: s.fin, duration_minutes: s.minutes, period_type: s.periode }));
}

// ---------------------------------------------------------------------------
// Feuille d'astreinte : une saisie manuelle se découpe comme une intervention
// ---------------------------------------------------------------------------

/** Avec ses deux heures, une saisie manuelle devient les mêmes portions qu'une intervention (week-end et jours fériés compris). */
export function lignesSaisieAstreinte<T extends { date: string; debut: string; fin: string; minutes: number; periode: PeriodeAstreinte }>(saisie: T): T[] {
  if (!saisie.debut || !saisie.fin) return [saisie];
  return segmentsAstreinte(saisie.date, saisie.debut, saisie.fin, saisie.minutes).map((portion) => ({ ...saisie, ...portion }));
}


/** Le trajet facultatif est un total aller/retour, sans inventer d'horaires. */
export function minutesTrajet(valeur: unknown): number {
  const n = Number(valeur);
  return Number.isFinite(n) ? Math.min(2880, Math.max(0, Math.round(n))) : 0;
}

const TRAJET_RAPPORT = /(?:^|\n)Temps de trajet astreinte : (\d{1,4}) min(?=\n|$)/g;

/** Métadonnée rangée avant la présence client ; aucune nouvelle colonne ni prix sur les rapports. */
export function separerTrajet(texte: string): { texte: string; trajetMinutes: number } {
  let trajetMinutes = 0;
  const propre = texte.replace(TRAJET_RAPPORT, (_ligne, valeur: string) => {
    trajetMinutes = minutesTrajet(valeur);
    return "";
  });
  return { texte: propre === texte ? texte : propre.trimEnd(), trajetMinutes };
}

export function avecTrajet(texte: string, trajetMinutes: number): string {
  const propre = separerTrajet(texte).texte;
  const minutes = minutesTrajet(trajetMinutes);
  return minutes > 0 ? `${propre}${propre ? "\n\n" : ""}Temps de trajet astreinte : ${minutes} min` : propre;
}

/** Le motif partagé par les lignes indique qu'une ligne sans horaires représente le trajet. */
export function motifAvecTrajet(motif: string, trajetMinutes: number): string {
  return trajetMinutes > 0 ? `${motif.slice(0, 400)} — Trajet : ${minutesTrajet(trajetMinutes)} min (ligne sans horaires)` : motif;
}
