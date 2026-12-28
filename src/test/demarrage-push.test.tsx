import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const fonctions = vi.hoisted(() => ({ config: vi.fn(), inscrire: vi.fn(), retirer: vi.fn(), tester: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/push.functions", () => ({ configPush: fonctions.config, inscrirePush: fonctions.inscrire, desinscrirePush: fonctions.retirer, testerPush: fonctions.tester }));
import { useAppareilPush } from "@/lib/push";
const abonnement = { endpoint: "https://fcm.googleapis.com/test", options: { applicationServerKey: new Uint8Array([1,2,3]).buffer }, toJSON: () => ({ endpoint: "https://fcm.googleapis.com/test", keys: { p256dh: "cle-test", auth: "auth-test" } }), unsubscribe: vi.fn().mockResolvedValue(true) };
const serviceWorkerInitial = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
beforeEach(() => {
 vi.clearAllMocks(); localStorage.clear();
 vi.stubGlobal("Notification", { permission: "granted" }); vi.stubGlobal("PushManager", class {});
 const registration = { pushManager: { getSubscription: vi.fn().mockResolvedValue(abonnement), subscribe: vi.fn().mockResolvedValue(abonnement) } };
 Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn().mockResolvedValue(registration), getRegistration: vi.fn().mockResolvedValue(registration), ready: Promise.resolve(registration) } });
 fonctions.config.mockResolvedValue({ cle: "AQID" }); fonctions.inscrire.mockResolvedValue({ ok: true });
 localStorage.setItem("laits-track-push-confirme", JSON.stringify({ userId: "victor", endpoint: abonnement.endpoint, date: Date.now() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); if (serviceWorkerInitial) Object.defineProperty(navigator, "serviceWorker", serviceWorkerInitial); else Reflect.deleteProperty(navigator, "serviceWorker"); localStorage.clear(); });
describe("Inscription push au démarrage", () => {
 it("ne rappelle pas le serveur pour l’abonnement déjà confirmé de ce compte", async () => {
  const { result } = renderHook(() => useAppareilPush("victor"));
  await waitFor(() => expect(result.current.inscrit).toBe(true));
  expect(fonctions.config).not.toHaveBeenCalled(); expect(fonctions.inscrire).not.toHaveBeenCalled();
 });
 it("réinscrit l’appareil si un autre compte l’utilise", async () => {
  const { result } = renderHook(() => useAppareilPush("andy"));
  await waitFor(() => expect(result.current.inscrit).toBe(true));
  expect(fonctions.inscrire).toHaveBeenCalledTimes(1);
  expect(JSON.parse(localStorage.getItem("laits-track-push-confirme") ?? "{}").userId).toBe("andy");
 });
});
