// Préventifs, kits de visite, Optitraite, compresseurs et rappels « Tant que tu y es ».

import { KITS_V300 as REFERENTIEL_KITS_V300, estGammeV300 } from "../kits-v300";
import type { Equipement, Ferme, Intervention, Piece, SuiviPreventif, TypeIntervention } from "./commun";
import { LIBELLE_TYPE, ajouterAnnees, ajouterMois, formatDateCourte, robotsDe, sansAccents } from "./commun";
import type { OptionEquipement, Orientation } from "./equipements";
import { joursEntre } from "./interne";

// ---------------------------------------------------------------------------
// Rappels « À prévoir » et cycle des visites
// ---------------------------------------------------------------------------

/** Rappel "À prévoir à la prochaine visite", épinglé sur un équipement tant qu'il n'est pas fait. */
export type Rappel = { id: string; equipementId: string; description: string; auteur: string; /** AAAA-MM-JJ */ date: string };

export const VISITES_CYCLE = 12;

type Visite = Pick<Intervention, "type" | "date" | "numeroVisite">;

/** Le préventif le plus récent de la liste (interventions d'un même équipement), ou null. */
function dernierPreventif<T extends Visite>(interventions: T[]): T | null {
  let dernier: T | null = null;
  for (const i of interventions) if (i.type === "preventif" && (!dernier || i.date > dernier.date)) dernier = i;
  return dernier;
}

/** Visite proposée pour le prochain préventif : dernière + 1, retour à 1 après la 12, 1 sans préventif numéroté. */
export function prochaineVisite(interventions: Visite[]): number {
  const n = dernierPreventif(interventions)?.numeroVisite;
  if (!n || n < 1 || n >= VISITES_CYCLE) return 1;
  return n + 1;
}

/** Bandeau de suivi de la fiche équipement, ou null si aucun préventif n'a été enregistré. */
export function suiviPreventif(interventions: Visite[]): string | null {
  const dernier = dernierPreventif(interventions);
  if (!dernier) return null;
  const visite = dernier.numeroVisite ? `Visite ${dernier.numeroVisite} (${formatDateCourte(dernier.date)})` : formatDateCourte(dernier.date);
  return `Dernier préventif : ${visite} → Prochaine : Visite ${prochaineVisite(interventions)}`;
}

/** "Dépannage", "Maintenance préventive" ou "Maintenance préventive — Visite 5/12". */
export function libelleIntervention(i: Pick<Intervention, "type" | "numeroVisite">): string {
  if (i.type === "preventif" && i.numeroVisite) return `${LIBELLE_TYPE.preventif} — Visite ${i.numeroVisite}/${VISITES_CYCLE}`;
  return LIBELLE_TYPE[i.type];
}

// ---------------------------------------------------------------------------
// Échéancier des préventifs (une visite tous les 4 mois)
// ---------------------------------------------------------------------------

export const INTERVALLE_PREVENTIF_MOIS = 4;

export type StatutEcheance = "retard" | "ce-mois" | "mois-prochain" | "a-venir";

export const LIBELLE_STATUT: Record<StatutEcheance, string> = {
  retard: "En retard",
  "ce-mois": "Ce mois-ci",
  "mois-prochain": "Mois prochain",
  "a-venir": "À venir",
};

/** Date dépassée : en retard. Sinon selon le mois de l'échéance : ce mois-ci, le mois prochain, ou plus tard. */
export function statutEcheance(dateEstimee: string, jour: string): StatutEcheance {
  if (dateEstimee < jour) return "retard";
  const mois = jour.slice(0, 7);
  if (dateEstimee.slice(0, 7) === mois) return "ce-mois";
  if (dateEstimee.slice(0, 7) === ajouterMois(`${mois}-01`, 1).slice(0, 7)) return "mois-prochain";
  return "a-venir";
}

export type Echeance = {
  /** Numéro de la dernière visite ; null pour un ancien préventif sans numéro. */
  derniereVisite: number | null;
  derniereDate: string;
  prochaineVisite: number;
  dateEstimee: string;
  statut: StatutEcheance;
};

/** Prochaine échéance préventive d'un équipement (ses interventions uniquement), ou null sans aucun préventif. */
export function echeancePreventif(interventions: Visite[], jour: string): Echeance | null {
  const dernier = dernierPreventif(interventions);
  if (!dernier) return null;
  const dateEstimee = ajouterMois(dernier.date, INTERVALLE_PREVENTIF_MOIS);
  return {
    derniereVisite: dernier.numeroVisite,
    derniereDate: dernier.date,
    prochaineVisite: prochaineVisite(interventions),
    dateEstimee,
    statut: statutEcheance(dateEstimee, jour),
  };
}

/** Dates d'entretien portées par la fiche de l'équipement (tableau des entretiens). */
export type DatesEntretien = Partial<Pick<Equipement, "dernierEntretien" | "prochainEntretien" | "prochainKit">>;

export type EcheanceEntretien = {
  /** "intervention" : calculée sur le dernier préventif saisi ; "fiche" : dates de la fiche équipement. */
  source: "intervention" | "fiche";
  derniereVisite: number | null;
  /** null : aucun entretien connu, c'est le premier. */
  derniereDate: string | null;
  /** null : numéro de visite inconnu (donnée importée), le kit est à définir. */
  prochaineVisite: number | null;
  dateEstimee: string;
  statut: StatutEcheance;
};

/**
 * Prochain entretien d'un robot. Le dernier préventif saisi fait foi s'il est postérieur au dernier entretien de la fiche
 * (ou si la fiche n'en porte pas) : + 4 mois et visite suivante. Sinon la fiche fait foi : prochain entretien prévu,
 * à défaut dernier entretien + 4 mois, sans numéro de visite connu.
 */
export function echeanceEntretien(equipement: DatesEntretien, interventions: Visite[], jour: string): EcheanceEntretien | null {
  const dernier = equipement.dernierEntretien || null;
  const prochain = equipement.prochainEntretien || null;
  const saisie = echeancePreventif(interventions, jour);
  if (saisie && (!dernier || saisie.derniereDate > dernier)) return { source: "intervention", ...saisie };
  const dateEstimee = prochain ?? (dernier ? ajouterMois(dernier, INTERVALLE_PREVENTIF_MOIS) : null);
  if (!dateEstimee) return null;
  return { source: "fiche", derniereVisite: null, derniereDate: dernier, prochaineVisite: kitValide(equipement.prochainKit), dateEstimee, statut: statutEcheance(dateEstimee, jour) };
}

/** Libellé du kit quand le numéro de visite n'est pas connu. */
export const KIT_A_DEFINIR = "Kit à définir (voir dernier carnet)";

/** Stations de traite ayant un préventif saisi ou une date d'entretien sur leur fiche, de l'échéance la plus proche à la plus lointaine. */
export function echeancierPreventifs<E extends Pick<Equipement, "id" | "nom" | "categorie"> & DatesEntretien>(
  equipements: E[],
  interventions: (Visite & Pick<Intervention, "equipementId" | "equipementIds">)[],
  jour: string,
): { equipement: E; echeance: EcheanceEntretien }[] {
  const parEquipement = new Map<string, Visite[]>();
  for (const i of interventions) {
    // Les interventions hors robot ne comptent pour l'échéance d'aucune station.
    for (const id of robotsDe(i)) {
      const liste = parEquipement.get(id) ?? [];
      liste.push(i);
      parEquipement.set(id, liste);
    }
  }
  const lignes: { equipement: E; echeance: EcheanceEntretien }[] = [];
  for (const equipement of equipements) {
    if (equipement.categorie !== "Station de traite") continue;
    const echeance = echeanceEntretien(equipement, parEquipement.get(equipement.id) ?? [], jour);
    if (echeance) lignes.push({ equipement, echeance });
  }
  return lignes.sort((a, b) => a.echeance.dateEstimee.localeCompare(b.echeance.dateEstimee) || a.equipement.nom.localeCompare(b.equipement.nom, "fr", { numeric: true }));
}

// ---------------------------------------------------------------------------
// Kits de visite préventive VMS V300 : l'essentiel à changer, pas la liste complète des joints
// ---------------------------------------------------------------------------

export type KitVisite = {
  reference: string;
  elements: readonly string[];
  /** À prévoir en plus du kit, ou null. */
  horsKit: string | null;
  controle: string;
  /** Contrôle à ne pas oublier (compteurs annuels, test machine complet). */
  controleImportant: boolean;
};

const TEST_COURT = "Test VMS court";

const TEST_COMPLET = "TEST MACHINE COMPLET";

const CONTROLE_MM27 = "Contrôle annuel compteurs MM27 (sondes 94452701) + Test VMS court";

const KITS_COMPLEMENTS: Readonly<Record<number, KitVisite>> = {
  1: {
    reference: "2150025306",
    elements: [
      "Vidange centrale hydraulique + filtre à huile (91693002) & raccord tube plastique (2150020570) selon modèle",
      "Kits pulsateurs EP100 (99925380 x2)",
      "Filtre désinfection (86317230)",
      "Filtre air 40 µm (92675305)",
      "Tuyau péristaltique SSO (2150025327)",
    ],
    horsKit: "Huile bio hydraulique VMS 95662030 — 12 L centrale intégrée / ~20 L ancienne",
    controle: TEST_COURT,
    controleImportant: false,
  },
  2: {
    reference: "2150025307",
    elements: [
      "Révision pompe à lait FMP55 (joints, bague graphite, rondelles)",
      "Membranes valves coupure (x4), bas réception, vannes tank & séparation",
      "Tête & soufflet gobelet préparateur (88205601 / 87665401)",
      "Filtres vérins magasin (x5 86914501)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  3: {
    reference: "2150025308",
    elements: [
      "Tuyaux à lait triple silicone magasin (88471380)",
      "Coupelles laveuses/chandelles (x4 90609202) & bande protection magasin (88996901)",
      "Kits pulsateurs EP100 + rondelles/joints (87883730 x2)",
      "Membrane vanne détergent DDD (2150027736) + calibrage détergents",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  4: {
    reference: "2150025309",
    elements: [
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA souple (90809607)",
      "Révision électrovannes magasin & module traite (joints, rondelles, filtres)",
      "Joints compteurs MM27 (x4 91470502) & tuyaux compteurs (2150002409)",
      "Membranes valves coupure (x5)",
      "Filtres hydraulique (91693002), air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: null,
    controle: TEST_COURT,
    controleImportant: false,
  },
  5: {
    reference: "2150025310",
    elements: [
      "Révision pompe à lait FMP55 + RESSORT (selon l'orientation du robot)",
      "Grosse révision vannes de lavage (x9 membranes 85411403 + x16 joints Ø25 91346301)",
      "Révision réception complète (membranes + grand joint 87213101) & vannes tank/séparation",
      "Kits pulsateurs EP100 (x2)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  6: {
    reference: "2150025311",
    elements: [
      "Joints & garnitures chandelles (90609202, 91775101, 91775201)",
      "Tête & soufflet gobelet préparateur",
      "Membranes valves coupure (x4) & joints entrées d'air (x4)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Tuyau collecteur (90840105) + joints capteur T°/flotteur",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  7: {
    reference: "2150025312",
    elements: [
      "Révision piège sanitaire (bille 92724880, manchons/joints) & réservoir eaux usées/1ers jets",
      "Bagues bras robotisé (64122101 x2, 89127101 x2)",
      "Tuyaux d'air & pulsation silicone (86265380)",
      "Kits pulsateurs EP100 (x2)",
      "Joints clapets anti-retour & tuyau pré-coudé (87350201)",
      "Filtres hydraulique, air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: "Raccord à griffes hydraulique 2150020570 + 12 L huile bio 95662030 si centrale intégrée",
    controle: TEST_COURT,
    controleImportant: false,
  },
  8: {
    reference: "2150025313",
    elements: [
      "Kits amplificateur/soupapes couvercle vérins magasin (x5 89576601)",
      "Révision pompe à lait FMP55",
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA",
      "Membranes vannes vidange (86060501), valves coupure (x5), bas réception, vannes tank & séparation",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  9: {
    reference: "2150025314",
    elements: [
      "Tuyaux à lait triple silicone magasin (88471380)",
      "Coupelles laveuses/chandelles (x4 90609202) & bande protection magasin (88996901)",
      "Kits pulsateurs EP100 + rondelles/joints (87883730 x2)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
  10: {
    reference: "2150025315",
    elements: [
      "Boîtier E/S vide VRS (joint régulateur 96432101 + filtre bleu 90665501)",
      "Révision électrovannes magasin & module traite",
      "Joints compteurs MM27 (x4 91470502) & tuyaux compteurs (2150002409)",
      "Tête & soufflet gobelet préparateur",
      "Membranes valves coupure (x4)",
      "Filtres hydraulique, air 40 µm, désinfection & tuyau SSO",
    ],
    horsKit: null,
    controle: TEST_COURT,
    controleImportant: false,
  },
  11: {
    reference: "2150025316",
    elements: [
      "Remplacement tuyaux eau/lavage & nettoyage trayons Ø22 (2150002410) et Ø16 (90842318)",
      "Révision pompe à lait FMP55 complète + RESSORT + bille clapet anti-retour (89895101)",
      "Révision réception complète & vannes tank/séparation",
      "Kits pulsateurs EP100 (x2)",
    ],
    horsKit: null,
    controle: CONTROLE_MM27,
    controleImportant: true,
  },
  12: {
    reference: "2150025317",
    elements: [
      "Tuyau gobelet préparateur (88110402) + tête/joint/soufflet + tuyau PA souple (90809607)",
      "Coupelles laveuses/chandelles (x4)",
      "Membrane vanne détergent DDD + calibrage détergents",
      "Tuyau collecteur (90840105)",
      "Membranes valves coupure (x5) & joints entrées d'air (x4)",
      "Piston purge d'air & joints filtre à lait",
    ],
    horsKit: null,
    controle: TEST_COMPLET,
    controleImportant: true,
  },
};

/** Adaptateur conservant les anciennes API et les compléments hors-kit existants. */
export const KITS_V300: Readonly<Record<number, KitVisite>> = Object.fromEntries(REFERENTIEL_KITS_V300.map((kit) => [kit.numero, {
  reference: kit.refKit,
  elements: kit.pointsCles,
  horsKit: KITS_COMPLEMENTS[kit.numero]?.horsKit ?? null,
  controle: kit.testVms.type === "complet" ? "Test VMS complet + calibration compteurs à lait" : "Test VMS court",
  controleImportant: kit.testVms.type === "complet",
}]));

/** Kit de la visite pour ce modèle : seuls les VMS V300 ont un kit détaillé. */
export function kitDeVisite(modele: string | null, visite: number): KitVisite | null {
  return estGammeV300(modele) ? (KITS_V300[visite] ?? null) : null;
}

/** Texte du badge : "Kit 4 — 2150025309" pour un V300, "Visite 4" sinon. */
export function libelleKit(modele: string | null, visite: number): string {
  const kit = kitDeVisite(modele, visite);
  return kit ? `Kit ${visite} — ${kit.reference}` : `Visite ${visite}`;
}

const RESSORT_FMP55: Record<Orientation, string> = { "Gauche (L)": "99543701", "Droite (R)": "99543702" };

/**
 * Rappels propres à ce robot pour une visite V300 : ressort de pompe selon l'orientation (visites 5 et 11),
 * et pièces liées aux options cochées sur le robot ou sur la ferme.
 */
export function pointsSpecifiques(visite: number, eq: Pick<Equipement, "orientation" | "options">, ferme?: Pick<Ferme, "options">): string[] {
  const a = (option: OptionEquipement) => eq.options.includes(option) || (ferme?.options.includes(option) ?? false);
  const points: string[] = [];
  if (visite === 5 || visite === 11) {
    points.push(
      eq.orientation
        ? `Ressort pompe à lait FMP55 — ${eq.orientation} : ${RESSORT_FMP55[eq.orientation]}`
        : `Ressort pompe à lait FMP55 — Gauche (L) : ${RESSORT_FMP55["Gauche (L)"]} ou Droite (R) : ${RESSORT_FMP55["Droite (R)"]} (orientation du robot non renseignée)`,
    );
  }
  if (a("OCC")) points.push(`OCC : kit tuyaux (2150030426) + tuyau SSO (2150018856)${[2, 5, 8, 11].includes(visite) ? " + seringue (2150030427)" : ""}`);
  if (a("HN")) points.push("HN : flow module HN100 (2150021481), diluant (2150010268) et tuyau SSO (2150018856)");
  if (a("MCA")) points.push("MCA : kit joints pompe (64300901)");
  return points;
}

// ---------------------------------------------------------------------------
// Optitraite : contrôle annuel des stations de traite (tous les 12 mois)
// ---------------------------------------------------------------------------

export const INTERVALLE_OPTITRAITE_MOIS = 12;

export type StatutOptitraite = "retard" | "ce-mois" | "mois-prochain" | "a-planifier" | "a-venir";

/** Du plus urgent au moins urgent : c'est aussi l'ordre de tri de la liste. */
export const STATUTS_OPTITRAITE = ["retard", "ce-mois", "mois-prochain", "a-planifier", "a-venir"] as const satisfies readonly StatutOptitraite[];

export const LIBELLE_OPTITRAITE: Record<StatutOptitraite, string> = {
  retard: "En retard",
  "ce-mois": "Ce mois-ci",
  "mois-prochain": "Mois prochain",
  "a-planifier": "À planifier",
  "a-venir": "OK / À venir",
};

export type EcheanceOptitraite = {
  dernier: string | null;
  /** Dernier contrôle + 1 an ; null tant qu'aucun contrôle n'est connu. */
  prochain: string | null;
  statut: StatutOptitraite;
};

/** Prochain Optitraite = dernier + 1 an. Sans date connue : à planifier. Échéance dépassée : en retard. */
export function echeanceOptitraite(dernier: string | null | undefined, jour: string): EcheanceOptitraite {
  if (!dernier) return { dernier: null, prochain: null, statut: "a-planifier" };
  const prochain = ajouterMois(dernier, INTERVALLE_OPTITRAITE_MOIS);
  return { dernier, prochain, statut: statutEcheance(prochain, jour) };
}

/** Un contrôle Optitraite enregistré dans l'historique d'un robot. */
export type ControleOptitraite = { id: string; equipementId: string; date: string; technicien: string; notes: string };

export type LigneOptitraite<E, F> = { equipement: E; ferme: F | undefined; echeance: EcheanceOptitraite };

/** Toutes les stations de traite, par priorité (en retard, ce mois-ci, mois prochain, à planifier, à venir), puis par échéance. */
export function echeancierOptitraite<E extends Pick<Equipement, "id" | "nom" | "categorie" | "fermeId" | "dernierOptitraite">, F extends Pick<Ferme, "id" | "nom">>(
  equipements: E[],
  fermes: F[],
  jour: string,
): LigneOptitraite<E, F>[] {
  const parId = new Map(fermes.map((f) => [f.id, f]));
  const rang = (s: StatutOptitraite) => STATUTS_OPTITRAITE.indexOf(s);
  return equipements
    .filter((e) => e.categorie === "Station de traite")
    .map((equipement) => ({ equipement, ferme: parId.get(equipement.fermeId), echeance: echeanceOptitraite(equipement.dernierOptitraite, jour) }))
    .sort(
      (a, b) =>
        rang(a.echeance.statut) - rang(b.echeance.statut) ||
        (a.echeance.prochain ?? "").localeCompare(b.echeance.prochain ?? "") ||
        (a.ferme?.nom ?? "").localeCompare(b.ferme?.nom ?? "", "fr") ||
        a.equipement.nom.localeCompare(b.equipement.nom, "fr", { numeric: true }),
    );
}

/** Les 3 compteurs du haut de page. "À jour" : contrôle fait et échéance au-delà de ce mois-ci. */
export function compteursOptitraite(lignes: { echeance: Pick<EcheanceOptitraite, "statut"> }[]): { retard: number; ceMois: number; aJour: number } {
  const n = (...statuts: StatutOptitraite[]) => lignes.filter((l) => statuts.includes(l.echeance.statut)).length;
  return { retard: n("retard"), ceMois: n("ce-mois"), aJour: n("mois-prochain", "a-venir") };
}

/** Filtre par statut ("tous" = aucun) et par recherche sur la ferme (nom, commune) ou le numéro de série. */
export function filtrerOptitraite<L extends { equipement: Pick<Equipement, "numeroSerie">; ferme: Pick<Ferme, "nom" | "commune"> | undefined; echeance: Pick<EcheanceOptitraite, "statut"> }>(
  lignes: L[],
  filtre: StatutOptitraite | "tous",
  recherche: string,
): L[] {
  const q = sansAccents(recherche.trim());
  return lignes.filter(
    (l) =>
      (filtre === "tous" || l.echeance.statut === filtre) &&
      (!q || sansAccents(`${l.ferme?.nom ?? ""} ${l.ferme?.commune ?? ""} ${l.equipement.numeroSerie}`).includes(q)),
  );
}

/** Un contrôle validé ne remplace la date de la fiche que s'il est plus récent, ou si la fiche n'en a pas. */
export function remplaceDernierOptitraite(actuel: string | null | undefined, nouveau: string): boolean {
  return !actuel || nouveau >= actuel;
}

/** Après suppression d'un contrôle : la date la plus récente parmi ceux qui restent, null s'il n'en reste aucun. */
export function dernierControleRestant(dates: readonly string[]): string | null {
  return dates.reduce<string | null>((max, d) => (!max || d > max ? d : max), null);
}

/** Note à reprendre sur la fiche : celle du contrôle restant à cette date ; s'il y en a plusieurs le même jour, le dernier saisi. */
export function noteDuControle(controles: readonly { check_date: string; created_at: string; notes: string | null }[], date: string | null): string | null {
  const duJour = controles.filter((c) => c.check_date === date);
  return duJour.reduce<(typeof duJour)[number] | null>((garde, c) => (!garde || c.created_at > garde.created_at ? c : garde), null)?.notes ?? null;
}

// ---------------------------------------------------------------------------
// Préventifs par ferme : une échéance et un numéro de kit (1 à 12) pour toute la ferme
// ---------------------------------------------------------------------------

/** Un numéro de kit entre 1 et 12, sinon null. */
export function kitValide(valeur: unknown): number | null {
  return typeof valeur === "number" && Number.isInteger(valeur) && valeur >= 1 && valeur <= VISITES_CYCLE ? valeur : null;
}

/** Kit qui suit : + 1, et le 12 revient à 1. */
export const kitSuivant = (kit: number): number => (kit % VISITES_CYCLE) + 1;

/** Kit qui précède : - 1, et le 1 revient à 12. */
export const kitPrecedent = (kit: number): number => (kit <= 1 ? VISITES_CYCLE : kit - 1);

/** Champs du suivi à enregistrer ; une clé absente n'est pas touchée. */
export type SaisieSuivi = Partial<SuiviPreventif>;

/** Entretien fait à `date` : prochain à + 4 mois ; les kits ne changent que si le kit fait est précisé. */
export function suiviApresEntretien(date: string, kit: number | null): SaisieSuivi {
  const fait = kitValide(kit);
  return {
    dernierEntretien: date,
    prochainEntretien: ajouterMois(date, INTERVALLE_PREVENTIF_MOIS),
    ...(fait ? { dernierKit: fait, prochainKit: kitSuivant(fait) } : {}),
  };
}

/** Détails saisis dans « Marquer fait » pour le rapport du robot choisi : travaux en plus du kit, pièces hors kit, durée. */
export type DetailsRapportPreventif = { equipementId: string; travaux: string; pieces: Piece[]; dureeMinutes: number | null };

/** Travaux d'un rapport préventif créé depuis l'échéancier : la mention du kit réalisé, puis les travaux saisis en plus. */
export function travauxPreventif(kit: number | null, travaux: string): string {
  const fait = kitValide(kit);
  const mention = fait ? `Entretien préventif Kit ${fait}` : "Entretien préventif";
  const plus = travaux.trim();
  return plus ? `${mention}\n${plus}` : mention;
}

/** Robots concernés par le rapport préventif : ceux cochés dans « Marquer fait », dans l'ordre des robots de la ferme. */
export function robotsDuRapportPreventif<T extends Pick<Equipement, "id">>(stations: T[], coches: string[]): T[] {
  const choisis = new Set(coches);
  return stations.filter((e) => choisis.has(e.id));
}

/** Une intervention préventive ne déplace l'échéance de la ferme que si elle n'est pas plus ancienne que son dernier entretien. */
export function entretienPlusRecent(dernier: string | null | undefined, date: string): boolean {
  return !dernier || date >= dernier;
}

const MOIS_LONGS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

const MOIS_COURTS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];

/** "2026-12" ou "2026-12-18" -> "Décembre 2026" ("Déc. 2026" en version courte). */
export function libelleMois(mois: string, court = false): string {
  const [a, m] = mois.split("-");
  const nom = (court ? MOIS_COURTS : MOIS_LONGS)[Number(m) - 1];
  return a && nom ? `${nom} ${a}` : mois;
}

const moisDe = (iso: string) => iso.slice(0, 7);

/** "2026-12" + 2 -> "2027-02". */
export const decalerMois = (mois: string, n: number): string => moisDe(ajouterMois(`${mois}-01`, n));

/** En retard : prochain entretien strictement avant le 1er jour du mois en cours. */
export function preventifEnRetard(prochain: string | null, jour: string): boolean {
  return prochain !== null && prochain < `${moisDe(jour)}-01`;
}

export type FermeSuivie = Pick<Ferme, "id" | "nom"> & Pick<SuiviPreventif, "dernierEntretien" | "prochainEntretien">;

/** Vues de la page Préventifs : "retard", "toutes", "sans" (sans échéance) ou un mois "AAAA-MM". */
export function vuePreventifs<F extends FermeSuivie>(fermes: F[], vue: string, jour: string): { aFaire: F[]; validees: F[] } {
  const parDate = (a: F, b: F) => (a.prochainEntretien ?? "").localeCompare(b.prochainEntretien ?? "") || a.nom.localeCompare(b.nom, "fr");
  if (vue === "sans") return { aFaire: fermes.filter((f) => !f.prochainEntretien).sort((a, b) => a.nom.localeCompare(b.nom, "fr")), validees: [] };
  if (vue === "retard") return { aFaire: fermes.filter((f) => preventifEnRetard(f.prochainEntretien, jour)).sort(parDate), validees: [] };
  if (vue === "toutes") return { aFaire: fermes.filter((f) => f.prochainEntretien).sort(parDate), validees: [] };
  // Un mois : strictement les fermes dues ce mois-là, puis celles dont le dernier entretien a été fait ce mois-là.
  const aFaire = fermes.filter((f) => f.prochainEntretien && moisDe(f.prochainEntretien) === vue).sort(parDate);
  const validees = fermes
    .filter((f) => f.dernierEntretien && moisDe(f.dernierEntretien) === vue && !aFaire.includes(f))
    .sort((a, b) => (b.dernierEntretien ?? "").localeCompare(a.dernierEntretien ?? "") || a.nom.localeCompare(b.nom, "fr"));
  return { aFaire, validees };
}

/** À l'ouverture : les retards s'il y en a, sinon le mois en cours. */
export function vuePreventifsParDefaut(fermes: FermeSuivie[], jour: string): string {
  return fermes.some((f) => preventifEnRetard(f.prochainEntretien, jour)) ? "retard" : moisDe(jour);
}

/** Vue demandée par l'adresse si elle est reconnue, sinon la vue par défaut. */
export function vuePreventifsDepuisUrl(valeur: string | undefined, fermes: FermeSuivie[], jour: string): string {
  return valeur && (["retard", "toutes", "sans"].includes(valeur) || /^\d{4}-(0[1-9]|1[0-2])$/.test(valeur)) ? valeur : vuePreventifsParDefaut(fermes, jour);
}

/** Robot représentatif de la ferme pour l'aperçu du kit : V300 s'il y en a un, orientation commune, options de tous les robots. */
export function robotTypeDeFerme(nom: string, stations: readonly Pick<Equipement, "modele" | "generation" | "orientation" | "options">[]): Pick<Equipement, "nom" | "modele" | "generation" | "orientation" | "options"> {
  const v300 = stations.filter((s) => estGammeV300(s.modele));
  const retenus = v300.length > 0 ? v300 : stations;
  const premier = retenus[0];
  const commun = <T,>(valeurs: T[]): T | null => (valeurs.length > 0 && valeurs.every((v) => v === valeurs[0]) ? (valeurs[0] ?? null) : null);
  return {
    nom,
    modele: premier?.modele ?? null,
    generation: commun(retenus.map((s) => s.generation)),
    orientation: commun(retenus.map((s) => s.orientation)),
    options: [...new Set(stations.flatMap((s) => s.options))],
  };
}

// ---------------------------------------------------------------------------------------------
// Secteurs géographiques et entretien des compresseurs (par ferme).
// ---------------------------------------------------------------------------------------------

export const INTERVALLE_COMPRESSEUR_DEFAUT = 1;

export const INTERVALLE_COMPRESSEUR_MAX = 20;

export type StatutCompresseur = "retard" | "a-faire" | "a-jour";

export const LIBELLE_COMPRESSEUR: Record<StatutCompresseur, string> = { retard: "En retard", "a-faire": "À faire", "a-jour": "À jour" };

export type EcheanceCompresseur = { dernier: string | null; /** Dernier entretien + périodicité ; null sans date connue. */ echeance: string | null; statut: StatutCompresseur };

/** Échéance = dernier entretien + périodicité (1 an par défaut). Sans date : à faire. Échéance dépassée : en retard. */
export function echeanceCompresseur(dernier: string | null | undefined, intervalleAns: number | null | undefined, jour: string): EcheanceCompresseur {
  if (!dernier) return { dernier: null, echeance: null, statut: "a-faire" };
  const ans = intervalleAns && intervalleAns >= 1 ? Math.round(intervalleAns) : INTERVALLE_COMPRESSEUR_DEFAUT;
  const echeance = ajouterAnnees(dernier, ans);
  return { dernier, echeance, statut: echeance < jour ? "retard" : "a-jour" };
}

type FermeCompresseur = Pick<Ferme, "id" | "nom" | "secteur" | "intervalleCompresseur" | "dernierCompresseur">;

/** Toutes les fermes, même sans date : en retard, puis à faire, puis à jour (échéance la plus proche d'abord). */
export function listeCompresseurs<F extends FermeCompresseur>(fermes: readonly F[], jour: string): { ferme: F; echeance: EcheanceCompresseur }[] {
  const rang: Record<StatutCompresseur, number> = { retard: 0, "a-faire": 1, "a-jour": 2 };
  return fermes
    .map((ferme) => ({ ferme, echeance: echeanceCompresseur(ferme.dernierCompresseur, ferme.intervalleCompresseur, jour) }))
    .sort((a, b) => rang[a.echeance.statut] - rang[b.echeance.statut] || (a.echeance.echeance ?? "").localeCompare(b.echeance.echeance ?? "") || a.ferme.nom.localeCompare(b.ferme.nom, "fr"));
}

export function compteursCompresseurs(lignes: readonly { echeance: EcheanceCompresseur }[]): Record<StatutCompresseur, number> {
  const total: Record<StatutCompresseur, number> = { retard: 0, "a-faire": 0, "a-jour": 0 };
  for (const l of lignes) total[l.echeance.statut]++;
  return total;
}

/** Un entretien validé ne remplace la date de la fiche que s'il est plus récent (ou si la fiche est vide). */
export function remplaceDernierCompresseur(actuel: string | null | undefined, nouveau: string): boolean {
  return !actuel || nouveau > actuel;
}

// ---------------------------------------------------------------------------
// Périodicité des compresseurs
// ---------------------------------------------------------------------------

/** « tous les ans », « tous les 2 ans » : périodicité de l'entretien compresseur (1 an par défaut). */
export function libellePeriodicite(ans: number | null | undefined): string {
  const n = ans && ans >= 1 ? Math.round(ans) : INTERVALLE_COMPRESSEUR_DEFAUT;
  return n === 1 ? "tous les ans" : `tous les ${n} ans`;
}

// ---------------------------------------------------------------------------
// « Tant que tu y es » : rappels « À prévoir à la prochaine visite » des robots d'une ferme, et échéances en retard
// ---------------------------------------------------------------------------

/** Un préventif dû dans moins de 15 jours est signalé avec ceux en retard. */
export const JOURS_ALERTE_PREVENTIF = 15;

export type RappelRobot = { id: string; equipementId: string; robot: string; description: string };

export type EcheanceFerme = { type: "preventif" | "compresseur" | "optitraite"; libelle: string };

export type TantQueTuYEs = { rappels: RappelRobot[]; echeances: EcheanceFerme[] };

/**
 * Ce qu'il y a à faire en passant sur une ferme : les rappels ouverts de ses robots (dans l'ordre des robots),
 * uniquement. Préventif, compresseur et Optitraite se planifient séparément.
 * Rien n'est recopié : la lecture se fait toujours sur les rappels en cours.
 */
export function tantQueTuYEs(
  ferme: Pick<Ferme, "id"> & Partial<Pick<Ferme, "prochainEntretien" | "dernierCompresseur" | "intervalleCompresseur">>,
  equipements: readonly (Pick<Equipement, "id" | "fermeId" | "nom"> & Partial<Pick<Equipement, "categorie" | "dernierOptitraite">>)[],
  rappels: readonly Rappel[],
  _jour: string,
): TantQueTuYEs {
  const robots = equipements.filter((e) => e.fermeId === ferme.id);
  const ouverts: RappelRobot[] = robots.flatMap((e) =>
    rappels.filter((r) => r.equipementId === e.id && r.description.trim()).map((r) => ({ id: r.id, equipementId: e.id, robot: e.nom, description: r.description.trim() })),
  );
  return { rappels: ouverts, echeances: [] };
}

/** Aperçu pendant la frappe : « 1 rappel prochaine visite sur VMS 1 » ; vide sans rappel. */
export function resumeRappels(rappels: readonly RappelRobot[]): string {
  if (rappels.length === 0) return "";
  const robots = [...new Set(rappels.map((r) => r.robot))];
  return `${rappels.length} rappel${rappels.length > 1 ? "s" : ""} prochaine visite sur ${robots.join(", ")}`;
}

/** Ligne ajoutée au compte-rendu quand un rappel est coché « Fait lors de cette visite ». */
export function ligneRappelFait(r: Pick<RappelRobot, "robot" | "description">): string {
  return `${r.robot} : ${r.description.replace(/\s+/g, " ").trim()} — fait.`;
}

const lignesDe = (texte: string) => texte.split("\n").map((l) => l.trim());

/** Ajoute la ligne à la fin du compte-rendu, sauf si elle y est déjà. */
export function avecLigne(texte: string, ligne: string): string {
  if (lignesDe(texte).includes(ligne.trim())) return texte;
  const avant = texte.trimEnd();
  return avant ? `${avant}\n${ligne.trim()}` : ligne.trim();
}

/** Retire la ligne du compte-rendu (case décochée) ; le reste du texte n'est pas touché. */
export function sansLigne(texte: string, ligne: string): string {
  if (!lignesDe(texte).includes(ligne.trim())) return texte;
  return texte
    .split("\n")
    .filter((l) => l.trim() !== ligne.trim())
    .join("\n")
    .trimEnd();
}

/** Rappels à clôturer une fois l'intervention enregistrée : ceux cochés qui sont encore ouverts sur la ferme. */
export function rappelsAClore(coches: readonly string[], ouverts: readonly Pick<RappelRobot, "id">[]): string[] {
  const encore = new Set(ouverts.map((r) => r.id));
  return [...new Set(coches)].filter((id) => encore.has(id));
}

// ---------------------------------------------------------------------------
// Préventifs : une campagne par ferme, et échéance recalculée après correction ou suppression
// ---------------------------------------------------------------------------

/** Deux préventifs d'une même ferme à moins de 30 jours appartiennent à la même campagne (robots faits à des jours différents). */
export const JOURS_CAMPAGNE_PREVENTIVE = 30;

export function memeCampagnePreventive(dernier: string | null | undefined, date: string): boolean {
  return Boolean(dernier) && Math.abs(joursEntre(dernier as string, date)) <= JOURS_CAMPAGNE_PREVENTIVE;
}

/** Kit déjà enregistré pour la campagne en cours à cette date : les autres robots de la ferme reprennent le même. */
export function kitDeCampagne(ferme: { dernierEntretien: string | null; dernierKit: number | null }, date: string): number | null {
  return memeCampagnePreventive(ferme.dernierEntretien, date) ? kitValide(ferme.dernierKit) : null;
}

/** Ce qu'un nouveau rapport préventif écrit sur la ferme ; null : rien. Dans la même campagne, seules les dates avancent. */
export function suiviNouveauPreventif(ferme: { dernierEntretien: string | null; dernierKit: number | null }, date: string, kit: number | null): SaisieSuivi | null {
  if (!entretienPlusRecent(ferme.dernierEntretien, date)) return null;
  if (kitDeCampagne(ferme, date) === null) return suiviApresEntretien(date, kit);
  return date === ferme.dernierEntretien ? null : { dernierEntretien: date, prochainEntretien: ajouterMois(date, INTERVALLE_PREVENTIF_MOIS) };
}

export type EtatRapportPreventif = { type: TypeIntervention; date: string; kit: number | null };

/**
 * Suivi de la ferme après la correction (`apres`) ou la suppression (`apres` null) d'un rapport ; null : rien à changer.
 * `restants` : les rapports préventifs encore en base pour cette ferme (le rapport corrigé compris). Une échéance qui ne
 * venait pas de ce rapport (saisie à la main, plus récente) n'est pas touchée.
 */
export function recalculPreventif(
  ferme: { dernierEntretien: string | null; dernierKit: number | null },
  avant: EtatRapportPreventif,
  apres: EtatRapportPreventif | null,
  restants: readonly { date: string; kit: number | null }[],
): SaisieSuivi | null {
  const etait = avant.type === "preventif";
  const est = apres?.type === "preventif";
  if (!etait && !est) return null;
  if (etait && est && apres.date === avant.date && apres.kit === avant.kit) return null;
  if (!etait || ferme.dernierEntretien !== avant.date) return est ? suiviNouveauPreventif(ferme, apres.date, apres.kit) : null;
  // Un autre robot a été fait le même jour avec le même kit : supprimer l'un des deux rapports ne change rien.
  if (!apres && restants.some((r) => r.date === avant.date && (r.kit === null || r.kit === avant.kit))) return null;
  const tries = [...restants].sort((a, b) => b.date.localeCompare(a.date));
  const dernier = tries[0];
  const aRefaire = kitValide(avant.kit);
  // Plus aucun préventif : la visite retirée reste à faire, à sa date et avec son kit.
  if (!dernier) return { dernierEntretien: null, prochainEntretien: avant.date, dernierKit: null, ...(aRefaire ? { prochainKit: aRefaire } : {}) };
  const kit = kitValide(tries.find((r) => memeCampagnePreventive(dernier.date, r.date) && kitValide(r.kit) !== null)?.kit);
  if (kit) return suiviApresEntretien(dernier.date, kit);
  return { ...suiviApresEntretien(dernier.date, null), ...(aRefaire ? { dernierKit: kitPrecedent(aRefaire), prochainKit: aRefaire } : {}) };
}
