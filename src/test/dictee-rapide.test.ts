// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyserAvecGemini, LEXIQUE_METIER } from "@/lib/dictee.server";
import { champsDepuisDictee, dicteeExploitable, fusionDictee, messageDictee, type AvantDictee } from "@/lib/traite";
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
  it("demande une transcription fidèle : température 0, lexique métier, temps et travail séparés", async () => {
    const fetch = vi.fn().mockResolvedValue(reponse()); vi.stubGlobal("fetch", fetch);
    await analyserAvecGemini("YQ==", "audio/webm", "fictive");
    const corps = JSON.parse(String((fetch.mock.calls[0]?.[1] as RequestInit).body));
    expect(corps.generationConfig.temperature).toBe(0);
    const consigne: string = corps.systemInstruction.parts[0].text;
    for (const mot of ["DeLaval", "VMS", "V300", "pulsateur", "pompe à vide", "électrovanne", "débitmètre", "lactoduc", "Optitraite", "détartrage", "carte électronique"]) {
      expect(LEXIQUE_METIER).toContain(mot);
      expect(consigne).toContain(mot);
    }
    expect(consigne).toMatch(/N'invente jamais/);
    expect(consigne).toMatch(/inaudible/);
    expect(consigne).toMatch(/AUCUNE mention du temps passé/);
    expect(Object.keys(corps.generationConfig.responseSchema.properties)).toEqual(expect.arrayContaining(["duration_minutes", "start_time", "end_time", "work_done"]));
    expect(corps.generationConfig.responseSchema.properties.type.enum).toContain("inconnu");
  });
});

describe("Dictée : temps passé et travail effectué séparés", () => {
  const brut = (p: Record<string, unknown>) => ({ type: "depannage", duration_minutes: null, start_time: "", end_time: "", problem_description: "", work_done: "", maintenance_remarks: "", parts: [], ...p });
  const avant: AvantDictee = { type: "depannage", heures: "2", minutes: "15", probleme: "Fuite déjà notée.", remarques: "", pieces: [], heureDebut: "", heureFin: "" };

  it("un travail dicté sans durée ne touche pas au temps déjà saisi et ne devine aucun temps", () => {
    const c = champsDepuisDictee(brut({ work_done: "Remplacement du pulsateur du robot 2." }));
    expect(c).toMatchObject({ heures: "", minutes: "", probleme: "Remplacement du pulsateur du robot 2." });
    const { champs, remplis } = fusionDictee(avant, c!);
    expect(champs).not.toHaveProperty("heures");
    expect(champs).not.toHaveProperty("minutes");
    expect(champs.probleme).toBe("Fuite déjà notée.\nRemplacement du pulsateur du robot 2.");
    expect(remplis).toEqual(["compteRendu"]);
    expect(messageDictee(remplis)).toMatch(/temps passé n'a pas été modifié/);
  });

  it("une durée dictée seule remplit un temps vide, sans effacer le compte-rendu ni changer le type, et jamais un temps déjà saisi", () => {
    const c = champsDepuisDictee(brut({ type: "inconnu", duration_minutes: 90 }));
    expect(c).toMatchObject({ heures: "1", minutes: "30", probleme: "", sansType: true });
    expect(dicteeExploitable(c!)).toBe(true);
    expect(fusionDictee(avant, c!)).toEqual({ champs: {}, remplis: [] });
    const { champs, remplis } = fusionDictee({ ...avant, heures: "", minutes: "" }, c!);
    expect(champs).toEqual({ heures: "1", minutes: "30" });
    expect(remplis).toEqual(["temps"]);
    expect(messageDictee(remplis)).toMatch(/compte-rendu n'a pas été modifié/);
  });

  it("« de 9 h à 11 h 15 » donne les horaires et 2 h 15, sans écraser des horaires déjà saisis", () => {
    const c = champsDepuisDictee(brut({ start_time: "9h", end_time: "11:15", work_done: "Détartrage." }));
    expect(c).toMatchObject({ heures: "2", minutes: "15", heureDebut: "09:00", heureFin: "11:15" });
    expect(fusionDictee({ ...avant, heures: "", minutes: "" }, c!).champs).toMatchObject({ heures: "2", minutes: "15", heureDebut: "09:00", heureFin: "11:15", probleme: "Fuite déjà notée.\nDétartrage." });
    expect(fusionDictee({ ...avant, heureDebut: "08:00", heureFin: "10:00" }, c!).champs).not.toHaveProperty("heureDebut");
  });

  it("jamais de temps sur un préventif, et rien d'exploitable sur un enregistrement vide", () => {
    const duree = champsDepuisDictee(brut({ type: "inconnu", duration_minutes: 45 }));
    expect(fusionDictee({ ...avant, type: "preventif", heures: "", minutes: "" }, duree!)).toEqual({ champs: {}, remplis: [] });
    const juge = champsDepuisDictee(brut({ type: "preventif", duration_minutes: 60, work_done: "Kit 3." }));
    expect(fusionDictee({ ...avant, type: "preventif", heures: "", minutes: "" }, juge!).champs).toEqual({ probleme: "Fuite déjà notée.\nKit 3." });
    // L'IA croit à un préventif mais la fiche est un dépannage : le temps dicté n'est pas perdu.
    expect(fusionDictee({ ...avant, heures: "", minutes: "" }, juge!).champs).toMatchObject({ heures: "1", minutes: "0" });
    const vide = champsDepuisDictee(brut({ type: "inconnu" }));
    expect(dicteeExploitable(vide!)).toBe(false);
    expect(champsDepuisDictee(brut({ duration_minutes: 5000 }))).toMatchObject({ heures: "", minutes: "" });
  });
});
