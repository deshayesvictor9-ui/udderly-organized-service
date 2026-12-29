// Notifications push dans le navigateur : service worker dédié (/sw.js), abonnement de l'appareil et son état.
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useState } from "react";
import { configPush, desinscrirePush, inscrirePush, testerPush, type ResultatPush } from "./push.functions";
import { AIDE_IPHONE, octetsBase64Url } from "./push-regles";

export function pushSupporte(): boolean {
  return typeof window !== "undefined" && typeof Notification !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
}

/** iPhone / iPad ouvert dans Safari : les notifications n'existent qu'une fois l'application ajoutée à l'écran d'accueil. */
export function iphoneHorsEcranAccueil(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const installe = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return apple && !installe;
}

/** Clé publique VAPID fournie à la construction de l'application, si elle l'a été. */
function cleLocale(): string | null {
  const cle: unknown = import.meta.env["VITE_VAPID_PUBLIC_KEY"];
  return typeof cle === "string" && cle.trim() ? cle.trim() : null;
}

/**
 * Enregistre /sw.js (notifications et ouverture sans réseau, voir `service-worker.ts`). Il n'est jamais lu depuis le
 * cache du navigateur, et les pages viennent toujours du réseau quand il répond.
 */
export async function enregistrerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupporte()) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  } catch {
    return null;
  }
}

async function enregistrementPret(): Promise<ServiceWorkerRegistration> {
  await enregistrerServiceWorker();
  const attente = new Promise<never>((_, refus) => setTimeout(() => refus(new Error("service_worker")), 10_000));
  return Promise.race([navigator.serviceWorker.ready, attente]);
}

const memeCle = (a: ArrayBuffer | null, b: Uint8Array) => {
  if (!a) return false;
  const octets = new Uint8Array(a);
  return octets.length === b.length && octets.every((o, i) => o === b[i]);
};

/** Abonnement de l'appareil : celui qui existe (s'il correspond à la clé actuelle), sinon un nouveau. */
async function abonner(cle: string, forcer: boolean): Promise<PushSubscription> {
  const enregistrement = await enregistrementPret();
  const octets = octetsBase64Url(cle);
  const existant = await enregistrement.pushManager.getSubscription();
  if (existant && !forcer && memeCle(existant.options.applicationServerKey, octets)) return existant;
  if (existant) await existant.unsubscribe().catch(() => false);
  return enregistrement.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets });
}

async function abonnementActuel(): Promise<PushSubscription | null> {
  if (!pushSupporte()) return null;
  const enregistrement = await navigator.serviceWorker.getRegistration("/");
  return (await enregistrement?.pushManager.getSubscription()) ?? null;
}

const CLE_CONFIRMATION = "laits-track-push-confirme";
const VALIDITE_CONFIRMATION = 24 * 60 * 60_000;

/** Un abonnement navigateur seul ne prouve pas qu'il est enregistré pour ce compte côté serveur. */
export function inscriptionPushConfirmee(brut: string | null, userId: string, endpoint: string, maintenant = Date.now()): boolean {
  try {
    const r: unknown = brut ? JSON.parse(brut) : null;
    return typeof r === "object" && r !== null && "userId" in r && r.userId === userId &&
      "endpoint" in r && r.endpoint === endpoint && "date" in r && typeof r.date === "number" &&
      maintenant >= r.date && maintenant - r.date < VALIDITE_CONFIRMATION;
  } catch { return false; }
}

function confirmerInscription(userId: string, endpoint: string): void {
  try { localStorage.setItem(CLE_CONFIRMATION, JSON.stringify({ userId, endpoint, date: Date.now() })); } catch { /* Sans stockage, réinscrire reste sûr. */ }
}

/** À la déconnexion : retire l'appareil du compte, puis résilie l'abonnement. Ne lève jamais d'erreur. */
export async function desinscrireAppareil(retirer: (endpoint: string) => Promise<unknown>): Promise<void> {
  try { localStorage.removeItem(CLE_CONFIRMATION); } catch { /* Stockage indisponible. */ }
  try {
    const abonnement = await abonnementActuel();
    if (!abonnement) return;
    await retirer(abonnement.endpoint).catch(() => undefined);
    await abonnement.unsubscribe().catch(() => false);
  } catch {
    // Sans réponse du navigateur, l'abonnement mort sera retiré au prochain envoi refusé.
  }
}

export type AppareilPush = {
  /** Cet appareil est enregistré sur le serveur pour ce compte. */
  inscrit: boolean;
  /** Abonne l'appareil (permission déjà accordée) et l'enregistre ; `forcer` repart d'un abonnement neuf. */
  inscrire: (forcer: boolean) => Promise<ResultatPush>;
  /** Demande au serveur une vraie notification dans 5 secondes. */
  tester: () => Promise<ResultatPush>;
};

/** Inscription automatique dès que les notifications sont autorisées, et actions manuelles des Paramètres. */
export function useAppareilPush(userId: string, actif = true): AppareilPush {
  const retirer = useServerFn(desinscrirePush);
  const config = useServerFn(configPush);
  const inscrireServeur = useServerFn(inscrirePush);
  const testerServeur = useServerFn(testerPush);
  const [inscrit, setInscrit] = useState(false);

  const inscrire = useCallback(
    async (forcer: boolean): Promise<ResultatPush> => {
      const echec = (erreur: string): ResultatPush => {
        setInscrit(false);
        return { ok: false, erreur };
      };
      if (!pushSupporte()) return echec(iphoneHorsEcranAccueil() ? AIDE_IPHONE : "Ce navigateur ne propose pas les notifications push.");
      if (Notification.permission !== "granted") return echec("Les notifications ne sont pas autorisées sur cet appareil.");
      try {
        let cle = cleLocale();
        if (!cle) {
          const reglage = await config();
          if (reglage.erreur) return echec(reglage.erreur);
          cle = reglage.cle;
        }
        if (!cle) return echec("Les clés de notification ne sont pas encore configurées sur le serveur.");
        const json = (await abonner(cle, forcer)).toJSON();
        const p256dh = json.keys?.["p256dh"];
        const auth = json.keys?.["auth"];
        if (!json.endpoint || !p256dh || !auth) return echec("Le navigateur n'a pas fourni d'abonnement complet. Réessayez.");
        const r = await inscrireServeur({ data: { endpoint: json.endpoint, p256dh, auth, userAgent: navigator.userAgent.slice(0, 400) } });
        if (r.ok) confirmerInscription(userId, json.endpoint);
        setInscrit(r.ok);
        return r;
      } catch {
        return echec("L'inscription de cet appareil a échoué. Vérifiez le réseau et réessayez.");
      }
    },
    [config, inscrireServeur, userId],
  );

  useEffect(() => {
    let annule = false;
    setInscrit(false);
    // Notifications coupées dans Paramètres : l'appareil est retiré du compte, plus rien ne lui est envoyé.
    if (!actif) {
      void desinscrireAppareil((endpoint) => retirer({ data: { endpoint } }));
      return;
    }
    void enregistrerServiceWorker().then(async () => {
      if (!pushSupporte() || Notification.permission !== "granted" || annule) return;
      try {
        const abonnement = await abonnementActuel();
        const cle = cleLocale();
        if (abonnement && (!cle || memeCle(abonnement.options.applicationServerKey, octetsBase64Url(cle))) &&
          inscriptionPushConfirmee(localStorage.getItem(CLE_CONFIRMATION), userId, abonnement.endpoint)) {
          if (!annule) setInscrit(true);
          return;
        }
      } catch { /* Réinscrire si l'abonnement ou le reçu ne peut pas être lu. */ }
      if (!annule) void inscrire(false);
    });
    return () => { annule = true; };
  }, [userId, inscrire, actif, retirer]);

  const tester = useCallback(async (): Promise<ResultatPush> => {
    try {
      const abonnement = await abonnementActuel();
      if (!abonnement) return { ok: false, erreur: "Cet appareil n'est pas inscrit. Appuyez d'abord sur « Activer / Réinscrire cet appareil »." };
      return await testerServeur({ data: { endpoint: abonnement.endpoint } });
    } catch {
      return { ok: false, erreur: "La notification n'a pas pu partir. Réessayez dans un instant." };
    }
  }, [testerServeur]);

  return { inscrit, inscrire, tester };
}

/** Pour la déconnexion : retire cet appareil du compte avant de fermer la session. */
export function useDesinscriptionPush(): () => Promise<void> {
  const retirer = useServerFn(desinscrirePush);
  return useCallback(async () => {
    const limite = new Promise<void>((fin) => setTimeout(fin, 4000));
    await Promise.race([desinscrireAppareil((endpoint) => retirer({ data: { endpoint } })), limite]);
  }, [retirer]);
}
