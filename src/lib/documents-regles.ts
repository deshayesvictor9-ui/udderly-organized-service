// Onglet Documents : règles pures (dossier de la concession, arborescence, recherche, raccourcis).
import { sansAccents } from "./traite";

export type FichierDocument = { /** Clé complète dans le stockage. */ cle: string; /** Chemin à partir du dossier de la concession. */ chemin: string; nom: string; taille: number; date: string | null; etag?: string };
export type DossierDocument = { chemin: string; nom: string; /** Fichiers contenus, sous-dossiers compris. */ fichiers: number };
export type LienDocument = { id: string; titre: string; categorie: string; url: string };

export const PREFIXE_MAX = 200;
export const CLE_MAX = 1024;
export const TITRE_MAX = 120;
export const CATEGORIE_MAX = 60;
export const URL_MAX = 2000;

/** Mémos remplacés par R2 ; la fiche de recherche de pannes/lavage Classic reste conservée. */
export function docTechniqueObsolete(titre: string): boolean {
  return ["memo classic", "memo v300", "v300 memo", "classic"].includes(sansAccents(titre).trim());
}

// Caractères de contrôle, barre oblique inversée et « .. » ou « / » déguisés en %xx.
const INTERDIT = /[\u0000-\u001f\u007f\\]|%2e%2e|%2f|%5c/i;
const segmentsSains = (chemin: string) => chemin.split("/").every((s) => s !== "" && s !== "." && s !== "..");

/** « duval-services » ou « /duval-services/ » → « duval-services/ » ; null : vide ou dangereux (jamais tout le stockage). */
export function normaliserPrefixe(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  const coeur = brut.trim().replace(/^\/+|\/+$/g, "");
  if (!coeur || coeur.length >= PREFIXE_MAX || INTERDIT.test(coeur) || !segmentsSains(coeur)) return null;
  return `${coeur}/`;
}

/** La clé désigne-t-elle un fichier situé DANS le dossier de la concession ? Au moindre doute : non. */
export function cleAutorisee(cle: string, prefixe: string | null): boolean {
  const racine = normaliserPrefixe(prefixe);
  if (!racine || racine !== prefixe) return false;
  if (cle.length > CLE_MAX || cle.length <= racine.length || !cle.startsWith(racine)) return false;
  return !INTERDIT.test(cle) && segmentsSains(cle);
}

const comparer = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });

/** Sous-dossiers et fichiers directement dans `dossier` (« » : la racine), reconstruits à partir des chemins. */
export function contenuDossier(fichiers: readonly FichierDocument[], dossiersVides: readonly string[], dossier: string): { dossiers: DossierDocument[]; fichiers: FichierDocument[] } {
  const base = dossier ? `${dossier}/` : "";
  const dossiers = new Map<string, number>();
  const directs: FichierDocument[] = [];
  for (const f of fichiers) {
    if (!f.chemin.startsWith(base)) continue;
    const reste = f.chemin.slice(base.length);
    const coupe = reste.indexOf("/");
    if (coupe < 0) directs.push(f);
    else dossiers.set(reste.slice(0, coupe), (dossiers.get(reste.slice(0, coupe)) ?? 0) + 1);
  }
  for (const vide of dossiersVides) {
    if (!vide.startsWith(base) || vide === dossier) continue;
    const nom = vide.slice(base.length).split("/")[0];
    if (nom && !dossiers.has(nom)) dossiers.set(nom, 0);
  }
  return {
    dossiers: [...dossiers].map(([nom, nombre]) => ({ nom, chemin: base + nom, fichiers: nombre })).sort((a, b) => comparer(a.nom, b.nom)),
    fichiers: directs.sort((a, b) => comparer(a.nom, b.nom)),
  };
}

/** Fil d'Ariane sous « Documents ». */
export function filAriane(dossier: string): { nom: string; chemin: string }[] {
  const parties = dossier.split("/").filter(Boolean);
  return parties.map((nom, i) => ({ nom, chemin: parties.slice(0, i + 1).join("/") }));
}

const lisible = (s: string) => sansAccents(s).replace(/[_\-/.]+/g, " ");

/** Tous les dossiers à la fois, sans tenir compte des accents ni de la casse : chaque mot doit être dans le chemin. */
export function rechercherDocuments(fichiers: readonly FichierDocument[], recherche: string): FichierDocument[] {
  const mots = lisible(recherche).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return [];
  return fichiers.filter((f) => mots.every((m) => lisible(f.chemin).includes(m))).sort((a, b) => comparer(a.chemin, b.chemin));
}

export function formatTaille(octets: number): string {
  if (octets < 1024) return `${octets} o`;
  const [valeur, unite] = octets < 1024 ** 2 ? [octets / 1024, "Ko"] : octets < 1024 ** 3 ? [octets / 1024 ** 2, "Mo"] : [octets / 1024 ** 3, "Go"];
  return `${valeur.toLocaleString("fr-FR", { maximumFractionDigits: valeur < 10 ? 1 : 0 })} ${unite}`;
}

const MIMES: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", txt: "text/plain; charset=utf-8" };

/** Type que le navigateur sait afficher lui-même ; null : le fichier se télécharge. */
export function typeAffichable(nom: string): string | null {
  return MIMES[nom.slice(nom.lastIndexOf(".") + 1).toLowerCase()] ?? null;
}

/** En-tête `Content-Disposition` du lien temporaire : affichage dans le navigateur ou téléchargement sous le bon nom. */
export function disposition(nom: string, telecharger: boolean): string {
  const simple = sansAccents(nom).replace(/[^a-z0-9 ._()-]/g, "_") || "document";
  const complet = encodeURIComponent(nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${telecharger ? "attachment" : "inline"}; filename="${simple}"; filename*=UTF-8''${complet}`;
}

/** Adresse d'un raccourci : https uniquement (« delaval.sharepoint.com/... » est complétée) ; null si inutilisable. */
export function adresseLien(brut: string): string | null {
  const texte = brut.trim();
  if (!texte || texte.length > URL_MAX || /\s/.test(texte)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(texte) ? texte : `https://${texte}`);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return null;
    return url.href.length <= URL_MAX ? url.href : null;
  } catch {
    return null;
  }
}

/** Raccourcis rangés par catégorie ; ceux sans catégorie à la fin. */
export function grouperLiens(liens: readonly LienDocument[]): { categorie: string; liens: LienDocument[] }[] {
  const groupes = new Map<string, LienDocument[]>();
  for (const l of liens) groupes.set(l.categorie, [...(groupes.get(l.categorie) ?? []), l]);
  return [...groupes]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : comparer(a, b)))
    .map(([categorie, l]) => ({ categorie, liens: l.sort((a, b) => comparer(a.titre, b.titre)) }));
}
