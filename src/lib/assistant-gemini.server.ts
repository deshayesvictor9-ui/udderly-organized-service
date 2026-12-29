// Appels à l'API Gemini de l'assistant, côté serveur uniquement : la clé ne quitte jamais le serveur.
import type { SourceWeb } from "./assistant-regles";

/** Choix du propriétaire : le modèle Flash complet (pas Flash-Lite) pour la rigueur technique. */
export const MODELE_ASSISTANT = "gemini-3.5-flash";
const MODELE_SENS = "gemini-embedding-001";
export const DIMENSIONS = 768;
const API = "https://generativelanguage.googleapis.com/v1beta/models";
const DELAI_REPONSE_MS = 90_000;

export type Tour = { role: "user" | "model"; texte: string };
export type ReponseIa =
  | { ok: true; texte: string; web: SourceWeb[]; suggestionsGoogle?: string }
  | { ok: false; erreur: string };

type SortieGemini = {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[]; searchEntryPoint?: { renderedContent?: string } };
  }[];
};

const appeler = (url: string, cle: string, corps: unknown, signal: AbortSignal) =>
  fetch(url, { method: "POST", signal, headers: { "Content-Type": "application/json", "x-goog-api-key": cle }, body: JSON.stringify(corps) });

/** Représentations « par le sens » pour pgvector ; null si Google refuse (quota) : la recherche par mots suffit alors. */
export async function vectoriser(textes: string[], tache: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY", cle: string): Promise<number[][] | null> {
  if (textes.length === 0) return [];
  const tous: number[][] = [];
  try {
    for (let n = 0; n < textes.length; n += 100) {
      const lot = textes.slice(n, n + 100);
      const reponse = await appeler(
        `${API}/${MODELE_SENS}:batchEmbedContents`,
        cle,
        { requests: lot.map((text) => ({ model: `models/${MODELE_SENS}`, content: { parts: [{ text: text.slice(0, 8000) }] }, taskType: tache, outputDimensionality: DIMENSIONS })) },
        AbortSignal.timeout(20_000),
      );
      if (!reponse.ok) {
        console.warn("assistant : recherche par le sens indisponible", reponse.status);
        await reponse.body?.cancel();
        return null;
      }
      const json = (await reponse.json()) as { embeddings?: { values?: number[] }[] };
      const vecteurs = (json.embeddings ?? []).map((e) => e.values ?? []);
      if (vecteurs.length !== lot.length || vecteurs.some((v) => v.length !== DIMENSIONS)) return null;
      tous.push(...vecteurs);
    }
    return tous;
  } catch (e) {
    console.warn("assistant : recherche par le sens injoignable", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Réponse de Gemini 3.5 Flash, température 0.2. La recherche Google n'est demandée que si `GEMINI_WEB_SEARCH` vaut « true ». */
export async function genererReponse(cle: string, consigne: string, tours: readonly Tour[]): Promise<ReponseIa> {
  const signal = AbortSignal.timeout(DELAI_REPONSE_MS);
  const debut = Date.now();
  const corps = (avecWeb: boolean) => ({
    systemInstruction: { parts: [{ text: consigne }] },
    contents: tours.map((t) => ({ role: t.role, parts: [{ text: t.texte }] })),
    ...(avecWeb ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: "low" } },
  });
  const url = `${API}/${MODELE_ASSISTANT}:generateContent`;
  try {
    let avecWeb = process.env["GEMINI_WEB_SEARCH"] === "true";
    let brut = await appeler(url, cle, corps(avecWeb), signal);
    // Recherche web refusée (quota de la clé, outil non pris en charge) : même question sans elle.
    if (avecWeb && (brut.status === 429 || brut.status === 400)) {
      console.warn("assistant : recherche web refusée", brut.status);
      await brut.body?.cancel();
      avecWeb = false;
      brut = await appeler(url, cle, corps(avecWeb), signal);
    }
    // Pic de charge chez Google : un seul nouvel essai.
    if (brut.status === 503 || brut.status === 500) {
      await brut.body?.cancel();
      await new Promise((r) => setTimeout(r, 2000));
      brut = await appeler(url, cle, corps(avecWeb), signal);
    }
    if (!brut.ok) {
      console.error("assistant : Gemini", brut.status, (await brut.text()).slice(0, 500));
      if (brut.status === 429) return { ok: false, erreur: "Google limite les questions avec votre clé Gemini pour le moment. Réessayez dans une minute." };
      if (brut.status === 503) return { ok: false, erreur: "Gemini est très sollicité en ce moment. Réessayez dans un instant." };
      return { ok: false, erreur: "L'IA est indisponible pour le moment. Réessayez." };
    }
    const json = (await brut.json()) as SortieGemini;
    const candidat = json.candidates?.[0];
    const texte = (candidat?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
    if (!texte) return { ok: false, erreur: "L'IA n'a pas donné de réponse. Reformulez la question." };
    const vus = new Set<string>();
    const web = (candidat?.groundingMetadata?.groundingChunks ?? []).flatMap((c) => {
      const lien = c.web?.uri ?? "";
      if (!lien.startsWith("https://") || vus.has(lien)) return [];
      vus.add(lien);
      return [{ titre: c.web?.title || lien, url: lien }];
    });
    const suggestions = candidat?.groundingMetadata?.searchEntryPoint?.renderedContent;
    console.info("assistant : réponse reçue", { dureeMs: Date.now() - debut, web: web.length });
    return { ok: true, texte, web: web.slice(0, 8), ...(suggestions ? { suggestionsGoogle: suggestions.slice(0, 20_000) } : {}) };
  } catch (e) {
    if (signal.aborted) return { ok: false, erreur: "L'IA a mis trop de temps à répondre. Réessayez." };
    console.error("assistant : Gemini injoignable", e instanceof Error ? e.message : e);
    return { ok: false, erreur: "L'IA est injoignable. Vérifiez le réseau et réessayez." };
  }
}
