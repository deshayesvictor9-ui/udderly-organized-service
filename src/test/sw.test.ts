// @vitest-environment node
// Le vrai fichier public/sw.js, exécuté avec un réseau et un stockage simulés.
import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { CACHE_COQUILLE, CLE_ANCIENNE, CLE_COQUILLE, hoteApercu, horsLigneAutorise, MESSAGE_PREPARER, perimerCoquille } from "@/lib/service-worker";

const SITE = "https://udderly-organized-service.lovable.app";
const code = readFileSync("public/sw.js", "utf8");

function stockage() {
  const caches = new Map<string, Map<string, Response>>();
  const chemin = (r: unknown) => new URL(typeof r === "string" ? r : (r as { url: string }).url, SITE).pathname;
  const ouvrir = async (nom: string) => {
    const c = caches.get(nom) ?? new Map<string, Response>();
    caches.set(nom, c);
    return {
      match: async (r: unknown) => c.get(chemin(r))?.clone(),
      put: async (r: unknown, rep: Response) => void c.set(chemin(r), rep),
      delete: async (r: unknown) => c.delete(chemin(r)),
      keys: async () => [...c.keys()].map((k) => ({ url: SITE + k })),
      add: async (r: string) => void c.set(chemin(r), new Response("public")),
    };
  };
  return { contenu: caches, open: ouvrir, keys: async () => [...caches.keys()], delete: async (n: string) => caches.delete(n) };
}

const page = (html = '<script type="module" src="/assets/index-a.js"></script>', statut = 200) => new Response(html, { status: statut, headers: { "content-type": "text/html" } });

function charger(hote = new URL(SITE).hostname) {
  const ecouteurs: Record<string, (e: unknown) => void> = {};
  const caches = stockage();
  const reseau = vi.fn(async (_r: unknown): Promise<Response> => {
    throw new TypeError("Failed to fetch");
  });
  const self = { location: { hostname: hote, origin: SITE }, caches, addEventListener: (t: string, f: (e: unknown) => void) => (ecouteurs[t] = f), skipWaiting: () => {}, clients: { claim: async () => {} }, navigator: { userAgent: "" } };
  runInNewContext(code, { self, fetch: reseau, URL, Response, setTimeout, Promise });
  /** Rend la réponse du service worker, ou null quand il laisse passer la requête. */
  const demander = (url: string, plus: { method?: string; mode?: string } = {}) => {
    let reponse: Promise<Response> | null = null;
    ecouteurs["fetch"]?.({ request: { url: new URL(url, SITE).href, method: "GET", mode: "no-cors", ...plus }, respondWith: (p: Promise<Response>) => { p.catch(() => {}); reponse = p; }, waitUntil: () => {} });
    return reponse as Promise<Response> | null;
  };
  const preparer = async () => {
    let fin: Promise<unknown> = Promise.resolve();
    ecouteurs["message"]?.({ data: { type: MESSAGE_PREPARER }, waitUntil: (p: Promise<unknown>) => (fin = p) });
    await fin;
  };
  return { ecouteurs, caches, reseau, demander, preparer };
}

const navigation = { mode: "navigate" };

describe("routes mises à l'abri", () => {
  it("couvre chaque écran connecté du dossier des routes", () => {
    const sw = charger();
    const segments = readdirSync("src/routes/_authenticated")
      .filter((f) => f !== "route.tsx" && f.endsWith(".tsx"))
      .map((f) => (f === "index.tsx" ? "" : f.split(/[._]/)[0]));
    for (const segment of segments) expect(sw.demander(`/${segment}`, navigation), `/${segment}`).not.toBeNull();
    expect(sw.demander("/fermes/abc/intervention", navigation)).not.toBeNull();
  });

  it.each(["/auth", "/reinitialiser-mot-de-passe", "/inconnue", "/api/public/astreinte-relais", "/_serverFn/abc", "/version.json", "/~oauth/retour", "/?sw=off"])("laisse passer %s", (url) => {
    expect(charger().demander(url, navigation)).toBeNull();
  });

  it("ne touche ni aux envois, ni aux autres services, ni aux appels au serveur", () => {
    const sw = charger();
    expect(sw.demander("/assets/index-a.js", { method: "POST" })).toBeNull();
    for (const url of ["https://projet.supabase.co/rest/v1/fermes", "https://compte.r2.cloudflarestorage.com/a.png", "https://api.brevo.com/v3/smtp/email", "https://generativelanguage.googleapis.com/v1beta", "/version.json?t=1", "/api/x.png", "/_serverFn/x.svg"])
      expect(sw.demander(url), url).toBeNull();
    for (const url of ["/assets/index-a.js", "/icon-192.png", "/favicon.svg", "/police.woff2", "/manifest.webmanifest"]) expect(sw.demander(url), url).not.toBeNull();
  });

  it("aucun cache sur les aperçus Lovable, même règle que l'application", () => {
    for (const hote of ["id-preview--2c29f5c7.lovable.app", "preview--x.lovable.app", "abc.lovableproject.com", "project--2c29-dev.lovable.app"]) {
      expect(hoteApercu(hote), hote).toBe(true);
      expect(charger(hote).ecouteurs["fetch"], hote).toBeUndefined();
      // Les notifications restent actives.
      expect(charger(hote).ecouteurs["push"]).toBeDefined();
    }
    for (const hote of ["udderly-organized-service.lovable.app", "laits-track.netlify.app"]) {
      expect(hoteApercu(hote), hote).toBe(false);
      expect(charger(hote).ecouteurs["fetch"]).toBeDefined();
    }
    expect(horsLigneAutorise({ production: true, dansCadre: false, hote: "laits-track.netlify.app" })).toBe(true);
    expect(horsLigneAutorise({ production: false, dansCadre: false, hote: "laits-track.netlify.app" })).toBe(false);
    expect(horsLigneAutorise({ production: true, dansCadre: true, hote: "laits-track.netlify.app" })).toBe(false);
  });
});

describe("ouverture sans réseau", () => {
  const fichiers: Record<string, string> = {
    "/assets/index-a.js": 'import("./route-b.js");const d=["assets/style-c.css"]',
    "/assets/route-b.js": "export{}",
    "/assets/style-c.css": "@font-face{src:url(/assets/barlow-d.woff2)}",
    "/assets/barlow-d.woff2": "police",
  };
  const enLigne = async (r: unknown) => {
    const chemin = new URL(typeof r === "string" ? r : (r as { url: string }).url, SITE).pathname;
    return chemin === "/" ? page() : chemin in fichiers ? new Response(fichiers[chemin]) : new Response("", { status: 404 });
  };

  it("garde la page et tous les fichiers des écrans, puis rouvre n'importe quel écran sans réseau", async () => {
    const sw = charger();
    sw.reseau.mockImplementation(enLigne);
    await sw.preparer();
    for (const chemin of Object.keys(fichiers)) expect(sw.caches.contenu.get("laits-statique-v1")?.has(chemin), chemin).toBe(true);
    sw.reseau.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await (await sw.demander("/fermes/abc/intervention", navigation))?.text()).toContain("/assets/index-a.js");
    expect(await (await sw.demander("/assets/route-b.js"))?.text()).toBe("export{}");
  });

  it("ne remplace pas la page gardée si un fichier manque en route", async () => {
    const sw = charger();
    sw.reseau.mockImplementation(async (r) => (String(r).includes("route-b") ? Promise.reject(new TypeError("coupure")) : enLigne(r)));
    await sw.preparer();
    expect(sw.caches.contenu.get(CACHE_COQUILLE)?.has(CLE_COQUILLE) ?? false).toBe(false);
  });

  it("le réseau passe d'abord ; la page gardée ne sert que s'il manque ou traîne", async () => {
    vi.useFakeTimers();
    try {
      const sw = charger();
      await (await sw.caches.open(CACHE_COQUILLE)).put(CLE_COQUILLE, page("gardée"));
      sw.reseau.mockImplementation(async () => page("en ligne"));
      expect(await (await sw.demander("/stats", navigation))?.text()).toBe("en ligne");
      sw.reseau.mockImplementation(() => new Promise<Response>(() => {}));
      const lente = sw.demander("/stats", navigation);
      await vi.advanceTimersByTimeAsync(4000);
      expect(await (await lente)?.text()).toBe("gardée");
    } finally {
      vi.useRealTimers();
    }
  });

  it("après « Mettre à jour », un réseau lent attend la nouvelle version ; une coupure rouvre l'ancienne", async () => {
    const sw = charger();
    await (await sw.caches.open(CACHE_COQUILLE)).put(CLE_COQUILLE, page("ancienne"));
    vi.stubGlobal("caches", sw.caches);
    await perimerCoquille();
    vi.unstubAllGlobals();
    expect([...(sw.caches.contenu.get(CACHE_COQUILLE)?.keys() ?? [])]).toEqual([CLE_ANCIENNE]);
    sw.reseau.mockImplementation(() => new Promise<Response>((ok) => setTimeout(() => ok(page("nouvelle")), 4100)));
    vi.useFakeTimers();
    try {
      const lente = sw.demander("/", navigation);
      await vi.advanceTimersByTimeAsync(4100);
      expect(await (await lente)?.text()).toBe("nouvelle");
    } finally {
      vi.useRealTimers();
    }
    sw.reseau.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await (await sw.demander("/", navigation))?.text()).toBe("ancienne");
  });
});
