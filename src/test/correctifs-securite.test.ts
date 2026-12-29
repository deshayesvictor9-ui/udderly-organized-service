// @vitest-environment node
// Concession en attente, recherche web de l'assistant et adresse du téléphone relais : aucun appel réel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({
  acces: {} as Record<string, unknown>,
  webhook: "",
  enregistrer: vi.fn(async () => true),
  tester: vi.fn(async () => "ok" as const),
  cle: vi.fn(() => "cle-publique"),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const q: Record<string, unknown> = {};
    q["middleware"] = () => q;
    q["inputValidator"] = () => q;
    q["handler"] = (h: unknown) => h;
    return q;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => {
  const requete = { select: () => requete, eq: () => requete, maybeSingle: async () => ({ data: { macrodroid_webhook_url: etat.webhook }, error: null }) };
  return { supabaseAdmin: { from: () => requete, rpc: vi.fn() } };
});
vi.mock("@/lib/push.server", () => ({ clePubliquePush: etat.cle, enregistrerAbonnement: etat.enregistrer, retirerAbonnement: vi.fn(), testerAbonnement: etat.tester }));

import { accesAFaire } from "@/lib/a-faire.server";
import { genererReponse } from "@/lib/assistant-gemini.server";
import { configPush, inscrirePush, testerPush } from "@/lib/push.functions";
import { webhookValide } from "@/lib/relais-regles";
import { declencherRelais } from "@/lib/relais.server";

const acces = (statut: string, active = true) => ({ concession_id: "c1", concession_active: active, concession_statut: statut, est_super_admin: false, nom_complet: "Tech", role: "tech" });
const client = {
  rpc: async (nom: string) => ({ data: nom === "etat_acces" ? etat.acces : "c1", error: null }),
  from: () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { concession_id: "c1" }, error: null }) };
    return q;
  },
};
const context = { supabase: client, userId: "u1" };
type Fn = (a: { data?: unknown; context: typeof context }) => Promise<unknown>;
const appeler = (fn: unknown, data?: unknown) => (fn as Fn)({ data, context });
const appareil = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "abcdefgh1234", auth: "abcdefgh1234", userAgent: null };

beforeEach(() => {
  vi.clearAllMocks();
  etat.acces = acces("active");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.each([
  ["en attente", acces("en_attente")],
  ["suspendue", acces("active", false)],
])("concession %s", (_nom, ligne) => {
  beforeEach(() => {
    etat.acces = ligne;
  });

  it("ne peut ni lire la clé, ni inscrire un appareil, ni tester une notification", async () => {
    expect(await appeler(configPush)).toMatchObject({ cle: null });
    expect(await appeler(inscrirePush, appareil)).toMatchObject({ ok: false });
    expect(await appeler(testerPush, { endpoint: appareil.endpoint })).toMatchObject({ ok: false });
    expect(etat.cle).not.toHaveBeenCalled();
    expect(etat.enregistrer).not.toHaveBeenCalled();
    expect(etat.tester).not.toHaveBeenCalled();
  });

  it("n'a pas accès aux fonctions qui passent par la liste de dépannage (documents, indexation, agenda, stock)", async () => {
    expect(await accesAFaire(client as never)).toBeNull();
  });
});

it("une concession active garde ses notifications et ses accès", async () => {
  expect(await appeler(configPush)).toEqual({ cle: "cle-publique" });
  expect(await appeler(inscrirePush, appareil)).toEqual({ ok: true });
  expect(await accesAFaire(client as never)).toEqual({ concessionId: "c1", ecriture: true });
});

describe("recherche web de l'assistant", () => {
  const reponse = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Vérifiez la pompe." }] } }] }), { status: 200 });
  const corps = (appel: unknown[]) => JSON.parse(String((appel[1] as RequestInit).body)) as { tools?: unknown };

  it.each([undefined, "", "1", "false", "TRUE"])("n'est pas demandée quand GEMINI_WEB_SEARCH vaut %s", async (valeur) => {
    vi.stubEnv("GEMINI_WEB_SEARCH", valeur);
    const appel = vi.fn(async (..._args: unknown[]) => reponse());
    vi.stubGlobal("fetch", appel);
    expect(await genererReponse("cle", "consigne", [{ role: "user", texte: "Panne" }])).toMatchObject({ ok: true });
    expect(appel).toHaveBeenCalledTimes(1);
    expect(corps(appel.mock.calls[0]!).tools).toBeUndefined();
  });

  it("sans recherche web, un refus de Google ne provoque pas de second appel", async () => {
    vi.stubEnv("GEMINI_WEB_SEARCH", undefined);
    const appel = vi.fn(async () => new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", appel);
    expect(await genererReponse("cle", "consigne", [{ role: "user", texte: "Panne" }])).toMatchObject({ ok: false });
    expect(appel).toHaveBeenCalledTimes(1);
  });

  it("est demandée avec GEMINI_WEB_SEARCH=true, puis abandonnée si Google la refuse", async () => {
    vi.stubEnv("GEMINI_WEB_SEARCH", "true");
    const appel = vi.fn(async (..._args: unknown[]) => reponse()).mockResolvedValueOnce(new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", appel);
    expect(await genererReponse("cle", "consigne", [{ role: "user", texte: "Panne" }])).toMatchObject({ ok: true });
    expect(corps(appel.mock.calls[0]!).tools).toEqual([{ google_search: {} }]);
    expect(corps(appel.mock.calls[1]!).tools).toBeUndefined();
  });
});

describe("adresse du téléphone relais", () => {
  const refusees = [
    "http://trigger.macrodroid.com/abc",
    "https://macrodroid.com/abc",
    "https://autre.macrodroid.com/abc",
    "https://trigger.macrodroid.com.exemple.fr/abc",
    "https://trigger.macrodroid.com@127.0.0.1/abc",
    "https://moi:secret@trigger.macrodroid.com/abc",
    "https://trigger.macrodroid.com:8443/abc",
    "https://trigger.macrodroid.com",
    "https://127.0.0.1/abc",
    "https://[::1]/abc",
    "https://169.254.169.254/latest/meta-data",
    "file:///etc/passwd",
    "pas une adresse",
  ];

  it("n'accepte que https://trigger.macrodroid.com", () => {
    expect(webhookValide("https://trigger.macrodroid.com/abc-123/astreinte")).toBe(true);
    for (const url of refusees) expect([url, webhookValide(url)]).toEqual([url, false]);
  });

  it("n'appelle jamais une adresse refusée, même déjà enregistrée en base", async () => {
    const appel = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", appel);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    etat.webhook = "https://169.254.169.254/latest/meta-data";
    expect(await declencherRelais("c1")).toBe("echec");
    expect(appel).not.toHaveBeenCalled();
    etat.webhook = "https://trigger.macrodroid.com/abc-123/astreinte";
    expect(await declencherRelais("c1")).toBe("ok");
    expect(appel).toHaveBeenCalledWith(etat.webhook, expect.objectContaining({ redirect: "manual" }));
  });
});
