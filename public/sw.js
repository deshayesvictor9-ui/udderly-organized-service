// Lait's Track — notifications push de la messagerie, et ouverture de l'application sans réseau (en bas du fichier).
// Les pages viennent toujours du réseau quand il répond : la copie gardée ne sert que s'il manque ou traîne.

const CACHE_STATIQUE = "laits-statique-v1";
const CACHE_COQUILLE = "laits-coquille-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      // Seuls les anciens caches de l'application sont purgés.
      const noms = await self.caches.keys();
      await Promise.all(noms.filter((n) => n.startsWith("laits-") && n !== CACHE_STATIQUE && n !== CACHE_COQUILLE).map((n) => self.caches.delete(n)));
      await self.clients.claim();
    })(),
  ),
);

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

// ---------------------------------------------------------------------------
// Ouverture sans réseau
// ---------------------------------------------------------------------------

const CLE_COQUILLE = "/__app_shell__";
const CLE_ANCIENNE = "/__app_shell_ancienne__";
const CLE_LISTE = "/__liste_statique__";
const DELAI_PAGE_MS = 4000;

/** Premier segment des écrans connectés (tenu à jour par un test : voir src/test/sw.test.ts). */
const ECRANS = [
  "", "a-faire", "a-redonner", "agenda", "assistant", "astreinte", "chronologie", "compresseurs", "conseil-performance", "documents",
  "equipements", "fermes", "messages", "optitraite", "parametres", "preventifs", "secretariat", "stats", "stock-camion", "super-admin",
];
/** Petits fichiers hors `/assets/` utiles dès la première ouverture sans réseau. */
const PUBLICS = ["/manifest.webmanifest", "/favicon.svg", "/icon-192.png", "/apple-touch-icon.png"];
/** Fichiers construits cités par la page, les scripts et les styles. */
const REFERENCE = /(?:\/assets\/|assets\/|\.\/)([A-Za-z0-9_.@~+-]+\.(?:js|css|woff2))/g;

/** Aperçus Lovable : aucun cache, même règle que `hoteApercu` dans src/lib/service-worker.ts. */
function apercu(hote) {
  return (
    (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--/.test(hote) && /\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(hote)) ||
    /^project--.+-dev\.(?:lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(hote) ||
    /(?:^|\.)(?:lovableproject\.com|lovableproject-dev\.com|beta\.lovable\.dev)$/.test(hote)
  );
}

const references = (texte) => Array.from(texte.matchAll(REFERENCE), (m) => m[1]);
const estPage = (r) => r.ok && !r.redirected && (r.headers.get("content-type") || "").includes("text/html");

/**
 * Met de côté la page et TOUS les fichiers des écrans, puis seulement ensuite remplace la page gardée : une coupure
 * en cours de route laisse la version précédente entière.
 */
async function garderApplication() {
  const reponse = await fetch("/", { cache: "no-store", credentials: "same-origin" });
  if (!estPage(reponse)) return;
  const entrees = references(await reponse.clone().text());
  // Page sans les fichiers de l'application (portail Wi-Fi, maintenance, développement) : rien n'est remplacé.
  if (entrees.length === 0) return;
  const statique = await self.caches.open(CACHE_STATIQUE);
  const vus = new Set(entrees);
  const file = [...vus];
  while (file.length > 0) {
    await Promise.all(
      file.splice(0, 8).map(async (nom) => {
        const chemin = "/assets/" + nom;
        let fichier = await statique.match(chemin, { ignoreVary: true });
        if (!fichier) {
          fichier = await fetch(chemin);
          // Un nom repéré dans un script sans être un fichier publié : ignoré. La page, elle, doit être complète.
          if (fichier.status === 404 && !entrees.includes(nom)) return;
          if (!fichier.ok) throw new Error(chemin);
          await statique.put(chemin, fichier.clone());
        }
        if (nom.endsWith(".woff2")) return;
        for (const suivant of references(await fichier.text())) {
          if (!vus.has(suivant)) {
            vus.add(suivant);
            file.push(suivant);
          }
        }
      }),
    );
  }
  await Promise.all(PUBLICS.map((chemin) => statique.add(chemin).catch(() => undefined)));
  const coquille = await self.caches.open(CACHE_COQUILLE);
  await coquille.put(CLE_COQUILLE, reponse);
  await coquille.delete(CLE_ANCIENNE);

  // Ménage : on garde les fichiers de cette version et de la précédente (un écran peut encore être ouvert dessus).
  const lue = await statique.match(CLE_LISTE);
  const liste = lue ? await lue.json() : { actuelle: [], precedente: [] };
  const actuelle = [...vus].sort();
  const precedente = String(liste.actuelle) === String(actuelle) ? liste.precedente : liste.actuelle;
  const utiles = new Set([...actuelle, ...precedente].map((nom) => "/assets/" + nom));
  for (const requete of await statique.keys()) {
    const chemin = new URL(requete.url, self.location.origin).pathname;
    if (chemin.startsWith("/assets/") && !utiles.has(chemin)) await statique.delete(requete);
  }
  await statique.put(CLE_LISTE, new Response(JSON.stringify({ actuelle, precedente })));
}

let preparation = null;
/** Une seule préparation à la fois ; un échec (réseau) sera rattrapé à la prochaine ouverture. */
function preparer() {
  preparation = preparation || garderApplication().catch(() => undefined).finally(() => (preparation = null));
  return preparation;
}

async function gardee(cle) {
  return (await self.caches.open(CACHE_COQUILLE)).match(cle, { ignoreVary: true });
}

/** Écran demandé : le réseau d'abord ; la page gardée s'il est absent, en panne ou trop lent. */
async function ecran(event) {
  const reseau = fetch(event.request);
  event.waitUntil(reseau.then((r) => (estPage(r) ? preparer() : undefined)).catch(() => undefined));
  try {
    const premiere = await Promise.race([reseau, new Promise((fin) => setTimeout(fin, DELAI_PAGE_MS, null))]);
    if (premiere && ![502, 503, 504].includes(premiere.status)) return premiere;
    return (await gardee(CLE_COQUILLE)) || (await reseau);
  } catch (e) {
    const secours = (await gardee(CLE_COQUILLE)) || (await gardee(CLE_ANCIENNE));
    if (secours) return secours;
    throw e;
  }
}

/** Fichiers statiques : la copie de l'appareil d'abord. */
async function fichier(event) {
  const cache = await self.caches.open(CACHE_STATIQUE);
  const copie = await cache.match(event.request, { ignoreVary: true });
  if (copie) return copie;
  const reponse = await fetch(event.request);
  if (reponse.ok && !(reponse.headers.get("content-type") || "").includes("text/html")) {
    event.waitUntil(cache.put(event.request, reponse.clone()).catch(() => undefined));
  }
  return reponse;
}

if (!apercu(self.location.hostname)) {
  self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "laits-track:preparer") event.waitUntil(preparer());
  });

  self.addEventListener("fetch", (event) => {
    const requete = event.request;
    if (requete.method !== "GET") return;
    const url = new URL(requete.url);
    // Jamais les autres services (base, documents, mails, IA), la version publiée ni les appels au serveur.
    if (url.origin !== self.location.origin) return;
    if (url.pathname === "/version.json" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_serverFn/")) return;
    if (requete.mode === "navigate") {
      if (ECRANS.includes(url.pathname.split("/")[1] || "") && url.searchParams.get("sw") !== "off") event.respondWith(ecran(event));
      return;
    }
    if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest" || /\.(?:png|svg|woff2)$/.test(url.pathname)) event.respondWith(fichier(event));
  });
}
