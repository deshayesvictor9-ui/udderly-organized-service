// Compte connecté lu SUR L'APPAREIL, sans appel réseau : une coupure ou un réseau faible ne déconnecte jamais.
// Les données restent protégées par la base, qui vérifie le jeton à chaque requête.
import { supabase } from "@/integrations/supabase/client";

import { fermerCompteHorsLigne } from "./cache-hors-ligne";
import { bornerFetch, bornerAttente } from "./reseau-borne";

let prepare = false;
/** The generated client stays unchanged; bound its existing SDK transports once on the device. */
export function preparerReseauSession() {
  if (prepare || typeof window === "undefined") return;
  prepare = true;
  const client = supabase as unknown as { auth: { fetch: typeof fetch }; rest: { fetch: typeof fetch } };
  if (client.auth.fetch) client.auth.fetch = bornerFetch(client.auth.fetch);
  if (client.rest.fetch) client.rest.fetch = bornerFetch(client.rest.fetch);
  const rafraichir = () => { if (navigator.onLine) void bornerAttente(supabase.auth.getSession()).catch(() => undefined); };
  window.addEventListener("online", rafraichir);
  rafraichir();
}

export type CompteLocal = { id: string; email: string };

/** Lecture tolérante de la session gardée par Supabase (la forme a varié selon les versions). */
export function compteDepuisSession(brut: string | null): CompteLocal | null {
  try {
    const lu: unknown = brut ? JSON.parse(brut) : null;
    if (typeof lu !== "object" || lu === null) return null;
    const session = "currentSession" in lu && typeof lu.currentSession === "object" && lu.currentSession !== null ? lu.currentSession : lu;
    if (!("refresh_token" in session) || typeof session.refresh_token !== "string" || !session.refresh_token) return null;
    const user = "user" in session ? session.user : null;
    if (typeof user !== "object" || user === null || !("id" in user) || typeof user.id !== "string" || !user.id) return null;
    return { id: user.id, email: "email" in user && typeof user.email === "string" ? user.email : "" };
  } catch {
    return null;
  }
}

/**
 * Compte connecté sur cet appareil, ou null s'il n'y a aucune session. Jeton expiré et réseau coupé : Supabase ne
 * peut pas le renouveler mais garde la session ; elle est alors relue telle quelle. Une session refusée par le
 * serveur (compte supprimé, déconnexion ailleurs) est effacée par Supabase : il n'y a alors plus rien à relire.
 */
export async function compteSurAppareil(): Promise<CompteLocal | null> {
  preparerReseauSession();
  try {
    const cle = (supabase.auth as unknown as { storageKey?: string }).storageKey;
    const stockage = (supabase.auth as unknown as { storage?: { getItem: (k: string) => string | null | Promise<string | null> } }).storage;
    if (!cle || !stockage) return null;
    const local = typeof window !== "undefined" ? compteDepuisSession(window.localStorage.getItem(cle)) : null;
    if (local) return local;
    return compteDepuisSession(await bornerAttente(Promise.resolve(stockage.getItem(cle))));
  } catch {
    return null;
  }
}

export const DELAI_DECONNEXION_MS = 4_000;

/**
 * Ferme la session de CET appareil seulement (les autres appareils de la personne restent connectés), réseau ou pas :
 * hors ligne, ou si le serveur ne répond pas, la session est retirée de l'appareil sans l'attendre.
 */
export async function fermerSessionLocale(delai = DELAI_DECONNEXION_MS): Promise<void> {
  const auth = supabase.auth as unknown as { _removeSession?: () => Promise<void>; storageKey?: string; storage?: { removeItem: (k: string) => void | Promise<void> } };
  const enLigne = typeof navigator === "undefined" || navigator.onLine;
  const compte = await compteSurAppareil();
  if (compte) await fermerCompteHorsLigne(compte.id);
  if (enLigne) await bornerAttente(Promise.resolve().then(() => supabase.auth.signOut({ scope: "local" })), delai).catch(() => undefined);
  if (enLigne && !(await compteSurAppareil())) return;
  try {
    // Retrait par la bibliothèque : l'application est prévenue et un renouvellement en cours ne recrée pas la session.
    if (auth._removeSession) await bornerAttente(auth._removeSession(), delai);
  } catch {
    // Le retrait direct ci-dessous reste possible.
  }
  try {
    const cle = auth.storageKey;
    if (!cle) return;
    window.localStorage.removeItem(cle);
    if (auth.storage) await bornerAttente(Promise.resolve(auth.storage.removeItem(cle)), delai);
  } catch {
    // Stockage indisponible : la session disparaît avec l'onglet.
  }
}
