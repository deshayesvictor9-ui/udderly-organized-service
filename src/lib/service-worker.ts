// Ouverture sans réseau : enregistrement de /sw.js (le même fichier que les notifications) et préparation des écrans.

/** Noms partagés avec `public/sw.js`. */
export const CACHE_COQUILLE = "laits-coquille-v1";
export const CLE_COQUILLE = "/__app_shell__";
export const CLE_ANCIENNE = "/__app_shell_ancienne__";
export const MESSAGE_PREPARER = "laits-track:preparer";

/** Aperçus Lovable : un cache y servirait une ancienne version du travail en cours. Même règle dans `public/sw.js`. */
export function hoteApercu(hote: string): boolean {
  const h = hote.toLowerCase();
  return (
    (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--/.test(h) && /\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h)) ||
    /^project--.+-dev\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h) ||
    /(?:^|\.)(?:lovableproject\.com|lovableproject-dev\.com|beta\.lovable\.dev)$/.test(h)
  );
}

export const horsLigneAutorise = (o: { production: boolean; dansCadre: boolean; hote: string }): boolean => o.production && !o.dansCadre && !hoteApercu(o.hote);

/** Au démarrage de l'espace connecté. Ne lève jamais d'erreur. */
export async function demarrerServiceWorker(production: boolean = import.meta.env.PROD): Promise<() => void> {
  const rien = () => {};
  try {
    if (!("serviceWorker" in navigator)) return rien;
    // Porte de sortie (« ?sw=off ») : retire le mode hors ligne de cet appareil.
    if (new URLSearchParams(window.location.search).get("sw") === "off") {
      await (await navigator.serviceWorker.getRegistration("/"))?.unregister();
      await caches.delete(CACHE_COQUILLE);
      return rien;
    }
    if (!horsLigneAutorise({ production, dansCadre: window.self !== window.top, hote: window.location.hostname })) return rien;
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    const preparer = () => void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: MESSAGE_PREPARER }));
    preparer();
    // Une préparation interrompue par une coupure reprend au retour du réseau.
    window.addEventListener("online", preparer);
    return () => window.removeEventListener("online", preparer);
  } catch {
    return rien;
  }
}

/**
 * Avant de recharger pour une mise à jour : la page gardée n'est plus servie quand le réseau est seulement lent.
 * Elle reste en secours pour une coupure totale, jusqu'à ce que la nouvelle soit prête.
 */
export async function perimerCoquille(): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(CACHE_COQUILLE);
    const gardee = await cache.match(CLE_COQUILLE);
    if (!gardee) return;
    await cache.put(CLE_ANCIENNE, gardee);
    await cache.delete(CLE_COQUILLE);
  } catch {
    // Stockage indisponible : le réseau reste prioritaire à chaque ouverture.
  }
}
