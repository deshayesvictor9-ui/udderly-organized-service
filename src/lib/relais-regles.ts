// Règles du relais téléphonique d'astreinte (téléphone Android + MacroDroid) : qui est de garde aujourd'hui,
// numéro à renvoyer, voyant de la carte « Relais téléphonique ». Rien ici ne touche au réseau ni à la base.
import { lundiDe, personneDuJour, semaineAstreinte, type Creneau, type Personne, type Surcharge } from "./agenda-regles";
import { ajouterJours, momentParis, jourSemaine } from "./traite";

/** Réponse lue par MacroDroid. `a_definir` vrai : ne rien changer au renvoi en place. */
export type ReponseRelais = { telephone: string; nom: string; date: string; a_definir: boolean };
export type VoyantRelais = "attente" | "vert" | "orange";

/** Au-delà de ce délai sans confirmation du téléphone relais, le voyant passe à l'orange. */
export const DELAI_CONFIRMATION_MS = 2 * 60 * 60 * 1000;
export const TELEPHONE_MAX = 16;

/** Date du jour à Paris (« 2026-12-26 »), quel que soit le fuseau du serveur. */
export function jourParis(maintenant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);
}

/** La nuit appartient à la garde précédente jusqu'à la relève de la concession. */
export function jourDeGarde(maintenant: Date = new Date(), releve = "08:00"): string {
  const { date, heure } = momentParis(maintenant);
  return heure < releve ? ajouterJours(date, -1) : date;
}
/** Numéros français normalisés : +33 et 0 sont équivalents. */
export function memeTelephone(a: string | null | undefined, b: string | null | undefined): boolean {
  const normaliser = (v: string | null | undefined) => nettoyerTelephone(v ?? "").replace(/^\+33/, "0").replace(/^0033/, "0");
  const x = normaliser(a), y = normaliser(b);
  return !!x && x === y;
}

/** 0 = lundi … 6 = dimanche. */
export const rangDuJour = (date: string): number => (jourSemaine(date) + 6) % 7;

/** « 06 12 34 56 78 » ou « 06.12.34.56.78 » → « 0612345678 » ; le « + » de tête est gardé. */
export function nettoyerTelephone(brut: string): string {
  const t = brut.trim().replace(/^(\+\d{1,3}|00\d{1,3})\s*\(0\)/, "$1");
  return (t.startsWith("+") ? "+" : "") + t.replace(/\D/g, "");
}
/** Vide (numéro retiré) ou 6 à 15 chiffres, avec ou sans « + ». */
export const telephoneValide = (propre: string): boolean => propre === "" || /^\+?\d{6,15}$/.test(propre);

/** Technicien de garde ce jour-là, d'après le roulement, le remplacement de la semaine et la garde du jour en binôme. */
export function gardeDuJour(date: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[]): Personne | null {
  return personneDuJour(semaineAstreinte(lundiDe(date), creneaux, surcharges), rangDuJour(date));
}

/** Transfert d'appel choisi à la main dans Agenda → Astreintes ; il ne vaut que pour son jour (heure de Paris). */
export type Transfert = { userId: string | null; nom: string; jour: string };

export function transfertActif(transfert: Transfert | null | undefined, date: string): Transfert | null {
  return transfert && transfert.jour >= date && transfert.nom.trim() ? transfert : null;
}

/** Qui reçoit les appels ce jour-là : le transfert manuel du jour prime toujours sur le planning (roulement et remplacements). */
export function destinataireAppels(date: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[], transfert: Transfert | null | undefined): { personne: Personne | null; manuel: boolean } {
  const manuel = transfertActif(transfert, date);
  return manuel ? { personne: { id: manuel.userId, nom: manuel.nom }, manuel: true } : { personne: gardeDuJour(date, creneaux, surcharges), manuel: false };
}

/** Ce que renvoie GET /api/astreinte-relais : le numéro de la personne qui a les appels (transfert manuel d'abord). */
export function reponseDuJour(date: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[], transfert: Transfert | null | undefined, telephones: Readonly<Record<string, string>>): ReponseRelais {
  const { personne } = destinataireAppels(date, creneaux, surcharges, transfert);
  return reponseRelais(date, personne, personne?.id ? telephones[personne.id] : null);
}

/** « 0612345678 » → « 06 12 34 56 78 » pour l'affichage ; un autre format est laissé tel quel. */
export function telephoneLisible(numero: string | null | undefined): string {
  const n = (numero ?? "").trim();
  return /^0\d{9}$/.test(n) ? n.replace(/(\d{2})(?=\d)/g, "$1 ") : n;
}

/** « Victor Deshayes » → « Victor D » ; « Aurélien Leroy (Junior) » → « Aurélien L ». */
export function nomRelais(nom: string): string {
  const [prenom, suite] = nom.replace(/\([^)]*\)/g, " ").trim().split(/\s+/);
  return prenom ? (suite ? `${prenom} ${suite.charAt(0).toUpperCase()}` : prenom) : "";
}

/** Sans technicien désigné ou sans numéro : téléphone vide et `a_definir` vrai, pour ne pas casser un renvoi existant. */
export function reponseRelais(date: string, personne: Personne | null, telephone: string | null | undefined): ReponseRelais {
  const numero = personne ? nettoyerTelephone(telephone ?? "") : "";
  const utilisable = numero !== "" && telephoneValide(numero);
  return { telephone: utilisable ? numero : "", nom: personne ? nomRelais(personne.nom) : "", date, a_definir: !utilisable };
}

/** Comparaison sans sortie anticipée ; un jeton attendu vide ne correspond jamais. */
export function jetonValide(recu: string | null | undefined, attendu: string | null | undefined): boolean {
  if (!recu || !attendu) return false;
  const a = new TextEncoder().encode(recu);
  const b = new TextEncoder().encode(attendu);
  let ecart = a.length ^ b.length;
  for (let n = 0; n < b.length; n++) ecart |= (a[n] ?? 0) ^ (b[n] ?? 0);
  return ecart === 0;
}

/** Seule une adresse https de trigger.macrodroid.com est acceptée : le serveur n'appelle jamais une autre destination. */
export function webhookValide(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && u.hostname === "trigger.macrodroid.com" && !u.port && !u.username && !u.password && u.pathname.length > 1 && url.trim().length <= 500;
  } catch {
    return false;
  }
}

/** Gris tant qu'aucun téléphone relais n'est réglé ; vert si confirmé depuis moins de 2 heures ; orange sinon. */
export function voyantRelais(configure: boolean, confirmation: string | null, maintenant: Date = new Date(), confirme?: string | null, attendu?: string | null): VoyantRelais {
  if (!configure) return "attente";
  const quand = confirmation ? new Date(confirmation).getTime() : Number.NaN;
  return memeTelephone(confirme, attendu) && !Number.isNaN(quand) && maintenant.getTime() >= quand && maintenant.getTime() - quand <= DELAI_CONFIRMATION_MS ? "vert" : "orange";
}

/** « confirmé à 08:05 », ou « confirmé le 25/12 à 08:05 » si ce n'est pas aujourd'hui (heure de l'appareil). */
export function libelleConfirmation(confirmation: string | null, maintenant: Date = new Date()): string {
  const d = confirmation ? new Date(confirmation) : null;
  if (!d || Number.isNaN(d.getTime())) return "aucune confirmation reçue";
  const deux = (n: number) => String(n).padStart(2, "0");
  const heure = `${deux(d.getHours())}:${deux(d.getMinutes())}`;
  return d.toDateString() === maintenant.toDateString() ? `confirmé à ${heure}` : `confirmé le ${deux(d.getDate())}/${deux(d.getMonth() + 1)} à ${heure}`;
}

export type DureeTransfert = "prochaine" | "demain";
/** Jour de garde qui expire à la relève demandée (dates civiles de Paris, même au changement d'heure). */
export function jourFinTransfert(maintenant: Date, releve: string, duree: DureeTransfert): string {
  return duree === "demain" ? jourParis(maintenant) : jourDeGarde(maintenant, releve);
}
export function finTransfert(jour: string, releve: string): string { return `${ajouterJours(jour, 1)} ${releve}`; }
/** Présence dans le cycle, un remplacement futur ou le transfert en cours. */
export function technicienProgramme(id: string, date: string, creneaux: readonly Creneau[], surcharges: readonly Surcharge[], transfert: Transfert | null): boolean {
  return creneaux.some(c => c.techs.some(t => t.id === id)) || surcharges.some(s => ajouterJours(s.semaine, 6) >= date && s.techs.some(t => t.id === id)) || transfertActif(transfert, date)?.userId === id;
}
export function remplaçantValide(cible: string, remplaçant: { id: string; actif: boolean; telephone: string } | null): boolean {
  return !!remplaçant && cible !== remplaçant.id && remplaçant.actif && !!nettoyerTelephone(remplaçant.telephone) && telephoneValide(nettoyerTelephone(remplaçant.telephone));
}

// ---------------------------------------------------------------------------
// Supervision : « Relais non confirmé » et relais silencieux
// ---------------------------------------------------------------------------

/** Sans aucun appel du téléphone relais pendant ce temps, il est considéré comme ne répondant plus. */
export const DELAI_SILENCE_MS = 3 * 60 * 60 * 1000;
/** Délai par défaut, après la relève, pour que le bon numéro soit confirmé (réglable). */
export const DELAI_ALERTE_DEFAUT_MIN = 60;

export type AlerteRelais = { type: "non-confirme" | "silencieux"; message: string };

/** Minutes écoulées depuis la dernière relève, en heure de Paris. */
export function minutesDepuisReleve(maintenant: Date, releve: string): number {
  const enMinutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  return (enMinutes(momentParis(maintenant).heure) - enMinutes(releve) + 1440) % 1440;
}

/**
 * Alerte prioritaire d'un relais réglé : le bon numéro n'est toujours pas confirmé, depuis la dernière relève,
 * `delaiMin` après celle-ci (une simple lecture du numéro ne vaut pas confirmation), ou le
 * téléphone n'a plus donné signe de vie depuis plus de 3 heures. Sans technicien désigné avec un numéro, aucune
 * confirmation n'est attendue.
 */
export function alerteRelais(e: { configure: boolean; releve: string; delaiMin: number; attendu: { nom: string; telephone: string }; confirme: string | null; confirmeLe: string | null; dernierContact: string | null }, maintenant: Date = new Date()): AlerteRelais | null {
  if (!e.configure) return null;
  const ecoulees = minutesDepuisReleve(maintenant, e.releve);
  const debutGarde = Math.floor(maintenant.getTime() / 60_000) * 60_000 - ecoulees * 60_000;
  const confirmeCetteGarde = e.confirmeLe !== null && new Date(e.confirmeLe).getTime() >= debutGarde && memeTelephone(e.confirme, e.attendu.telephone);
  if (e.attendu.telephone && ecoulees >= e.delaiMin && !confirmeCetteGarde)
    return { type: "non-confirme", message: `Relais non confirmé : le renvoi vers ${e.attendu.nom || "le technicien d'astreinte"} (${telephoneLisible(e.attendu.telephone)}) n'est pas confirmé par le téléphone relais.` };
  const contact = e.dernierContact ? new Date(e.dernierContact).getTime() : Number.NaN;
  if (!Number.isNaN(contact) && maintenant.getTime() - contact > DELAI_SILENCE_MS)
    return { type: "silencieux", message: `Le téléphone relais ne répond plus depuis ${Math.floor((maintenant.getTime() - contact) / 3_600_000)} h. Vérifiez qu'il est allumé, chargé et connecté.` };
  return null;
}

/** Depuis quand les appels vont à ce numéro : la plus ancienne confirmation de la série en cours (journal du plus récent au plus ancien). */
export function renvoiDepuis(journal: readonly { recuLe: string; origine: string; statut: number; telephone: string | null }[], numero: string | null): string | null {
  let depuis: string | null = null;
  for (const l of journal) {
    if (l.origine !== "confirmation" || l.statut !== 200) continue;
    if (!memeTelephone(l.telephone, numero)) break;
    depuis = l.recuLe;
  }
  return depuis;
}
