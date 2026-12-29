// Socle terrain gardé sur l'appareil (IndexedDB), cloisonné par compte, pour rouvrir l'application sans réseau.
// Ni le catalogue ni les PDF. Tout échec de stockage est silencieux : l'application marche alors comme sans cache.
import type { Equipement, Ferme, Intervention, Membre, Profil, Rappel } from "./traite";

export type Socle = {
  profil: Profil;
  fermes: Ferme[];
  equipements: Equipement[];
  interventions: Intervention[];
  rappels: Rappel[];
  equipe: Membre[];
};
export type NomSocle = keyof Socle;
export const NOMS_SOCLE: readonly NomSocle[] = ["profil", "fermes", "equipements", "interventions", "rappels", "equipe"];

const BASE = "laitsfix-hors-ligne";
const MAGASIN = "socle";

/** Comptes déconnectés : une écriture encore en route ne doit pas recréer leurs données. */
const fermes = new Set<string>();

const cle = (userId: string, nom: NomSocle) => `${userId}:${nom}`;

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const demande = indexedDB.open(BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore(MAGASIN);
    demande.onsuccess = () => resolve(demande.result);
    demande.onerror = () => reject(demande.error);
  });
}

async function operer<T>(mode: IDBTransactionMode, action: (magasin: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const base = await ouvrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const requete = action(base.transaction(MAGASIN, mode).objectStore(MAGASIN));
      requete.onsuccess = () => resolve(requete.result);
      requete.onerror = () => reject(requete.error);
    });
  } finally {
    base.close();
  }
}

export async function garderHorsLigne<N extends NomSocle>(userId: string, nom: N, valeur: Socle[N]): Promise<void> {
  try {
    // Vérifié une fois la base ouverte : la déconnexion a pu passer entre-temps.
    await operer<unknown>("readwrite", (m) => (fermes.has(userId) ? m.get(cle(userId, nom)) : (m.put(valeur, cle(userId, nom)) as IDBRequest<unknown>)));
  } catch {
    // Stockage indisponible ou plein.
  }
}

export async function lireHorsLigne(userId: string): Promise<Partial<Socle>> {
  const socle: Record<string, unknown> = {};
  try {
    for (const nom of NOMS_SOCLE) {
      const lu = await operer<unknown>("readonly", (m) => m.get(cle(userId, nom)));
      if (nom === "profil" ? typeof lu === "object" && lu !== null && (lu as Profil).id === userId : Array.isArray(lu)) socle[nom] = lu;
    }
  } catch {
    return {};
  }
  return socle as Partial<Socle>;
}

/** Retire les données d'un compte (accès suspendu, consultation d'une autre concession…). */
export async function effacerHorsLigne(userId: string): Promise<void> {
  try {
    for (const nom of NOMS_SOCLE) await operer("readwrite", (m) => m.delete(cle(userId, nom)));
  } catch {
    // Stockage indisponible : il n'y avait rien à retirer.
  }
}

/** Déconnexion ou changement de personne : plus rien ne s'écrit pour ce compte, et ses données partent. */
export function fermerCompteHorsLigne(userId: string): Promise<void> {
  fermes.add(userId);
  return effacerHorsLigne(userId);
}

export function ouvrirCompteHorsLigne(userId: string): void {
  fermes.delete(userId);
}
