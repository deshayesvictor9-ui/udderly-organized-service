// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyserAvecGemini } from "@/lib/dictee.server";
import { attendreAnalyse } from "@/lib/dictee";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });
const reponse = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"work_done":"Test"}' }] } }] }));
describe("Dictée rapide", () => {
  it("utilise Flash-Lite et une réflexion minimale, avec un délai serveur", async () => {
    const fetch = vi.fn().mockResolvedValue(reponse()); vi.stubGlobal("fetch", fetch);
    expect(await analyserAvecGemini("YQ==", "audio/webm", "fictive")).toEqual({ ok: true, donnees: { work_done: "Test" } });
    expect(fetch.mock.calls[0]?.[0]).toContain("gemini-3.5-flash-lite:generateContent");
    const options = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(options.body)).generationConfig.thinkingConfig).toEqual({ thinkingLevel: "minimal" });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });
  it("utilise le secours seulement si le modèle est absent", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response("absent", { status: 404 })).mockResolvedValueOnce(reponse()); vi.stubGlobal("fetch", fetch);
    expect((await analyserAvecGemini("YQ==", "audio/webm", "fictive")).ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]?.[0]).toContain("gemini-flash-latest:generateContent");
    expect(fetch.mock.calls[1]?.[1].signal).toBe(fetch.mock.calls[0]?.[1].signal);
  });
  it("ne double pas les demandes lorsque Google est saturé", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn().mockResolvedValue(new Response("quota", { status: 429 })); vi.stubGlobal("fetch", fetch);
    expect(await analyserAvecGemini("YQ==", "audio/webm", "fictive")).toEqual({ ok: false, erreur: "ia_saturee" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("coupe l'attente côté serveur après 40 secondes", async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; });
    vi.stubGlobal("fetch", vi.fn((_url, options: RequestInit) => new Promise((_resolve, reject) => options.signal?.addEventListener("abort", () => reject(new Error("timeout"))))));
    const resultat = analyserAvecGemini("YQ==", "audio/webm", "fictive");
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await resultat).toEqual({ ok: false, erreur: "ia_trop_longue" });
  });
  it("une analyse annulée ignore la réponse tardive", async () => {
    const c = new AbortController(); let finir!: (v: string) => void;
    const resultat = attendreAnalyse(() => new Promise<string>((resolve) => { finir = resolve; }), c.signal);
    const verification = expect(resultat).rejects.toThrow("Analyse annulée");
    await Promise.resolve(); c.abort(); finir("ancien rapport"); await verification;
  });
  it("ne laisse pas l'appareil attendre indéfiniment", async () => {
    vi.useFakeTimers();
    const resultat = attendreAnalyse(() => new Promise(() => {}), new AbortController().signal);
    const verification = expect(resultat).rejects.toThrow("prend trop de temps");
    await vi.advanceTimersByTimeAsync(50_000); await verification;
  });
});
