// Ce que l'Agenda affiche : jours, rôles, binômes, libellés courts. Règles pures.
import { cleNom, nomCourt, type Creneau, type SemaineAstreinte } from "./agenda-regles";
import { libelleRole, type BandeauPlanning, type CreneauPlanning } from "./planning-regles";
import { couleursEquipe } from "./traite/liste-depannage";
import { ajouterJours, formatDate, sansAccents } from "./traite";

/** Numéro de semaine ISO (celui des calendriers français). */
export function numeroSemaine(lundi: string): number {
  const jeudi = new Date(`${ajouterJours(lundi, 3)}T00:00:00Z`);
  return Math.floor((jeudi.getTime() - Date.UTC(jeudi.getUTCFullYear(), 0, 1)) / (7 * 86_400_000)) + 1;
}

const sansAnnee = (iso: string) => formatDate(iso).replace(/ \d{4}$/, "");

/** « 4–8 janv. », « 28 déc. – 1 janv. ». */
export function periodeCourte(lundi: string, fin: string): string {
  return lundi.slice(0, 7) === fin.slice(0, 7) ? `${Number(lundi.slice(8))}–${sansAnnee(fin)}` : `${sansAnnee(lundi)} – ${sansAnnee(fin)}`;
}

/** Lundi à vendredi, plus le samedi ou le dimanche seulement s'il s'y passe quelque chose. */
export function joursAffiches(semaine: string, occupes: Iterable<string>): string[] {
  const pris = new Set(occupes);
  return Array.from({ length: 7 }, (_, n) => ajouterJours(semaine, n)).filter((j, n) => n < 5 || pris.has(j));
}

/** « 08:00 » → « 8h », « 17:30 » → « 17h30 ». */
const heureCourte = (h: string) => `${Number(h.slice(0, 2))}h${h.slice(3) === "00" ? "" : h.slice(3)}`;
export const horaireCourt = (debut: string | null, fin: string | null): string => (debut ? `${heureCourte(debut)}${fin ? `–${heureCourte(fin)}` : ""}` : "Journée");

/** Le titre réduit à l'essentiel pour une case : « Entretien du Bois Lacté » → « Bois Lacté ». */
export function titreCourt(titre: string): string {
  const net = titre.replace(/\s*\([^)]*\)?/g, "").trim() || titre;
  const court = net.replace(/^entretien\s+(?:(?:du|des|de la|de|à|chez)\s+|de l['’]\s*)?(?=\S)/i, "").replace(/^(gaec|earl|scea|sarl|sas)\s+(?=\S)/i, "");
  if (/^r[ée]cup/i.test(court)) return "Récup";
  if (/^pr[ée]pa\s+mer\b/i.test(court)) return "Prépa MER";
  return court.charAt(0).toUpperCase() + court.slice(1);
}

/** Même personne : par le compte, sinon par le nom lu dans le planning. */
type Porteur = { technicienId: string | null; technicienNom: string };
export const clePorteur = (p: Porteur): string => p.technicienId ?? `nom:${sansAccents(p.technicienNom.toLowerCase()).trim()}`;

/** Les rôles d'une personne ce jour-là d'après les bandeaux ; un bandeau sans jours précis couvre lundi à vendredi. */
export function rolesDuJour(bandeaux: readonly BandeauPlanning[], semaine: string, jour: string, cle: string): string[] {
  const ouvres = Array.from({ length: 5 }, (_, n) => ajouterJours(semaine, n));
  return [...new Set(bandeaux.filter((b) => clePorteur(b) === cle && (b.jours ?? ouvres).includes(jour)).map((b) => libelleRole(b.role)))];
}

/** Rôle posé d'office sur la semaine d'astreinte d'après le roulement. */
export const ROLE_ASTREINTE = "Astreinte + Dépannage";

/**
 * Du lundi au vendredi, l'équipe d'astreinte de la semaine (roulement ou remplacement) est en « Astreinte + Dépannage »,
 * avec ou sans planning importé. Un « Astreinte » ou « Dépannage » déjà lu dans le planning n'est pas répété.
 */
export function avecAstreinte(roles: readonly string[], semaine: Pick<SemaineAstreinte, "lundi" | "techs">, jour: string, id: string): string[] {
  const ouvre = jour >= semaine.lundi && jour <= ajouterJours(semaine.lundi, 4);
  if (!ouvre || !semaine.techs.some((t) => t.id === id)) return [...roles];
  return [ROLE_ASTREINTE, ...roles.filter((r) => !r.split(" + ").every((p) => p === "Astreinte" || p === "Dépannage"))];
}

/**
 * Une ligne dans le planning de l'équipe : les techniciens du roulement d'astreinte, plus quiconque a quelque chose
 * cette semaine. Sans roulement réglé : tous les techniciens.
 */
export function figureAuPlanning(membre: { id: string; terrain: boolean; technicien?: boolean }, creneaux: readonly Creneau[], occupe: boolean): boolean {
  if (!membre.terrain) return false;
  if (occupe) return true;
  return creneaux.length > 0 ? creneaux.some((c) => c.techs.some((t) => t.id === membre.id)) : Boolean(membre.technicien);
}

const simple = (v: string) => sansAccents(v.toLowerCase()).replace(/\([^)]*\)?/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** Les collègues sur le même chantier le même jour : même ferme reconnue, ou même titre. */
export function binomesDe<C extends CreneauPlanning>(creneau: CreneauPlanning, tous: readonly C[]): C[] {
  const moi = clePorteur(creneau);
  const vus = new Set([moi]);
  return tous.filter((c) => {
    const cle = clePorteur(c);
    const meme = (creneau.fermeId !== null && c.fermeId === creneau.fermeId) || simple(c.titre) === simple(creneau.titre);
    if (c.jour !== creneau.jour || !meme || vus.has(cle) || !c.technicienNom) return false;
    vus.add(cle);
    return true;
  });
}

type Membre = { id: string; nom: string };

/**
 * Le prénom à afficher. Les comptes sont écrits « Prénom Nom » ou « Nom Prénom » : le roulement d'astreinte,
 * écrit à la main, donne le bon ordre et les surnoms (« Junior »). Deux prénoms identiques : le nom entier.
 */
export function prenomsCourts(membres: readonly (Membre & { technicien?: boolean })[], creneaux: readonly Creneau[]): Record<string, string> {
  const ecrits = creneaux.flatMap((c) => c.techs);
  const courts = membres.map((m) => {
    const ecrit = ecrits.find((p) => p.id === m.id || (p.id === null && cleNom(p.nom) === cleNom(m.nom)));
    const surnom = /\(([^)]+)\)/.exec(ecrit?.nom ?? "")?.[1]?.trim();
    return { id: m.id, nom: m.nom, court: surnom ?? nomCourt({ id: m.id, nom: ecrit?.nom ?? m.nom }) };
  });
  // Un homonyme de l'administration (hors planning) ne rallonge pas le prénom d'un technicien.
  const techniciens = new Set(membres.filter((m) => m.technicien).map((m) => m.id));
  const double = (c: (typeof courts)[number]) => courts.some((a) => a.id !== c.id && (!techniciens.has(c.id) || techniciens.has(a.id)) && sansAccents(a.court.toLowerCase()) === sansAccents(c.court.toLowerCase()));
  return Object.fromEntries(courts.map((c) => [c.id, double(c) ? c.nom : c.court]));
}

/** La couleur du technicien : celle du planning de la semaine, sinon celle de la Liste dépannage. */
export function couleursDe(membres: readonly (Membre & { couleur?: string | null })[], lus: readonly { technicienId: string | null; couleur: string | null }[]): Record<string, string> {
  const couleurs = couleursEquipe(membres.map((m) => ({ id: m.id, couleur: m.couleur ?? null })));
  for (const l of lus) if (l.technicienId && l.couleur) couleurs[l.technicienId] = l.couleur;
  return couleurs;
}
