// Quels documents du stockage concernent quel robot : le modèle et les années sont lus dans les noms des
// dossiers et du fichier (« V300/2021-2022/… », « Classic/Schéma avant 2012.pdf »).
import type { FichierDocument } from "./documents-regles";
import { generationPourModele, sansAccents, type Equipement, type Modele } from "./traite";

/** Mois comptés depuis l'an 0 (année × 12 + mois) ; ±Infinity pour « avant » et « après ». */
export type Periode = { debut: number; fin: number };
export type CibleDocument = { /** null : Classic et V300. */ modele: Modele | null; /** null : toutes les années. */ periode: Periode | null };

const MOIS = ["janv", "fevr", "mars", "avr", "mai", "juin", "juil", "aout", "sept", "oct", "nov", "dec"];
const NOM_MOIS = "janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|janv|fevr|avr|juil|sept|oct|nov|dec";
// Une année seule (« 2021 »), précédée ou non d'un mois (« juin 2025 », « 06.2025 »). Jamais au milieu d'un numéro.
const POINT = `(?:\\b(${NOM_MOIS})\\.? ?|(?<!\\d)(0?[1-9]|1[0-2])\\.)?(?<!\\d)(20[0-4]\\d)(?!\\d)`;

type Point = { debut: number; fin: number };
function point(nomMois: string | undefined, numero: string | undefined, annee: string): Point {
  const a = Number(annee) * 12;
  const m = nomMois ? MOIS.findIndex((x) => nomMois.startsWith(x)) : numero ? Number(numero) - 1 : -1;
  return m < 0 ? { debut: a, fin: a + 11 } : { debut: a + m, fin: a + m };
}

const enveloppe = (p: Periode[]): Periode | null => (p.length === 0 ? null : { debut: Math.min(...p.map((x) => x.debut)), fin: Math.max(...p.map((x) => x.fin)) });

/** Années écrites dans un nom. `precise` : une tranche (« 2012-2013 », « avant 2021 »), pas une année isolée. */
export function lirePeriode(nom: string): { periode: Periode; precise: boolean } | null {
  // Les dates complètes et les dates de révision ne sont pas des années de robot.
  const texte = sansAccents(nom)
    .replace(/[_()[\]]+/g, " ")
    .replace(/(?<!\d)(?:\d{1,2}[-.]\d{1,2}[-.](?:\d{4}|\d{2})|\d{4}[-.]\d{1,2}[-.]\d{1,2})(?!\d)/g, " ")
    .replace(new RegExp(`\\b(?:rev|revision|version|edition|maj|mise a jour)\\b[ .:-]*(?:du |de )?${POINT}`, "g"), " ")
    .replace(/\s+/g, " ");

  const tranches: Periode[] = [];
  for (const m of texte.matchAll(new RegExp(`${POINT} ?(?:-|–|—|>| a | au | jusqu'?a | jusqu'?en ) ?${POINT}`, "g"))) {
    const de = point(m[1], m[2], m[3]!);
    const a = point(m[4], m[5], m[6]!);
    if (de.debut <= a.fin) tranches.push({ debut: de.debut, fin: a.fin });
  }
  // « 2012-13 »
  for (const m of texte.matchAll(/(?<!\d)(20[0-4]\d) ?- ?(\d\d)(?![\d])/g)) {
    const de = Number(m[1]);
    const a = 2000 + Number(m[2]);
    if (a > de && a - de <= 20) tranches.push({ debut: de * 12, fin: a * 12 + 11 });
  }
  if (tranches.length > 0) return { periode: enveloppe(tranches)!, precise: true };

  const bornes: Periode[] = [];
  for (const m of texte.matchAll(new RegExp(`(\\bavant|\\bjusqu'?a|\\bjusqu'?en|\\bjusque|<|\\bapres|\\bdepuis|\\ba partir d[eu]|\\bdes|>) ?${POINT}`, "g"))) {
    const mot = m[1]!;
    const p = point(m[2], m[3], m[4]!);
    if (mot === "avant" || mot === "<") bornes.push({ debut: -Infinity, fin: p.debut - 1 });
    else if (mot.startsWith("jusqu")) bornes.push({ debut: -Infinity, fin: p.fin });
    else if (mot === "apres" || mot === ">") bornes.push({ debut: p.fin + 1, fin: Infinity });
    else bornes.push({ debut: p.debut, fin: Infinity });
  }
  for (const m of texte.matchAll(new RegExp(`${POINT} ?(?:\\+|et \\+|et plus\\b|et apres\\b|et superieur(?:e)?\\b)`, "g"))) bornes.push({ debut: point(m[1], m[2], m[3]!).debut, fin: Infinity });
  for (const m of texte.matchAll(new RegExp(`${POINT} ?et anterieur(?:e)?\\b`, "g"))) bornes.push({ debut: -Infinity, fin: point(m[1], m[2], m[3]!).fin });
  if (bornes.length > 0) return { periode: enveloppe(bornes)!, precise: true };

  const seules = [...texte.matchAll(new RegExp(POINT, "g"))].map((m) => point(m[1], m[2], m[3]!));
  return seules.length > 0 ? { periode: enveloppe(seules)!, precise: false } : null;
}

/** Modèle et années visés par un document, d'après son chemin. Le nom le plus proche du fichier l'emporte. */
export function cibleDocument(chemin: string): CibleDocument {
  const noms = chemin.split("/");
  noms[noms.length - 1] = noms[noms.length - 1]!.replace(/\.[a-z0-9]{1,5}$/i, "");
  let modele: Modele | null | undefined;
  let tranche: Periode | undefined;
  let annee: Periode | undefined;
  for (const nom of [...noms].reverse()) {
    if (modele === undefined) {
      const texte = sansAccents(nom);
      const classic = /classi(c|que)/.test(texte);
      const v300 = /(^|[^a-z0-9])(vms)?[ _-]?v[ _-]?300(?!\d)/.test(texte);
      if (classic || v300) modele = classic && v300 ? null : classic ? "VMS Classic" : "VMS V300";
    }
    const lue = lirePeriode(nom);
    if (lue?.precise) tranche ??= lue.periode;
    else if (lue) annee ??= lue.periode;
  }
  return { modele: modele ?? null, periode: tranche ?? annee ?? null };
}

/** Années de fabrication de chaque modèle : une date de mise en route hors de ces années ne dit rien des schémas. */
const ANNEES_MODELE: Record<Modele, Periode> = {
  "VMS Classic": { debut: 2006 * 12, fin: 2017 * 12 + 11 },
  "VMS V300": { debut: 2018 * 12, fin: Infinity },
};

type Robot = Pick<Equipement, "modele" | "generation" | "miseEnRoute">;

/** Années du robot : la tranche choisie sur sa fiche, sinon sa mise en route ; null quand on ne sait pas. */
export function periodeRobot(robot: Robot): { periode: Periode; libelle: string } | null {
  const generation = generationPourModele(robot.modele, robot.generation);
  const lue = generation ? lirePeriode(generation) : null;
  if (lue) return { periode: lue.periode, libelle: generation! };
  const [, annee, mois] = /^(\d{4})-(\d{2})/.exec(robot.miseEnRoute ?? "") ?? [];
  if (!robot.modele || !annee || !mois) return null;
  const jour = Number(annee) * 12 + Number(mois) - 1;
  const modele = ANNEES_MODELE[robot.modele];
  return jour >= modele.debut && jour <= modele.fin ? { periode: { debut: jour, fin: jour }, libelle: annee } : null;
}

const seRecoupent = (a: Periode, b: Periode) => a.debut <= b.fin && b.debut <= a.fin;

export type DocumentsRobot = {
  /** Documents réservés à certaines années, dont celles du robot (toutes celles du modèle si on ne les connaît pas). */
  selonAnnee: FichierDocument[];
  /** Documents sans année : pour tous les robots du modèle. */
  communs: FichierDocument[];
  /** null : année du robot inconnue. */
  annee: string | null;
};

export function documentsDuRobot(fichiers: readonly FichierDocument[], robot: Robot): DocumentsRobot {
  const connue = periodeRobot(robot);
  const periode = connue?.periode ?? (robot.modele ? ANNEES_MODELE[robot.modele] : null);
  const tri = (a: FichierDocument, b: FichierDocument) => a.chemin.localeCompare(b.chemin, "fr", { numeric: true, sensitivity: "base" });
  const selonAnnee: FichierDocument[] = [];
  const communs: FichierDocument[] = [];
  for (const f of fichiers) {
    const cible = cibleDocument(f.chemin);
    if (cible.modele && cible.modele !== robot.modele) continue;
    if (!cible.periode) communs.push(f);
    else if (!periode || seRecoupent(cible.periode, periode)) selonAnnee.push(f);
  }
  return { selonAnnee: selonAnnee.sort(tri), communs: communs.sort(tri), annee: connue?.libelle ?? null };
}
