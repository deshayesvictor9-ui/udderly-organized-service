// Planning hebdomadaire importé d'un PDF (export Google Agenda) : types et règles pures, sans réseau.
// La réponse de l'IA n'est jamais prise telle quelle : tout passe par `normaliserAnalyse`.
import { lundiDe } from "./agenda-regles";
import { fermesDesignees } from "./agenda-tant-quon-y-est";
import { ajouterJours, sansAccents } from "./traite";

export const TYPES_CRENEAU = ["entretien", "depannage", "contrat", "recup", "compresseur", "prepa_mer", "autre"] as const;
export type TypeCreneau = (typeof TYPES_CRENEAU)[number];

export const LIBELLES_TYPE: Record<TypeCreneau, string> = {
  entretien: "Entretien",
  depannage: "Dépannage",
  contrat: "Contrat",
  recup: "Récup",
  compresseur: "Compresseur",
  prepa_mer: "Prépa MER",
  autre: "Autre",
};

/** Taille maximale du PDF accepté. */
export const PDF_MAX_OCTETS = 5 * 1024 * 1024;

export type CreneauPlanning = {
  jour: string;
  heureDebut: string | null;
  heureFin: string | null;
  technicienId: string | null;
  technicienNom: string;
  titre: string;
  fermeId: string | null;
  type: TypeCreneau;
  /** Couleur du technicien dans la légende du PDF (« #rrggbb »). */
  couleur: string | null;
};
export type BandeauPlanning = { technicienId: string | null; technicienNom: string; role: string; couleur: string | null; /** Jours couverts ; absent (ancien import, lecture par l'IA) : toute la semaine ouvrée. */ jours?: string[] };
export type PlanningAnalyse = { semaine: string; evenements: CreneauPlanning[]; bandeaux: BandeauPlanning[] };

/** Technicien ou ferme proposés à l'IA sous une clé courte (« T1 », « F12 »), plus fiable qu'un identifiant long. */
export type Repere = { cle: string; id: string; nom: string; /** Compte au rôle technicien (prioritaire en cas d'homonymes). */ technicien?: boolean; /** Surnoms écrits dans les agendas (« Junior »). */ surnoms?: string[] };
export type Reperes = { techniciens: Repere[]; fermes: Repere[] };

export const reperes = (liste: readonly Omit<Repere, "cle">[], prefixe: "T" | "F"): Repere[] =>
  liste.map((x, n) => ({ cle: `${prefixe}${n + 1}`, id: x.id, nom: x.nom, ...(x.technicien ? { technicien: true } : {}), ...(x.surnoms?.length ? { surnoms: x.surnoms } : {}) }));

const texte = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const simple = (v: string) => sansAccents(v).replace(/[^a-z0-9]+/g, " ").trim();
const objets = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);

/** « 8am » → « 08:00 », « 5:30pm » → « 17:30 », « 12am » → « 00:00 », « 8 h 30 » → « 08:30 ». null : illisible. */
export function normaliserHeure(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const brut = v.toLowerCase().replace(/[\s.]/g, "");
  const m = /^(\d{1,2})(?:[:h](\d{2})?)?(am|pm|a|p)?$/.exec(brut);
  if (!m) return null;
  let heures = Number(m[1]);
  const minutes = Number(m[2] ?? 0);
  const moment = m[3]?.[0];
  if (moment) {
    if (heures < 1 || heures > 12) return null;
    heures = (heures % 12) + (moment === "p" ? 12 : 0);
  }
  if (heures > 23 || minutes > 59) return null;
  return `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

const dateReelle = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

/** « 2027-01-04 », ou en-tête américain « 1/4 » (mois/jour) replacé dans la semaine connue. */
export function normaliserJour(v: unknown, semaine: string | null = null): string | null {
  const brut = texte(v, 20);
  if (dateReelle(brut)) return brut;
  const m = /^(\d{1,2})\/(\d{1,2})$/.exec(brut);
  if (!m || !semaine) return null;
  const moisJour = `${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  // Une semaine à cheval sur deux années : on retient la date qui tombe dans la semaine.
  return Array.from({ length: 7 }, (_, n) => ajouterJours(semaine, n)).find((j) => j.slice(5) === moisJour) ?? null;
}

const MOTS_TYPE: [TypeCreneau, RegExp][] = [
  ["prepa_mer", /\bprepa mer\b|\bprepa\b.*\bmer\b/],
  ["compresseur", /\bcompresseurs?\b/],
  ["recup", /\brecup(eration)?\b/],
  ["contrat", /\bcontrats?\b/],
  ["entretien", /\bentretiens?\b|\bpreventifs?\b|\bprev\b/],
  ["depannage", /\bdepannages?\b|\bpanne\b/],
];

export function normaliserType(v: unknown, titre: string): TypeCreneau {
  const annonce = simple(texte(v, 40)).replace(/ /g, "_");
  const connu = TYPES_CRENEAU.find((t) => t === annonce);
  if (connu && connu !== "autre") return connu;
  const mots = simple(titre);
  return MOTS_TYPE.find(([, motif]) => motif.test(mots))?.[0] ?? "autre";
}

const couleurDe = (v: unknown): string | null => (/^#[0-9a-f]{6}$/i.test(texte(v, 9)) ? texte(v, 9).toLowerCase() : null);

/** La clé donnée par l'IA, sinon le nom complet, sinon le prénom s'il ne désigne qu'une personne. */
function trouverTechnicien(cle: unknown, nom: string, liste: readonly Repere[]): Repere | null {
  const parCle = liste.find((t) => t.cle === texte(cle, 10) || t.id === texte(cle, 40));
  if (parCle) return parCle;
  const mots = simple(nom);
  if (!mots) return null;
  const complet = liste.filter((t) => simple(t.nom) === mots);
  if (complet.length === 1) return complet[0]!;
  const partiel = liste.filter((t) => mots.split(" ").every((m) => simple(t.nom).split(" ").includes(m)));
  return partiel.length === 1 ? partiel[0]! : null;
}

/** La ferme choisie par l'IA, écartée si le titre peut en désigner une autre (« Dupont » : GAEC ou EARL ?). */
function trouverFerme(cle: unknown, titre: string, liste: readonly Repere[]): string | null {
  const recu = texte(cle, 40);
  const choisie = liste.find((f) => f.cle === recu || f.id === recu);
  if (!choisie) return null;
  return fermesDesignees(titre, liste).length > 1 ? null : choisie.id;
}

const MOTS_ROLE: Record<string, string> = {
  astreinte: "Astreinte", depannage: "Dépannage", depannages: "Dépannage", entretien: "Entretien", entretiens: "Entretien", recup: "Récup",
  contrat: "Contrat", contrats: "Contrat", compresseur: "Compresseur", compresseurs: "Compresseur", prepa: "Prépa", mer: "MER", conge: "Congés", conges: "Congés",
};

/** « ASTREINTE + DEPANNAGE » → « Astreinte + Dépannage ». */
export function libelleRole(role: string): string {
  return role
    .split(/\s*\+\s*/)
    .map((partie) =>
      partie
        .split(/\s+/)
        .filter(Boolean)
        .map((mot) => MOTS_ROLE[sansAccents(mot)] ?? mot.charAt(0).toUpperCase() + mot.slice(1).toLowerCase())
        .join(" "),
    )
    .filter(Boolean)
    .join(" + ");
}

export type ResultatNormalisation = { ok: true; analyse: PlanningAnalyse } | { ok: false; erreur: "semaine" | "vide" };

/** Nettoie la réponse de l'IA : dates, heures sur 24 h, rapprochements limités à la concession, doublons retirés. */
export function normaliserAnalyse(brut: unknown, { techniciens, fermes }: Reperes): ResultatNormalisation {
  const racine = (typeof brut === "object" && brut !== null ? brut : {}) as Record<string, unknown>;
  const lignes = objets(racine["evenements"]);
  const debut = normaliserJour(racine["semaineDebut"]) ?? lignes.map((l) => normaliserJour(l["date"])).filter((j): j is string => j !== null).sort()[0] ?? null;
  if (!debut) return { ok: false, erreur: "semaine" };
  const semaine = lundiDe(debut);
  const fin = ajouterJours(semaine, 6);

  const couleurs = new Map<string, string>();
  const nommee = (l: Record<string, unknown>) => {
    const annonce = texte(l["technicienNom"], 80);
    const trouve = trouverTechnicien(l["technicienId"], annonce, techniciens);
    const nom = trouve?.nom ?? annonce;
    return { technicienId: trouve?.id ?? null, technicienNom: nom, repere: trouve?.id ?? simple(nom) };
  };
  const legende = new Map<string, ReturnType<typeof nommee> | null>();
  for (const l of objets(racine["legende"])) {
    const couleur = couleurDe(l["couleur"]);
    const qui = nommee(l);
    if (!couleur || !qui.repere) continue;
    couleurs.set(qui.repere, couleur);
    // Deux personnes sous la même couleur lue : elle ne départage plus personne.
    const autre = legende.get(couleur);
    legende.set(couleur, autre === undefined || autre?.repere === qui.repere ? qui : null);
  }
  // La couleur fait foi : un bloc exactement à la couleur d'une ligne de la légende revient à cette personne.
  const personne = (l: Record<string, unknown>) => legende.get(couleurDe(l["couleur"]) ?? "") ?? nommee(l);

  const vus = new Set<string>();
  const evenements: CreneauPlanning[] = [];
  for (const l of lignes.slice(0, 300)) {
    const jour = normaliserJour(l["date"], semaine);
    if (!jour || jour < semaine || jour > fin) continue;
    const { technicienId, technicienNom, repere } = personne(l);
    const heureDebut = normaliserHeure(l["heureDebut"]);
    const heureFin = normaliserHeure(l["heureFin"]);
    const ecrit = texte(l["titre"], 200);
    const fermeId = trouverFerme(l["fermeId"], ecrit, fermes);
    const titre = ecrit || fermes.find((f) => f.id === fermeId)?.nom || "Créneau sans titre";
    const signature = [jour, heureDebut, heureFin, repere, simple(titre)].join("|");
    if (vus.has(signature)) continue;
    vus.add(signature);
    evenements.push({ jour, heureDebut, heureFin, technicienId, technicienNom, titre, fermeId, type: normaliserType(l["type"], titre), couleur: couleurs.get(repere) ?? null });
  }
  evenements.sort((a, b) => a.jour.localeCompare(b.jour) || (a.heureDebut ?? "").localeCompare(b.heureDebut ?? "") || a.technicienNom.localeCompare(b.technicienNom, "fr"));

  const bandeaux: BandeauPlanning[] = [];
  const roles = new Map<string, BandeauPlanning>();
  for (const l of objets(racine["bandeaux"]).slice(0, 50)) {
    const role = texte(l["role"], 80);
    const { technicienId, technicienNom, repere } = personne(l);
    const signature = `${repere}|${simple(role)}`;
    if (!role || !technicienNom) continue;
    const jours = Array.isArray(l["jours"]) ? l["jours"].map((j) => normaliserJour(j, semaine)).filter((j): j is string => j !== null && j >= semaine && j <= fin) : null;
    const deja = roles.get(signature);
    if (deja) {
      // Même rôle en plusieurs morceaux (lundi, puis mercredi) : les jours s'ajoutent.
      if (jours && deja.jours) deja.jours = [...new Set([...deja.jours, ...jours])].sort();
      else delete deja.jours;
      continue;
    }
    const bandeau: BandeauPlanning = { technicienId, technicienNom, role, couleur: couleurs.get(repere) ?? null, ...(jours ? { jours: [...new Set(jours)].sort() } : {}) };
    roles.set(signature, bandeau);
    bandeaux.push(bandeau);
  }

  // Rien de reconnu (mauvais fichier) : on refuse, pour ne jamais vider une semaine déjà importée.
  if (evenements.length === 0) return { ok: false, erreur: "vide" };
  return { ok: true, analyse: { semaine, evenements, bandeaux } };
}

/** Résumé lisible des créneaux, jour par jour (réponse du webhook). */
export function resumeParJour(evenements: readonly CreneauPlanning[]): Record<string, string[]> {
  const jours: Record<string, string[]> = {};
  for (const e of evenements) (jours[e.jour] ??= []).push(`${e.heureDebut ? `${e.heureDebut}–${e.heureFin ?? "?"}` : "Journée"} ${e.technicienNom || "Technicien non reconnu"} : ${e.titre}`);
  return jours;
}

/** Créneaux saisis à la main : chacun pour soi, administrateurs et secrétariat pour tout le monde. */
export function peutGererCreneau(compte: { userId: string; ecriture: boolean; gestion: boolean }, technicienId: string | null): boolean {
  return compte.ecriture && (compte.gestion || technicienId === compte.userId);
}
