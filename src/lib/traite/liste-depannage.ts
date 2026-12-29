// Liste dépannage : couleurs, prises en charge, fermes reconnues et tournée.

import type { Ferme } from "./commun";
import { prenomDe, sansAccents } from "./commun";

// ---------------------------------------------------------------------------
// Liste dépannage partagée : lignes à cocher, prises par un technicien (couleur par membre)
// ---------------------------------------------------------------------------

export const LONGUEUR_MAX_A_FAIRE = 300;

export type LigneAFaire = {
  id: string;
  contenu: string;
  fait: boolean;
  faitPar: string;
  faitParId: string | null;
  faitLe: string | null;
  creePar: string;
  creeLe: string;
  /** Technicien qui a pris le dépannage (« Je prends ») ; null tant qu'il est libre. */
  prisParId: string | null;
  prisPar: string;
  prisLe: string | null;
  /** Ferme liée au dépannage (reconnue dans le texte ou choisie) ; null ou absente : aucune. */
  fermeId?: string | null;
};

/** En haut ce qui reste à faire (dans l'ordre d'ajout), en dessous ce qui est coché (le dernier coché en premier). */
export function partagerAFaire<L extends Pick<LigneAFaire, "fait" | "faitLe" | "creeLe">>(lignes: L[]): { aFaire: L[]; faites: L[] } {
  return {
    aFaire: lignes.filter((l) => !l.fait).sort((a, b) => a.creeLe.localeCompare(b.creeLe)),
    faites: lignes.filter((l) => l.fait).sort((a, b) => (b.faitLe ?? "").localeCompare(a.faitLe ?? "")),
  };
}

/** Couleurs proposées aux membres ; `sombre` est la variante lisible sur fond sombre. La valeur gardée en base est `hex`. */
export const PALETTE_LISTE = [
  { nom: "Bleu", hex: "#004B93", sombre: "#0088CE" },
  { nom: "Émeraude", hex: "#059669", sombre: "#34D399" },
  { nom: "Ambre", hex: "#D97706", sombre: "#FBBF24" },
  { nom: "Violet", hex: "#7C3AED", sombre: "#A78BFA" },
  { nom: "Corail", hex: "#E11D48", sombre: "#FB7185" },
  { nom: "Teal", hex: "#0D9488", sombre: "#2DD4BF" },
  { nom: "Indigo", hex: "#4F46E5", sombre: "#818CF8" },
  { nom: "Rouge", hex: "#B91C1C", sombre: "#F87171" },
  { nom: "Fuchsia", hex: "#C026D3", sombre: "#E879F9" },
  { nom: "Vert lime", hex: "#65A30D", sombre: "#A3E635" },
  { nom: "Cyan", hex: "#0891B2", sombre: "#22D3EE" },
  { nom: "Marron", hex: "#92400E", sombre: "#D4A373" },
  { nom: "Ardoise", hex: "#475569", sombre: "#94A3B8" },
] as const;

export type TeinteListe = (typeof PALETTE_LISTE)[number];

/** Couleur de la palette (écriture normalisée) ou null : rien d'autre n'est accepté, ni affiché. */
export function couleurListeValide(valeur: unknown): string | null {
  if (typeof valeur !== "string") return null;
  const v = valeur.trim().toUpperCase();
  return PALETTE_LISTE.find((c) => c.hex === v || c.sombre === v)?.hex ?? null;
}

/**
 * Une couleur par membre de l'équipe : celle qu'il a choisie, sinon la première de la palette encore libre
 * (dans l'ordre d'arrivée dans l'équipe) ; la palette recommence quand elle est épuisée.
 */
export function couleursEquipe(membres: readonly { id: string; couleur: string | null }[]): Record<string, string> {
  const resultat: Record<string, string> = {};
  const prises = new Set<string>();
  for (const m of membres) {
    const choisie = couleurListeValide(m.couleur);
    if (choisie) {
      resultat[m.id] = choisie;
      prises.add(choisie);
    }
  }
  let rang = 0;
  for (const m of membres) {
    if (resultat[m.id]) continue;
    const libres = PALETTE_LISTE.filter((c) => !prises.has(c.hex));
    const couleur = (libres[0] ?? PALETTE_LISTE[rang++ % PALETTE_LISTE.length] ?? PALETTE_LISTE[0]).hex;
    resultat[m.id] = couleur;
    prises.add(couleur);
  }
  return resultat;
}

/** Teinte d'un membre ; un compte qui n'est plus dans l'équipe garde une couleur stable, tirée de son identifiant. */
export function teinteDe(id: string | null, couleurs: Readonly<Record<string, string>>): TeinteListe {
  const hex = id ? couleurs[id] : undefined;
  const trouvee = PALETTE_LISTE.find((c) => c.hex === hex);
  if (trouvee) return trouvee;
  let somme = 0;
  for (const c of id ?? "") somme = (somme + c.charCodeAt(0)) % PALETTE_LISTE.length;
  return PALETTE_LISTE[somme] ?? PALETTE_LISTE[0];
}

export type ActionPrise = "prendre" | "liberer" | "reprendre";

/** Clic sur un dépannage : libre → je le prends ; le mien → je le libère ; celui d'un collègue → reprise (avec confirmation). */
export function actionPrise(ligne: Pick<LigneAFaire, "prisParId">, moi: string): ActionPrise {
  if (!ligne.prisParId) return "prendre";
  return ligne.prisParId === moi ? "liberer" : "reprendre";
}

/** Techniciens ayant au moins un dépannage pris et pas encore fait, par ordre alphabétique. */
export function preneursListe(lignes: readonly Pick<LigneAFaire, "fait" | "prisParId" | "prisPar">[]): { id: string; nom: string; nombre: number }[] {
  const parId = new Map<string, { id: string; nom: string; nombre: number }>();
  for (const l of lignes) {
    if (l.fait || !l.prisParId) continue;
    const p = parId.get(l.prisParId) ?? { id: l.prisParId, nom: prenomDe(l.prisPar) || "Technicien", nombre: 0 };
    p.nombre++;
    parId.set(l.prisParId, p);
  }
  return [...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

export const FILTRE_TECH = "t:";

/**
 * Ce que montre la liste selon le filtre : « tout » (libres, puis pris regroupés par technicien — les miens d'abord —,
 * puis les faits), « libres » (à prendre), « miens », ou « t:<id> » (un technicien). Les faits ne sont listés qu'en vue « tout ».
 */
export function vueListe<L extends Pick<LigneAFaire, "fait" | "faitLe" | "creeLe" | "prisParId" | "prisPar">>(
  lignes: L[],
  filtre: string,
  moi: string,
): { libres: L[]; groupes: { id: string; nom: string; lignes: L[] }[]; faites: L[] } {
  const { aFaire, faites } = partagerAFaire(lignes);
  const tech = filtre === "miens" ? moi : filtre.startsWith(FILTRE_TECH) ? filtre.slice(FILTRE_TECH.length) : null;
  const groupes = preneursListe(aFaire)
    .filter((p) => filtre !== "libres" && (tech === null || p.id === tech))
    .sort((a, b) => Number(b.id === moi) - Number(a.id === moi))
    .map((p) => ({ id: p.id, nom: p.nom, lignes: aFaire.filter((l) => l.prisParId === p.id) }));
  const tout = filtre === "tout" || (filtre !== "libres" && tech === null);
  return { libres: tout || filtre === "libres" ? aFaire.filter((l) => !l.prisParId) : [], groupes, faites: tout ? faites : [] };
}

// ---------------------------------------------------------------------------
// Liste dépannage : reconnaissance de la ferme dans le texte tapé
// ---------------------------------------------------------------------------

/** Formes juridiques et mots génériques ignorés dans le nom d'une ferme. */
const FORMES_FERME = new Set(["gaec", "earl", "scea", "sas", "sarl", "sasu", "eurl", "scl", "sci", "ei", "ets", "ferme", "exploitation", "elevage", "societe"]);

const LIAISONS_FERME = new Set(["de", "du", "des", "d", "la", "le", "les", "l", "et", "a", "au", "aux", "en", "sur", "chez"]);

/** Mots trop courants dans un dépannage pour désigner à eux seuls une ferme. */
const MOTS_COURANTS = new Set([
  "robot", "porte", "portes", "pompe", "vanne", "lait", "bras", "prise", "haut", "haute", "hautes", "bas", "basse", "grand", "grande", "petit", "petite",
  "route", "cour", "bois", "val", "mont", "pont", "moulin", "manoir", "village", "chemin", "eau", "air", "vache", "vaches", "cable", "capteur", "alarme",
  "alarmes", "camera", "tank", "lavage", "traite", "fuite", "panne", "champ", "champs", "croix", "ville", "lande", "landes", "roche", "fontaine",
]);

const motsDeNom = (texte: string): string[] => sansAccents(texte).split(/[^a-z0-9]+/).filter(Boolean);

export type CleFerme = { id: string; nom: string; /** Nom entier, collé, sans mots génériques. */ cles: string[]; /** Mots distinctifs du nom. */ mots: string[] };

/** Prépare les fermes pour la reconnaissance : « GAEC DE LA VESQUERIE » se reconnaît à « la vesquerie » ou « vesquerie ». */
export function clesFermes(fermes: readonly Pick<Ferme, "id" | "nom">[]): CleFerme[] {
  return fermes.map((f) => {
    const mots = motsDeNom(f.nom).filter((m) => !FORMES_FERME.has(m));
    const debut = mots.findIndex((m) => !["de", "du", "des", "d"].includes(m));
    const distinctifs = mots.filter((m) => !LIAISONS_FERME.has(m));
    const cles = [...new Set([mots.slice(Math.max(0, debut)).join(""), distinctifs.join("")])].filter((c) => c.length >= 3 && !MOTS_COURANTS.has(c));
    return { id: f.id, nom: f.nom, cles, mots: distinctifs.length > 1 ? distinctifs.filter((m) => m.length >= 4 && !MOTS_COURANTS.has(m) && !/^\d+$/.test(m)) : [] };
  });
}

export type FermeDetectee = { id: string; nom: string; /** Seule en tête : elle peut être liée sans rien demander. */ sure: boolean };

/**
 * Fermes reconnues dans un texte libre, les plus probables d'abord (3 au plus). Le nom entier (« haut manoir »,
 * « Lebreton » pour « LE BRETON ») l'emporte toujours sur un simple mot du nom (« Morel » pour « MOREL SIMON »).
 * Sans tenir compte des majuscules, des accents ni des mots génériques (GAEC, EARL, de la, du, des…).
 */
export function detecterFermes(texte: string, cles: readonly CleFerme[], max = 3): FermeDetectee[] {
  const mots = motsDeNom(texte);
  if (mots.length === 0) return [];
  const suites = new Set<string>();
  for (let i = 0; i < mots.length; i++) for (let j = i; j < Math.min(mots.length, i + 6); j++) suites.add(mots.slice(i, j + 1).join(""));
  const presents = new Set(mots);
  const notes = cles
    .map((c) => {
      const entier = Math.max(0, ...c.cles.filter((k) => suites.has(k)).map((k) => k.length));
      return { c, note: entier > 0 ? 1000 + entier : c.mots.filter((m) => presents.has(m)).length };
    })
    .filter((n) => n.note > 0)
    .sort((a, b) => b.note - a.note || a.c.nom.localeCompare(b.c.nom, "fr"));
  const meilleure = notes[0]?.note ?? 0;
  const enTete = notes.filter((n) => n.note === meilleure).length;
  return (meilleure >= 1000 ? notes.filter((n) => n.note >= 1000) : notes).slice(0, max).map((n, rang) => ({ id: n.c.id, nom: n.c.nom, sure: rang === 0 && enTete === 1 }));
}

/** La ferme à lier d'office : celle qui est seule en tête, sinon aucune (jamais bloquant). */
export function fermeReconnue(detectees: readonly FermeDetectee[]): FermeDetectee | null {
  const premiere = detectees[0];
  return premiere?.sure ? premiere : null;
}

// ---------------------------------------------------------------------------
// Liste dépannage : « Ma tournée » GPS de mes dépannages en cours
// ---------------------------------------------------------------------------

type FermeTournee = Pick<Ferme, "id" | "nom" | "commune" | "adresse">;

export type EtapeTournee = { ferme: FermeTournee; /** Nombre de mes dépannages dans cette ferme. */ depannages: number };

export type Tournee = { etapes: EtapeTournee[]; /** Mes dépannages sans ferme liée. */ sansFerme: number; /** Fermes de mes dépannages sans adresse pour le GPS. */ sansAdresse: FermeTournee[] };

/** Google Maps accepte une destination et 9 étapes intermédiaires. */
export const ARRETS_MAX_TOURNEE = 10;

/** Mes dépannages pris et pas encore faits, regroupés par ferme (une étape par ferme), dans l'ordre de la liste. */
export function tourneeDe(lignes: readonly Pick<LigneAFaire, "fait" | "prisParId" | "fermeId" | "creeLe">[], moi: string, fermes: readonly FermeTournee[]): Tournee {
  const parId = new Map(fermes.map((f) => [f.id, f]));
  const etapes = new Map<string, EtapeTournee>();
  const sansAdresse = new Map<string, FermeTournee>();
  let sansFerme = 0;
  for (const l of [...lignes].sort((a, b) => a.creeLe.localeCompare(b.creeLe))) {
    if (l.fait || l.prisParId !== moi) continue;
    const ferme = l.fermeId ? parId.get(l.fermeId) : undefined;
    if (!ferme) sansFerme++;
    else if (!ferme.adresse.trim()) sansAdresse.set(ferme.id, ferme);
    else etapes.set(ferme.id, { ferme, depannages: (etapes.get(ferme.id)?.depannages ?? 0) + 1 });
  }
  return { etapes: [...etapes.values()], sansFerme, sansAdresse: [...sansAdresse.values()] };
}

/** Applique l'ordre choisi dans la fenêtre ; une étape apparue entre-temps se place à la fin. */
export function ordonnerTournee(etapes: readonly EtapeTournee[], ordre: readonly string[]): EtapeTournee[] {
  const rang = (id: string) => (ordre.includes(id) ? ordre.indexOf(id) : ordre.length);
  return etapes.map((e, n) => ({ e, n })).sort((a, b) => rang(a.e.ferme.id) - rang(b.e.ferme.id) || a.n - b.n).map((x) => x.e);
}

/**
 * Itinéraire Google Maps depuis la position du téléphone : la dernière adresse est la destination, les autres
 * les étapes. Au-delà de 10 arrêts, seuls les 10 premiers sont envoyés. null sans adresse.
 */
export function lienTournee(destinations: readonly string[]): string | null {
  const arrets = destinations.map((d) => d.trim()).filter(Boolean).slice(0, ARRETS_MAX_TOURNEE);
  const derniere = arrets[arrets.length - 1];
  if (!derniere) return null;
  const etapes = arrets.slice(0, -1);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(derniere)}${etapes.length ? `&waypoints=${etapes.map(encodeURIComponent).join("%7C")}` : ""}&travelmode=driving`;
}
