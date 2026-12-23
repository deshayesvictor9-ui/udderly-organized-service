// Lait's Track — notifications push de la messagerie, et rien d'autre.
// Ce fichier ne met rien en cache et n'intercepte aucune requête (pas d'écouteur « fetch ») :
// il ne peut donc jamais servir une ancienne version de l'application.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const ICONE = "/icon-192.png";

/** Seuls les chemins de l'application sont acceptés comme destination d'une notification. */
function chemin(url) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : "/messages";
}

/** Vrai si cette fenêtre affiche déjà la page visée par la notification. */
function memePage(adresse, url) {
  try {
    const a = new URL(adresse);
    return a.pathname + a.search === url;
  } catch {
    return false;
  }
}

/** Les appareils Apple exigent une notification visible pour chaque message push reçu. */
function appareilApple() {
  const ua = self.navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && !/Chrome|Chromium|Edg|Firefox/.test(ua));
}

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  if (typeof d !== "object" || d === null) d = {};
  const title = typeof d.title === "string" && d.title ? d.title : "Lait's Track";
  const body = typeof d.body === "string" ? d.body : "";
  const tag = typeof d.tag === "string" && d.tag ? d.tag : "laits-track";
  const url = chemin(d.url);
  const force = d.force === true;
  // Essai depuis les Paramètres : l'attente se fait ici, sur le téléphone, pour laisser le temps de verrouiller l'écran.
  const delai = typeof d.delai === "number" && d.delai > 0 ? Math.min(d.delai, 10000) : 0;
  event.waitUntil(
    (async () => {
      if (delai) await new Promise((fin) => setTimeout(fin, delai));
      const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const devant = fenetres.filter((f) => f.focused && f.visibilityState === "visible");
      // Seule exception : la conversation concernée est déjà à l'écran, le message s'y affiche directement.
      if (!force && !appareilApple() && devant.some((f) => memePage(f.url, url))) return;
      // Application à l'écran : elle sonne et vibre elle-même (réglage « Son des messages »), la notification reste muette pour ne pas doubler.
      const muette = !force && devant.length > 0;
      await self.registration.showNotification(title, {
        body,
        icon: ICONE,
        badge: ICONE,
        tag,
        renotify: true,
        silent: muette,
        ...(muette ? {} : { vibrate: [200, 100, 200] }),
        data: { url },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = chemin(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const fenetre of fenetres) {
        try {
          const active = await fenetre.focus();
          // L'application ouverte change de page elle-même, sans rechargement.
          (active || fenetre).postMessage({ type: "laits-track:ouvrir", url });
          return;
        } catch {
          // Fenêtre impossible à ramener au premier plan : on essaie la suivante.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
