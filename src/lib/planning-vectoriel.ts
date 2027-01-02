// Lecture exacte d'un export PDF Google Agenda, sans IA : la couleur désigne le technicien, la position le jour,
// le texte du rectangle le titre et l'horaire. Règles pures : l'extraction des formes est dans `planning-pdf.server.ts`.
import { lundiDe } from "./agenda-regles";
import { fermesDesignees } from "./agenda-tant-quon-y-est";
import { normaliserHeure, type Repere, type Reperes } from "./planning-regles";
import { ajouterJours, jourSemaine, sansAccents } from "./traite";

/** Coordonnées de la page, origine en haut à gauche. */
export type Boite = { x0: number; y0: number; x1: number; y1: number };
export type FormePdf = Boite & { couleur: string };
export type TextePdf = { x: number; y: number; l: number; taille: number; texte: string; couleur: string };
export type PagePdf = { largeur: number; hauteur: number; formes: FormePdf[]; traits: Boite[]; textes: TextePdf[] };

export type LegendeLue = { nom: string; couleur: string; technicien: string | null };
export type LectureVectorielle =
  | { statut: "vectoriel"; brut: Record<string, unknown>; legende: LegendeLue[] }
  /** Aucune forme colorée : scan ou image, la lecture par l'IA prend le relais. */
  | { statut: "non-vectoriel" }
  | { statut: "non-reconnu"; raison: "jours" | "semaine" | "legende" };

// ---------------------------------------------------------------------------
// Couleurs
// ---------------------------------------------------------------------------

const rvb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const memeCouleur = (a: string, b: string): boolean => rvb(a).every((v, i) => Math.abs(v - rvb(b)[i]!) <= 10);
/** Une couleur franche : ni blanc, ni gris, ni noir, ni fond pastel. */
export function estColoree(hex: string): boolean {
  const c = rvb(hex);
  const max = Math.max(...c);
  const min = Math.min(...c);
  return max - min >= 40 && !(min >= 180 && max >= 230);
}

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

/** Regroupe les morceaux voisins d'une même ligne et d'une même couleur. */
function fragments(textes: readonly TextePdf[]): TextePdf[] {
  const tries = [...textes].sort((a, b) => a.y - b.y || a.x - b.x);
  const rendus: TextePdf[] = [];
  for (const t of tries) {
    const avant = rendus.at(-1);
    const ecart = avant ? t.x - (avant.x + avant.l) : Infinity;
    if (avant && Math.abs(avant.y - t.y) <= t.taille * 0.4 && avant.couleur === t.couleur && ecart > -t.taille && ecart <= t.taille * 0.5) {
      avant.texte += (ecart > t.taille * 0.2 && !/\s$/.test(avant.texte) ? " " : "") + t.texte;
      avant.l = t.x + t.l - avant.x;
    } else rendus.push({ ...t });
  }
  return rendus;
}

/** Les lignes d'un rectangle, de haut en bas. Les espaces de fin de ligne sont gardés : ils séparent les mots. */
export function lignesDe(textes: readonly TextePdf[]): string[] {
  const tries = [...textes].sort((a, b) => a.y - b.y || a.x - b.x);
  const lignes: { y: number; fin: number; texte: string }[] = [];
  for (const t of tries) {
    const ligne = lignes.at(-1);
    if (ligne && Math.abs(ligne.y - t.y) <= t.taille * 0.4) {
      ligne.texte += (t.x - ligne.fin > t.taille * 0.2 && !/\s$/.test(ligne.texte) ? " " : "") + t.texte;
      ligne.fin = t.x + t.l;
    } else lignes.push({ y: t.y, fin: t.x + t.l, texte: t.texte });
  }
  return lignes.map((l) => l.texte);
}

/**
 * Le retour à la ligne d'un export Google Agenda garde l'espace en fin de ligne quand il tombe entre deux mots :
 * sans espace, le mot est coupé (« ENTRE » + « TIEN  » = « ENTRETIEN  »).
 */
export const recoller = (lignes: readonly string[]): string => lignes.join("").replace(/\s+/g, " ").trim();

const PETITS_MOTS = new Set(["de", "du", "des", "la", "le", "les", "et", "ou", "au", "aux", "à", "en", "sur", "sous", "chez", "d", "l"]);
const SIGLES = new Set(["mer", "ple", "hn", "tca", "vms", "gaec", "earl", "scea", "sarl", "sas", "scl", "sci", "ei", "gfa", "cuma", "eta", "occ", "rdv", "tva"]);
const ACCENTS: Record<string, string> = {
  depannage: "dépannage", depannages: "dépannages", recup: "récup", recuperation: "récupération", prepa: "prépa", preparation: "préparation", preventif: "préventif",
  conge: "congé", conges: "congés", ferie: "férié", reunion: "réunion", lacte: "lacté", bruyere: "bruyère", bruyeres: "bruyères", greves: "grèves", telegraphe: "télégraphe", etranger: "étranger",
};
const accentuer = (mot: string) => ACCENTS[mot] ?? mot.replace(/([bcdfghjklmnpqrstvz])iere(s?)$/, "$1ière$2");
const majuscule = (mot: string) => mot.charAt(0).toUpperCase() + mot.slice(1);

/** « ENTRETIEN DU BOIS LACTE » → « Entretien du Bois Lacté ». Un titre déjà en minuscules n'est pas touché. */
export function titreLisible(titre: string): string {
  // Une note entre parenthèses, écrite à la main, garde sa casse.
  const [, corps = titre, note = ""] = /^([^(]*)(\(.*)?$/.exec(titre) ?? [];
  if (/[a-zà-öø-ÿ]/.test(corps)) return titre;
  return majuscules(corps) + note;
}

function majuscules(titre: string): string {
  let rang = 0;
  return titre.toLowerCase().replace(/[a-z0-9à-öø-ÿ]+/g, (mot) => {
    const premier = rang++ === 0;
    if (/\d/.test(mot) || SIGLES.has(mot)) return mot.toUpperCase();
    if (!premier && PETITS_MOTS.has(mot)) return mot;
    return majuscule(accentuer(mot));
  });
}

// ---------------------------------------------------------------------------
// Horaires
// ---------------------------------------------------------------------------

const HEURE = String.raw`\d{1,2}(?:[:h]\d{2})?\s*(?:am|pm|h)?`;
const PLAGE = new RegExp(String.raw`^\(?\s*(${HEURE})\s*(?:[-–—]|à)\s*(${HEURE})\s*\)?[,;]?$`, "i");
const PLAGE_DEDANS = new RegExp(String.raw`(?<![\d/])(${HEURE})\s*(?:[-–—]|à)\s*(\d{1,2}(?:[:h]\d{2})?\s*(?:am|pm)|\d{1,2}[:h]\d{2})`, "i");

/** « 8am - 5:30pm » → 08:00 / 17:30 ; « 1 – 3pm » : le début reprend « pm », « 11 – 1pm » reste le matin. */
export function plageHoraire(debut: string, fin: string): { debut: string; fin: string } | null {
  const b = normaliserHeure(fin);
  if (!b || !/am|pm|h|:/i.test(fin)) return null;
  const moment = /(am|pm)\s*$/i.exec(fin)?.[1];
  let a = normaliserHeure(debut);
  if (moment && !/am|pm|h/i.test(debut)) {
    const meme = normaliserHeure(debut + moment);
    a = meme && meme < b ? meme : normaliserHeure(debut + (moment.toLowerCase() === "pm" ? "am" : "pm"));
  }
  return a ? { debut: a, fin: b } : null;
}

/** Sépare le titre et l'horaire écrits dans un rectangle, quel que soit l'endroit où le texte est coupé. */
export function separerHoraire(lignes: readonly string[]): { titre: string; debut: string | null; fin: string | null } {
  const lire = (texte: string) => {
    const m = PLAGE.exec(texte.trim());
    return m ? plageHoraire(m[1]!, m[2]!) : null;
  };
  for (let k = lignes.length - 1; k >= 0; k--) {
    const plage = lire(recoller(lignes.slice(k)));
    if (!plage) continue;
    // La plus longue fin de texte qui reste un horaire (« 11:30am » ne doit pas devenir « 1:30am »).
    let debut = k;
    let retenue = plage;
    while (debut > 0) {
      const plus = lire(recoller(lignes.slice(debut - 1)));
      if (!plus) break;
      debut--;
      retenue = plus;
    }
    return { titre: recoller(lignes.slice(0, debut)), ...retenue };
  }
  for (let k = 1; k <= lignes.length; k++) {
    const plage = lire(recoller(lignes.slice(0, k)));
    if (plage && !lire(recoller(lignes.slice(0, k + 1)))) return { titre: recoller(lignes.slice(k)), ...plage };
  }
  const tout = recoller(lignes);
  const m = PLAGE_DEDANS.exec(tout);
  const plage = m ? plageHoraire(m[1]!, m[2]!) : null;
  return plage ? { titre: tout.slice(0, m!.index).trim(), ...plage } : { titre: tout, debut: null, fin: null };
}

/** Titre d'affichage : sans parenthèse coupée par le bord du rectangle, ni ponctuation finale. */
const propre = (titre: string) => titreLisible(titre.replace(/\s*\([^)]*$/, "").replace(/[\s,;:–—-]+$/, ""));

// ---------------------------------------------------------------------------
// Dates et colonnes
// ---------------------------------------------------------------------------

const JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
const ENTETE = /^(lun|mar|mer|jeu|ven|sam|dim)(?:di|credi|dredi|edi|anche)?\.?(?:\s*(\d{1,2})(?:\/(\d{1,2}))?(?:\s+[a-zéûô]{3,}\.?)?)?$/i;
type Entete = { jour: number; a: number | null; b: number | null; centre: number; y: number; taille: number };

function entetes(frags: readonly TextePdf[]): Entete[] {
  const trouves = frags.flatMap((f): Entete[] => {
    const m = ENTETE.exec(f.texte.trim());
    return m ? [{ jour: JOURS.indexOf(m[1]!.toLowerCase()), a: m[2] ? Number(m[2]) : null, b: m[3] ? Number(m[3]) : null, centre: f.x + f.l / 2, y: f.y, taille: f.taille }] : [];
  });
  // La rangée la plus fournie, dates chiffrées d'abord : un « MER » isolé dans un bloc n'est pas un en-tête.
  const rangees = trouves.map((t) => trouves.filter((u) => Math.abs(u.y - t.y) <= 2));
  const note = (r: Entete[]) => r.length + r.filter((e) => e.a !== null).length * 10;
  const meilleure = rangees.sort((a, b) => note(b) - note(a) || a[0]!.y - b[0]!.y)[0] ?? [];
  return [...meilleure].sort((a, b) => a.centre - b.centre);
}

const MOIS: [RegExp, number][] = [[/^janv/, 1], [/^fev/, 2], [/^mars/, 3], [/^avr/, 4], [/^mai/, 5], [/^juin/, 6], [/^juil/, 7], [/^aou/, 8], [/^sept/, 9], [/^oct/, 10], [/^nov/, 11], [/^dec/, 12]];
const NOM_MOIS = "(janv|janvier|fevr|fevrier|mars|avr|avril|mai|juin|juil|juillet|aout|sept|septembre|oct|octobre|nov|novembre|dec|decembre)";

/** Premier jour de la période écrite en haut (« lun. 4 janv. – ven. 8 janv. 2027 »), au format ISO. */
export function debutPeriode(texte: string): string | null {
  const t = sansAccents(texte.toLowerCase());
  const annee = /\b(20\d{2})\b/.exec(t)?.[1];
  if (!annee) return null;
  const moisDe = (m: string) => MOIS.find(([motif]) => motif.test(m))![1];
  const dates = [...t.matchAll(new RegExp(String.raw`(\d{1,2})(?:er)?\s+${NOM_MOIS}\b\.?(?:\s+(20\d{2}))?`, "g"))];
  const courte = new RegExp(String.raw`(\d{1,2})(?:er)?\s*[-–—]\s*(?:[a-z]{3}\.?\s*)?\d{1,2}(?:er)?\s+${NOM_MOIS}\b`).exec(t);
  let jour: number;
  let mois: number;
  let an = Number(annee);
  if (courte) {
    jour = Number(courte[1]);
    mois = moisDe(courte[2]!);
  } else {
    const [premiere] = dates;
    if (!premiere) return null;
    jour = Number(premiere[1]);
    mois = moisDe(premiere[2]!);
    const derniere = dates.at(-1)!;
    // « 28 déc. – 1 janv. 2027 » : la seule année écrite est celle de la fin.
    if (premiere[3]) an = Number(premiere[3]);
    else if (mois > moisDe(derniere[2]!)) an -= 1;
  }
  const iso = `${an}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
  return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
}

/** La date d'une colonne : le jour de la semaine écrit, confirmé par les chiffres (M/D américain ou J/M). */
function dateDeColonne(e: Entete, semaine: string, dimancheAvant: boolean): string {
  const attendue = ajouterJours(semaine, e.jour === 6 && dimancheAvant ? -1 : e.jour);
  if (e.a === null) return attendue;
  for (let n = -1; n <= 7; n++) {
    const j = ajouterJours(semaine, n);
    const [, mois, jour] = j.split("-").map(Number) as [number, number, number];
    const ecrite = e.b === null ? e.a === jour : (e.a === mois && e.b === jour) || (e.a === jour && e.b === mois);
    if (ecrite && jourSemaine(j) % 7 === (e.jour + 1) % 7) return j;
  }
  return attendue;
}

const mediane = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0;

type Colonne = { date: string; gauche: number; droite: number; centre: number };

function colonnes(page: PagePdf, jours: Entete[], semaine: string): Colonne[] {
  const verticales = page.traits.filter((t) => t.x1 - t.x0 < 1.5 && t.y1 - t.y0 > page.hauteur * 0.3).map((t) => (t.x0 + t.x1) / 2).sort((a, b) => a - b);
  // Les séparations de Google sont doublées : deux traits très proches n'en font qu'un.
  const bords: number[][] = [];
  for (const x of verticales) {
    const groupe = bords.at(-1);
    if (groupe && x - groupe.at(-1)! <= 4) groupe.push(x);
    else bords.push([x]);
  }
  const limites = bords.map((g) => g.reduce((s, x) => s + x, 0) / g.length);
  const pas = jours.length > 1 ? mediane(jours.slice(1).map((j, i) => j.centre - jours[i]!.centre)) : page.largeur * 0.8;
  // Les colonnes ont la même largeur : un trait qui n'est pas à une demi-colonne de l'en-tête (cadre de page) est écarté.
  const aDemiColonne = (x: number, centre: number) => jours.length < 2 || Math.abs(Math.abs(x - centre) - pas / 2) <= pas * 0.15;
  return jours.map((e, i) => {
    const avant = limites.filter((x) => x < e.centre && aDemiColonne(x, e.centre)).at(-1);
    const apres = limites.find((x) => x > e.centre && aDemiColonne(x, e.centre));
    const gauche = avant ?? (apres !== undefined ? 2 * e.centre - apres : i > 0 ? (jours[i - 1]!.centre + e.centre) / 2 : e.centre - pas / 2);
    const droite = apres ?? (avant !== undefined ? 2 * e.centre - avant : i < jours.length - 1 ? (jours[i + 1]!.centre + e.centre) / 2 : e.centre + pas / 2);
    return { date: dateDeColonne(e, semaine, jours[0]!.jour === 6), gauche, droite, centre: e.centre };
  });
}

// ---------------------------------------------------------------------------
// Légende et techniciens
// ---------------------------------------------------------------------------

function lireLegende(page: PagePdf, frags: readonly TextePdf[], enteteY: number): { nom: string; couleur: string }[] {
  const lus: { nom: string; couleur: string }[] = [];
  for (const f of frags) {
    if (f.y > enteteY - 3 || f.x > page.largeur * 0.6) continue;
    const noms = f.texte.split(/[,;•|]/).map((n) => n.trim()).filter((n) => /[a-zà-öø-ÿ]/i.test(n));
    if (noms.length === 0) continue;
    // Nom écrit dans sa couleur, sinon pastille colorée juste à sa gauche ou derrière lui.
    const pastille = estColoree(f.couleur) ? null : page.formes.find((s) => estColoree(s.couleur) && s.y1 - s.y0 < 24 && s.x0 <= f.x + 1 && s.x1 >= f.x - 16 && s.y0 <= f.y && s.y1 >= f.y - f.taille);
    const couleur = pastille?.couleur ?? (estColoree(f.couleur) ? f.couleur : null);
    if (couleur && noms.length === 1) lus.push({ nom: noms[0]!, couleur });
  }
  return lus;
}

const mots = (v: string) => sansAccents(v.toLowerCase()).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Relie chaque nom de la légende à un compte. Les surnoms (« Junior ») viennent du roulement d'astreinte. Quand un
 * prénom est partagé, les techniciens passent avant l'administration, puis les comptes déjà attribués sont écartés.
 */
export function relierLegende(noms: readonly string[], techniciens: readonly Repere[]): (Repere | null)[] {
  const surnomsDe = (t: Repere) => (t.surnoms ?? []).map((s) => mots(s).join(" "));
  const candidats = noms.map((nom) => {
    const m = mots(nom);
    const ecrit = m.join(" ");
    const surnom = techniciens.filter((t) => surnomsDe(t).includes(ecrit));
    if (surnom.length) return { liste: surnom, sur: true };
    const complet = techniciens.filter((t) => [...mots(t.nom)].sort().join(" ") === [...m].sort().join(" "));
    if (complet.length) return { liste: complet, sur: true };
    // « Aurélien L. » : chaque mot écrit commence un mot du nom ; une initiale seule ne suffit pas.
    let liste = techniciens.filter((t) => m.some((x) => x.length > 1) && m.every((x) => mots(t.nom).some((y) => (x.length === 1 ? y.startsWith(x) : y === x))));
    // Qui a un surnom est désigné par lui dans la légende.
    const sansSurnom = liste.filter((t) => surnomsDe(t).length === 0);
    if (sansSurnom.length) liste = sansSurnom;
    const terrain = liste.filter((t) => t.technicien);
    return { liste: terrain.length ? terrain : liste, sur: false };
  });
  const rendu: (Repere | null)[] = noms.map(() => null);
  const pris = new Set<string>();
  for (const sur of [true, false]) {
    for (let change = true; change; ) {
      change = false;
      candidats.forEach((c, i) => {
        if (rendu[i] || c.sur !== sur) return;
        const libres = c.liste.length > 1 ? c.liste.filter((t) => !pris.has(t.id)) : c.liste;
        if (libres.length !== 1) return;
        rendu[i] = libres[0]!;
        pris.add(libres[0]!.id);
        change = true;
      });
    }
  }
  return rendu;
}

/** La seule ferme que le titre désigne ; à défaut, sans tenir compte des pluriels (« Bruyère » / « Bruyères »). */
export function fermeDuTitre(titre: string, fermes: readonly Repere[]): Repere | undefined {
  if (!titre) return undefined;
  const singulier = (v: string) => sansAccents(v.toLowerCase()).replace(/([a-z]{3,})s\b/g, "$1");
  let designees = fermesDesignees(titre, fermes);
  if (designees.length === 0) designees = fermesDesignees(singulier(titre), fermes.map((f) => ({ ...f, nom: singulier(f.nom) })));
  return designees.length === 1 ? fermes.find((f) => f.id === designees[0]!.id) : undefined;
}

// ---------------------------------------------------------------------------
// La page
// ---------------------------------------------------------------------------

const aire = (b: Boite) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);

export function lirePageVectorielle(page: PagePdf, { techniciens, fermes }: Reperes): LectureVectorielle {
  if (!page.formes.some((f) => estColoree(f.couleur))) return { statut: "non-vectoriel" };
  const frags = fragments(page.textes).filter((f) => f.texte.trim());
  const jours = entetes(frags);
  if (jours.length === 0) return { statut: "non-reconnu", raison: "jours" };
  const enteteY = jours[0]!.y;

  const periode = debutPeriode(lignesDe(page.textes.filter((t) => t.y < enteteY - 3)).join(" "));
  if (!periode) return { statut: "non-reconnu", raison: "semaine" };
  // Une semaine affichée à partir du dimanche commence la veille de son lundi.
  const semaine = lundiDe(jours[0]!.jour === 6 ? ajouterJours(periode, 1) : periode);
  const cols = colonnes(page, jours, semaine);

  const legende = lireLegende(page, frags, enteteY);
  if (legende.length === 0) return { statut: "non-reconnu", raison: "legende" };
  const relies = relierLegende(legende.map((l) => l.nom), techniciens);
  const personnes = legende.map((l, i) => ({ ...l, repere: relies[i] ?? null }));

  // Rectangles des bandeaux et des créneaux : sous les en-têtes, à la couleur d'un technicien ou franche.
  const formes: (FormePdf & { qui: (typeof personnes)[number] | null })[] = [];
  for (const f of page.formes) {
    if (f.y0 < enteteY - 2 || f.x1 - f.x0 < 3 || f.y1 - f.y0 < 3) continue;
    const qui = personnes.find((p) => memeCouleur(p.couleur, f.couleur)) ?? null;
    if (!qui && !estColoree(f.couleur)) continue;
    // Le fond et le contour d'un même rectangle ne comptent qu'une fois.
    if (formes.some((g) => g.couleur === f.couleur && Math.abs(g.x0 - f.x0) < 1.5 && Math.abs(g.y0 - f.y0) < 1.5 && Math.abs(g.x1 - f.x1) < 1.5 && Math.abs(g.y1 - f.y1) < 1.5)) continue;
    formes.push({ ...f, qui });
  }

  // Chaque texte revient au plus petit rectangle qui contient son point de départ.
  const contenus = formes.map((): TextePdf[] => []);
  for (const t of page.textes) {
    let choisi = -1;
    formes.forEach((f, i) => {
      if (t.x >= f.x0 - 1 && t.x < f.x1 && t.y > f.y0 && t.y <= f.y1 + 1 && (choisi < 0 || aire(f) < aire(formes[choisi]!))) choisi = i;
    });
    if (choisi >= 0) contenus[choisi]!.push(t);
  }

  // Repères de la grille : libellés d'heures à gauche et première ligne horizontale.
  const bordGrille = cols[0]!.gauche;
  const heures = frags.flatMap((f) => {
    const h = f.x + f.l <= bordGrille + 3 && f.y > enteteY && /^\d{1,2}([:h]\d{2})?\s*(am|pm|h)?$/i.test(f.texte.trim()) ? normaliserHeure(f.texte.trim()) : null;
    return h ? [{ minutes: Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), y: f.y - f.taille * 0.25, haut: f.y - f.taille }] : [];
  });
  const horizontales = page.traits.filter((t) => t.y1 - t.y0 < 1.5 && t.x0 >= bordGrille - 4 && t.x1 - t.x0 > page.largeur * 0.4 && t.y0 > enteteY).map((t) => t.y0);
  const reperesGrille = [...heures.map((h) => h.haut), ...horizontales];
  const hautGrille = reperesGrille.length ? Math.min(...reperesGrille) : null;
  const premiere = heures[0];
  const derniere = heures.at(-1);
  const parMinute = premiere && derniere && derniere.minutes > premiere.minutes ? (derniere.y - premiere.y) / (derniere.minutes - premiere.minutes) : null;
  const heureDe = (y: number) => {
    if (!premiere || !parMinute) return null;
    const m = Math.round((premiere.minutes + (y - premiere.y) / parMinute) / 15) * 15;
    return m >= 0 && m < 1440 ? `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` : null;
  };

  const bandeaux: Record<string, unknown>[] = [];
  const evenements: Record<string, unknown>[] = [];
  formes.forEach((f, i) => {
    const lignes = lignesDe(contenus[i]!);
    const qui = f.qui;
    const personne = { couleur: qui?.couleur ?? f.couleur, technicienNom: qui?.repere?.nom ?? qui?.nom ?? "", technicienId: qui?.repere?.cle ?? "" };
    const bandeau = hautGrille !== null ? f.y1 <= hautGrille + 1.5 : f.y1 - f.y0 < 14;
    if (bandeau) {
      const role = recoller(lignes);
      // Un bandeau couvre les jours dont le centre de colonne est sous lui.
      const couverts = cols.filter((c) => c.centre >= f.x0 && c.centre <= f.x1).map((c) => c.date);
      if (role && qui && couverts.length) bandeaux.push({ ...personne, role, jours: couverts });
      return;
    }
    if (!qui && lignes.length === 0) return;
    const centre = (f.x0 + f.x1) / 2;
    const colonne = cols.find((c) => centre >= c.gauche && centre < c.droite);
    if (!colonne) return;
    const lu = separerHoraire(lignes);
    const titre = propre(lu.titre);
    const ferme = fermeDuTitre(titre, fermes);
    evenements.push({ ...personne, date: colonne.date, heureDebut: lu.debut ?? heureDe(f.y0) ?? "", heureFin: lu.fin ?? heureDe(f.y1) ?? "", titre, fermeId: ferme?.cle ?? "", type: "" });
  });

  return {
    statut: "vectoriel",
    brut: { semaineDebut: semaine, legende: personnes.map((p) => ({ technicienNom: p.repere?.nom ?? p.nom, technicienId: p.repere?.cle ?? "", couleur: p.couleur })), bandeaux, evenements },
    legende: personnes.map((p) => ({ nom: p.nom, couleur: p.couleur, technicien: p.repere?.nom ?? null })),
  };
}
