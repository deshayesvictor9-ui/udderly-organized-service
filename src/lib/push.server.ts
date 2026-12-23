// Notifications push côté serveur : abonnements des appareils et envoi (protocole Web Push, clés VAPID).
// Les comptes n'ont aucun accès direct à `push_subscriptions` : tout passe par ici, pour le compte de l'appelant seulement.
import { buildPushPayload, type VapidKeys } from "@block65/webcrypto-web-push";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { endpointPushAccepte, type ChargePush } from "./push-regles";

export type AbonnementPush = { endpoint: string; p256dh: string; auth: string; userAgent: string | null };
type Ligne = { id: string; endpoint: string; p256dh: string; auth: string };
type Issue = "ok" | "expire" | "echec";

/** Clé publique donnée aux appareils pour s'abonner ; null tant qu'elle n'est pas configurée. */
export function clePubliquePush(): string | null {
  // Le nom « VITE_… » est réservé dans les secrets du projet : la clé publique est enregistrée sous VAPID_PUBLIC_KEY.
  return (process.env["VAPID_PUBLIC_KEY"] ?? process.env["VITE_VAPID_PUBLIC_KEY"])?.trim().replace(/=+$/, "") || null;
}

/** Les trois réglages VAPID ; s'il en manque un, on le journalise (sans jamais afficher de valeur) et rien n'est envoyé. */
function clesVapid(): VapidKeys | null {
  const subject = process.env["VAPID_SUBJECT"]?.trim();
  const publicKey = clePubliquePush();
  const privateKey = process.env["VAPID_PRIVATE_KEY"]?.trim().replace(/=+$/, "");
  const manquantes = [...(subject ? [] : ["VAPID_SUBJECT"]), ...(publicKey ? [] : ["VAPID_PUBLIC_KEY"]), ...(privateKey ? [] : ["VAPID_PRIVATE_KEY"])];
  if (!subject || !publicKey || !privateKey) {
    console.error("push: réglages manquants, aucune notification envoyée :", manquantes.join(", "));
    return null;
  }
  return { subject, publicKey, privateKey };
}

export const pushConfigure = (): boolean => clesVapid() !== null;

async function envoyerA(ligne: Ligne, charge: ChargePush, cles: VapidKeys): Promise<Issue> {
  if (!endpointPushAccepte(ligne.endpoint)) return "echec";
  try {
    const requete = await buildPushPayload(
      { data: charge, options: { ttl: 24 * 3600, urgency: "high" } },
      { endpoint: ligne.endpoint, expirationTime: null, keys: { auth: ligne.auth, p256dh: ligne.p256dh } },
      cles,
    );
    const entetes = new Headers(requete.headers);
    entetes.delete("content-length");
    const res = await fetch(ligne.endpoint, { method: "POST", headers: entetes, body: requete.body, signal: AbortSignal.timeout(8000) });
    await res.body?.cancel().catch(() => undefined);
    // Abonnement expiré ou application désinstallée.
    if (res.status === 404 || res.status === 410) return "expire";
    if (!res.ok) {
      console.error("push (envoi): statut", res.status);
      return "echec";
    }
    return "ok";
  } catch (e) {
    console.error("push (envoi):", e instanceof Error ? e.message : e);
    return "echec";
  }
}

/** Envoi à plusieurs appareils, six à la fois au plus ; les abonnements morts sont retirés de la base. */
async function envoyerAuxLignes(lignes: Ligne[], charge: ChargePush, cles: VapidKeys): Promise<Issue[]> {
  const issues: Issue[] = [];
  for (let i = 0; i < lignes.length; i += 6) {
    const lot = await Promise.allSettled(lignes.slice(i, i + 6).map((l) => envoyerA(l, charge, cles)));
    issues.push(...lot.map((r) => (r.status === "fulfilled" ? r.value : "echec")));
  }
  const morts = lignes.filter((_, i) => issues[i] === "expire").map((l) => l.id);
  if (morts.length) {
    const menage = await supabaseAdmin.from("push_subscriptions").delete().in("id", morts);
    if (menage.error) console.error("push (ménage):", menage.error.message);
  }
  return issues;
}

/** Notification à tous les appareils de ces comptes. Ne lève jamais d'erreur : un échec ne bloque pas le message. */
export async function envoyerPush(userIds: string[], charge: ChargePush): Promise<void> {
  try {
    if (userIds.length === 0) return;
    const cles = clesVapid();
    if (!cles) return;
    const lignes = await supabaseAdmin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds).limit(600);
    if (lignes.error) {
      console.error("push (abonnements):", lignes.error.message);
      return;
    }
    await envoyerAuxLignes(lignes.data, charge, cles);
  } catch (e) {
    console.error("push:", e instanceof Error ? e.message : e);
  }
}

/** Inscrit (ou rafraîchit) cet appareil pour ce compte ; un appareil n'appartient qu'à un compte à la fois. */
export async function enregistrerAbonnement(userId: string, concessionId: string, a: AbonnementPush): Promise<boolean> {
  const ligne = { user_id: userId, concession_id: concessionId, endpoint: a.endpoint, p256dh: a.p256dh, auth: a.auth, user_agent: a.userAgent, updated_at: new Date().toISOString() };
  const res = await supabaseAdmin.from("push_subscriptions").upsert(ligne, { onConflict: "user_id,endpoint" });
  if (res.error) {
    console.error("push (inscription):", res.error.message);
    return false;
  }
  // Un collègue s'était connecté sur ce même appareil : il ne doit plus y recevoir ses messages.
  const autres = await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", a.endpoint).neq("user_id", userId);
  if (autres.error) console.error("push (ancien compte):", autres.error.message);
  return true;
}

export async function retirerAbonnement(userId: string, endpoint: string): Promise<boolean> {
  const res = await supabaseAdmin.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
  if (res.error) console.error("push (retrait):", res.error.message);
  return !res.error;
}

export type IssueTest = "ok" | "non-configure" | "non-inscrit" | "expire" | "echec";

/**
 * Vraie notification vers cet appareil seulement. Elle part tout de suite : c'est le téléphone qui attend `delaiMs` avant de
 * l'afficher, pour que fermer l'application juste après l'appui ne puisse plus annuler l'essai.
 */
export async function testerAbonnement(userId: string, endpoint: string, delaiMs: number): Promise<IssueTest> {
  const cles = clesVapid();
  if (!cles) return "non-configure";
  const ligne = await supabaseAdmin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId).eq("endpoint", endpoint).maybeSingle();
  if (ligne.error) {
    console.error("push (test):", ligne.error.message);
    return "echec";
  }
  if (!ligne.data) return "non-inscrit";
  const charge: ChargePush = { title: "Lait's Track", body: "Notification de test : cet appareil reçoit bien les messages, même application fermée.", url: "/messages", tag: "laits-track-test", force: true, delai: delaiMs };
  const [issue] = await envoyerAuxLignes([ligne.data], charge, cles);
  return issue ?? "echec";
}
