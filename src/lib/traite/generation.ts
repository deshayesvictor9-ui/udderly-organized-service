// Génération d'un robot (tranche de schémas électriques) déduite de sa date de mise en route.
// Calculée à l'affichage : rien n'est écrit en base tant que personne ne choisit une tranche à la main.

import type { Generation, Modele } from "./equipements";

/**
 * SEUILS DE GÉNÉRATION : à ajuster ici, et nulle part ailleurs. Dates "AAAA-MM-JJ", bornes incluses.
 * Chaque tranche commence à `depuis` et finit la veille de la suivante. `valeur` est la valeur du champ
 * « Année / Génération » de la fiche ; `tranche` est le texte du badge.
 */
export const SEUILS_GENERATION = {
  /** Avant cette année, la date est considérée comme une erreur de saisie. */
  premiereAnnee: 1998,
  /** Sans modèle renseigné, une mise en route jusqu'à cette date désigne un VMS Classic. */
  finClassic: "2017-12-31",
  /** Année de passage du Classic au V300 : le V300 proposé reste à confirmer. */
  anneeTransition: 2018,
  classic: [
    { depuis: "2006-01-01", valeur: "2006-2011", tranche: "2006–2011" },
    { depuis: "2012-01-01", valeur: "2012-2013", tranche: "2012–2013" },
    { depuis: "2014-01-01", valeur: "2014-2015", tranche: "2014–2015" },
    { depuis: "2016-01-01", valeur: "2016-2017", tranche: "2016–2017" },
  ],
  v300: [
    { depuis: "2018-01-01", valeur: "2018-2020 (Avant 2021)", tranche: "avant 2021" },
    { depuis: "2021-01-01", valeur: "2021-2022", tranche: "2021–2022" },
    { depuis: "2023-01-01", valeur: "2023-juin 2025", tranche: "2023–juin 2025" },
    { depuis: "2025-07-01", valeur: "Après juin 2025", tranche: "après juin 2025" },
  ],
} as const satisfies {
  premiereAnnee: number;
  finClassic: string;
  anneeTransition: number;
  classic: readonly { depuis: string; valeur: Generation; tranche: string }[];
  v300: readonly { depuis: string; valeur: Generation; tranche: string }[];
};

export type FamilleRobot = "Classic" | "V300";

const familleDuModele = (modele: Modele): FamilleRobot => (modele === "VMS Classic" ? "Classic" : "V300");

/** La date telle quelle si elle existe au calendrier, sinon null. */
function dateLisible(date: string | null | undefined): { jour: string; annee: number } | null {
  const [, a, m, j] = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "") ?? [];
  if (!a || !m || !j) return null;
  const jour = `${a}-${m}-${j}`;
  const lu = new Date(`${jour}T00:00:00Z`);
  if (Number.isNaN(lu.getTime()) || lu.toISOString().slice(0, 10) !== jour) return null;
  return Number(a) < SEUILS_GENERATION.premiereAnnee ? null : { jour, annee: Number(a) };
}

export type GenerationCalculee = {
  famille: FamilleRobot;
  /** Valeur équivalente du champ « Année / Génération » ; null quand la date ne permet pas de la choisir. */
  generation: Generation | null;
  /** Texte du badge : « V300 · 2021–2022 », « Classic · 2015 ». */
  libelle: string;
  aConfirmer: string | null;
};

/**
 * Génération indicative d'après la mise en route. Le modèle déjà renseigné l'emporte sur la date ;
 * date absente ou illisible : null (rien n'est inventé).
 */
export function generationDepuisDate(modele: Modele | null, date: string | null | undefined): GenerationCalculee | null {
  const lue = dateLisible(date);
  if (!lue) return null;
  const { jour, annee } = lue;
  const famille = modele ? familleDuModele(modele) : jour <= SEUILS_GENERATION.finClassic ? "Classic" : "V300";

  if (famille === "Classic") {
    // Classic mis en route après la transition (occasion, réinstallation, erreur de saisie) : on ne déduit aucune année.
    if (annee > SEUILS_GENERATION.anneeTransition) return { famille, generation: null, libelle: "Classic", aConfirmer: `À vérifier (mise en route en ${annee})` };
    const tranche = jour <= SEUILS_GENERATION.finClassic ? [...SEUILS_GENERATION.classic].reverse().find((t) => jour >= t.depuis) : undefined;
    return { famille, generation: tranche?.valeur ?? null, libelle: `Classic · ${annee}`, aConfirmer: null };
  }

  const tranche = [...SEUILS_GENERATION.v300].reverse().find((t) => jour >= t.depuis);
  if (!tranche) return { famille, generation: null, libelle: "V300", aConfirmer: `À vérifier (mise en route en ${annee})` };
  return { famille, generation: tranche.valeur, libelle: `V300 · ${tranche.tranche}`, aConfirmer: annee === SEUILS_GENERATION.anneeTransition ? "À confirmer (transition 2018)" : null };
}

/** Modèle proposé par la date seule, pour un robot dont personne n'a encore choisi le modèle ; null en 2018 ou sans date. */
export function modeleSelonDate(date: string | null | undefined): Modele | null {
  const lue = dateLisible(date);
  if (!lue) return null;
  if (lue.jour <= SEUILS_GENERATION.finClassic) return "VMS Classic";
  return lue.annee > SEUILS_GENERATION.anneeTransition ? "VMS V300" : null;
}

/** La tranche enregistrée sur une fiche, avec sa famille ; undefined pour une valeur inconnue. */
function trancheEnregistree(valeur: Generation): { famille: FamilleRobot; tranche: string } | undefined {
  const classic = SEUILS_GENERATION.classic.find((t) => t.valeur === valeur);
  if (classic) return { famille: "Classic", tranche: classic.tranche };
  const v300 = SEUILS_GENERATION.v300.find((t) => t.valeur === valeur);
  return v300 ? { famille: "V300", tranche: v300.tranche } : undefined;
}

export type RobotDate = { modele: Modele | null; generation: Generation | null; miseEnRoute?: string | null | undefined };

export type GenerationAffichee = {
  libelle: string;
  origine: "manuelle" | "mise-en-route" | "inconnue";
  aConfirmer: string | null;
  /** Ancienne valeur de la fiche qui ne correspond pas au modèle : montrée à côté, jamais perdue. */
  autreValeurFiche: Generation | null;
};

/** Badge d'un robot : la tranche choisie sur sa fiche, sinon celle de sa mise en route ; null si rien n'est connu. */
export function generationDuRobot({ modele, generation, miseEnRoute }: RobotDate): GenerationAffichee | null {
  const choisie = generation ? trancheEnregistree(generation) : undefined;
  if (choisie && (!modele || choisie.famille === familleDuModele(modele))) {
    return { libelle: `${choisie.famille} · ${choisie.tranche}`, origine: "manuelle", aConfirmer: null, autreValeurFiche: null };
  }
  const calculee = generationDepuisDate(modele, miseEnRoute);
  if (calculee) return { libelle: calculee.libelle, origine: "mise-en-route", aConfirmer: calculee.aConfirmer, autreValeurFiche: generation };
  return generation && modele ? { libelle: familleDuModele(modele), origine: "inconnue", aConfirmer: null, autreValeurFiche: generation } : null;
}
