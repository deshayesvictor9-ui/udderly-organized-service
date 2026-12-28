// « Tant que tu y es » dans les rendez-vous préventifs d'un agenda : règles pures, sans réseau.
// Chaîne : lecture des événements → reconnaissance de la ferme → nouvelle description → écriture.
// Les points viennent toujours des rappels encore ouverts (`equipment_followups`) : rien n'est recopié ailleurs.

import { ajouterJours, clesFermes, sansAccents, tantQueTuYEs, type Equipement, type Ferme, type Rappel } from "./traite";

/**
 * Passe à `true` le jour où un agenda externe (Google, Outlook, Alobees…) est branché dans `agendaExterne()`
 * (`agenda-tant-quon-y-est.server.ts`) : la synchro se lance alors à l'ouverture de l'Agenda et à chaque rappel
 * ajouté ou terminé.
 */
export const AGENDA_EXTERNE_BRANCHE: boolean = false;

export const DEBUT_BLOC = "--- TANT QU'ON Y EST ---";
export const FIN_BLOC = "-------------------------";

export type EvenementAgenda = { id: string; titre: string; description: string; lieu?: string };
export type PeriodeAgenda = { debut: string; fin: string };
/** Ce qu'un agenda doit savoir faire pour être branché ; il est toujours ouvert pour une seule concession. */
export type AgendaExterne = {
  lire: (periode: PeriodeAgenda) => Promise<EvenementAgenda[]>;
  ecrireDescription: (id: string, description: string) => Promise<void>;
};

type DeConcession = { concessionId: string };
export type DonneesConcession = {
  concessionId: string;
  fermes: readonly (Pick<Ferme, "id" | "nom"> & DeConcession)[];
  equipements: readonly (Pick<Equipement, "id" | "fermeId" | "nom"> & DeConcession)[];
  /** Rappels encore ouverts seulement. */
  rappels: readonly (Rappel & DeConcession)[];
};

export type FermeCandidate = { id: string; nom: string };
export type PlanEvenement =
  /** Pas un rendez-vous préventif : rien à faire. */
  | { statut: "ignore" }
  | { statut: "sans-ferme" }
  /** Plusieurs fermes possibles : l'événement n'est pas touché, une alerte est affichée. */
  | { statut: "ambigu"; candidates: FermeCandidate[] }
  | { statut: "ferme"; ferme: FermeCandidate; points: string[]; description: string; change: boolean };

// ---------------------------------------------------------------------------
// Reconnaissance
// ---------------------------------------------------------------------------

const MOTS_PREVENTIF = new Set(["preventif", "preventifs", "preventive", "preventives", "prev", "entretien", "entretiens"]);
const FORMES = new Set(["gaec", "earl", "scea", "sas", "sarl", "sasu", "eurl", "scl", "sci"]);

/** Sans casse ni accents ; « G.A.E.C. » devient « gaec ». */
const motsDe = (texte: string): string[] =>
  sansAccents(texte)
    .replace(/(?<=\b[a-z])\.(?=[a-z]\b)/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export function estEvenementPreventif(titre: string, description = ""): boolean {
  return [titre, sansBloc(description)].some((texte) => motsDe(texte).some((m) => MOTS_PREVENTIF.has(m)));
}

/** Les fermes qu'un texte peut désigner : une seule = certaine, plusieurs = à confirmer. */
export function fermesDesignees(texte: string, fermes: readonly Pick<Ferme, "id" | "nom">[]): FermeCandidate[] {
  const mots = motsDe(texte);
  const cles = clesFermes(fermes).map((c) => {
    const nom = motsDe(c.nom);
    // Le nom écrit en entier compte même s'il n'est fait que de mots courants (« GAEC du Manoir »).
    const entier = [nom.join(""), nom.filter((m) => !FORMES.has(m)).join("")].filter((k) => k.length >= 6);
    return { ...c, cles: [...new Set([...c.cles, ...entier])], formes: nom.filter((m) => FORMES.has(m)) };
  });

  const trouves: { id: string; de: number; a: number }[] = [];
  for (let de = 0; de < mots.length; de++)
    for (let a = de; a < Math.min(mots.length, de + 8); a++) {
      const suite = mots.slice(de, a + 1).join("");
      for (const c of cles) if (c.cles.includes(suite)) trouves.push({ id: c.id, de, a });
    }
  // « Haut Manoir » l'emporte sur une ferme « Manoir » reconnue à l'intérieur des mêmes mots.
  const retenus = trouves.filter((t) => !trouves.some((u) => u.id !== t.id && u.de <= t.de && u.a >= t.a && u.a - u.de > t.a - t.de));
  let ids = new Set(retenus.map((t) => t.id));

  if (ids.size === 0) {
    // Un seul mot d'un nom composé (« Morel » pour « MOREL SIMON »).
    const presents = new Set(mots);
    const notes = cles.map((c) => ({ id: c.id, note: c.mots.filter((m) => presents.has(m)).length }));
    const meilleure = Math.max(0, ...notes.map((n) => n.note));
    if (meilleure > 0) ids = new Set(notes.filter((n) => n.note === meilleure).map((n) => n.id));
  }

  let candidates = cles.filter((c) => ids.has(c.id));
  if (candidates.length > 1) {
    // « EARL Dupont » départage « EARL DUPONT » et « GAEC DUPONT ».
    const parForme = candidates.filter((c) => c.formes.some((f) => mots.includes(f)));
    if (parForme.length === 1) candidates = parForme;
  }
  return candidates.map((c) => ({ id: c.id, nom: c.nom }));
}

// ---------------------------------------------------------------------------
// Bloc dans la description
// ---------------------------------------------------------------------------

/** Accepte l'apostrophe typographique et les espaces ajoutés par certains agendas. */
const normal = (ligne: string) => ligne.trim().replace(/’/g, "'");
const estPoint = (ligne: string) => normal(ligne).startsWith("•");

export const blocTantQuOnYEst = (points: readonly string[]): string => [DEBUT_BLOC, ...points.map((p) => `• ${p.replace(/\s+/g, " ").trim()}`), FIN_BLOC].join("\n");

/**
 * Retire tous les blocs en place. `place` : rang de la ligne où se trouvait le premier. Une ligne écrite à la main
 * à l'intérieur d'un bloc est gardée, juste après lui.
 */
function decouper(description: string): { lignes: string[]; place: number | null } {
  const source = description.split(/\r?\n/);
  const lignes: string[] = [];
  let place: number | null = null;
  for (let i = 0; i < source.length; i++) {
    if (normal(source[i]!) !== DEBUT_BLOC) {
      lignes.push(source[i]!);
      continue;
    }
    place ??= lignes.length;
    let fin = i + 1;
    while (fin < source.length && normal(source[fin]!) !== FIN_BLOC && normal(source[fin]!) !== DEBUT_BLOC) fin++;
    if (fin < source.length && normal(source[fin]!) === FIN_BLOC) {
      lignes.push(...source.slice(i + 1, fin).filter((l) => l.trim() && !estPoint(l)));
      i = fin;
    } else {
      // Ligne de fin effacée : seuls les points qui suivent font partie du bloc.
      while (i + 1 < source.length && estPoint(source[i + 1]!)) i++;
    }
  }
  return { lignes, place };
}

export function sansBloc(description: string): string {
  const { lignes, place } = decouper(description);
  if (place === null) return description;
  // La ligne vide qui séparait le bloc du texte part avec lui.
  if (place > 0 && lignes[place - 1]?.trim() === "" && (lignes[place] ?? "").trim() === "") lignes.splice(place - 1, 1);
  return lignes.join(description.includes("\r\n") ? "\r\n" : "\n");
}

/** Insère, remplace ou retire (liste vide) le bloc, sans toucher au texte écrit autour. */
export function avecBlocTantQuOnYEst(description: string, points: readonly string[]): string {
  if (points.length === 0) return sansBloc(description);
  const saut = description.includes("\r\n") ? "\r\n" : "\n";
  const bloc = blocTantQuOnYEst(points).split("\n");
  const { lignes, place } = decouper(description);
  if (place !== null) return [...lignes.slice(0, place), ...bloc, ...lignes.slice(place)].join(saut);
  if (!description.trim()) return bloc.join(saut);
  return description + (description.endsWith("\n") ? saut : saut + saut) + bloc.join(saut);
}

// ---------------------------------------------------------------------------
// Un événement, puis tout l'agenda
// ---------------------------------------------------------------------------

export function planifierEvenement(evenement: EvenementAgenda, donnees: DonneesConcession): PlanEvenement {
  if (!estEvenementPreventif(evenement.titre, evenement.description)) return { statut: "ignore" };
  // Rien d'une autre concession n'entre dans la reconnaissance ni dans le texte écrit.
  const mien = (x: DeConcession) => x.concessionId === donnees.concessionId;
  const fermes = donnees.fermes.filter(mien);

  let candidates = fermesDesignees(evenement.titre, fermes);
  if (candidates.length === 0) candidates = fermesDesignees(`${evenement.lieu ?? ""}\n${sansBloc(evenement.description)}`, fermes);
  const [ferme] = candidates;
  if (!ferme) return { statut: "sans-ferme" };
  if (candidates.length > 1) return { statut: "ambigu", candidates };

  const points = tantQueTuYEs(ferme, donnees.equipements.filter(mien), donnees.rappels.filter(mien), "").rappels.map((r) => `${r.robot} : ${r.description.replace(/\s+/g, " ")}`);
  const description = avecBlocTantQuOnYEst(evenement.description, points);
  return { statut: "ferme", ferme, points, description, change: description !== evenement.description };
}

export type BilanSynchro = {
  modifies: number;
  echecs: number;
  ambigus: { id: string; titre: string; candidates: string[] }[];
};

export async function synchroniserAgenda(agenda: AgendaExterne, donnees: DonneesConcession, periode: PeriodeAgenda): Promise<BilanSynchro> {
  const bilan: BilanSynchro = { modifies: 0, echecs: 0, ambigus: [] };
  for (const evenement of await agenda.lire(periode)) {
    const plan = planifierEvenement(evenement, donnees);
    if (plan.statut === "ambigu") bilan.ambigus.push({ id: evenement.id, titre: evenement.titre, candidates: plan.candidates.map((c) => c.nom) });
    if (plan.statut !== "ferme" || !plan.change) continue;
    try {
      await agenda.ecrireDescription(evenement.id, plan.description);
      bilan.modifies++;
    } catch {
      bilan.echecs++;
    }
  }
  return bilan;
}

/** Fenêtre synchronisée : d'hier à quatre mois, soit un cycle de préventif. */
export const periodeSynchro = (jour: string): PeriodeAgenda => ({ debut: ajouterJours(jour, -1), fin: ajouterJours(jour, 120) });
