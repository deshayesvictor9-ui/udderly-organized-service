// Analyse de la dictée par Google Gemini. Côté serveur uniquement : la clé ne quitte jamais le serveur.
// gemini-2.5-flash (demandé) est refusé par Google aux nouvelles clés : on prend l'alias du Flash courant.
const MODELE = "gemini-flash-latest";

const CONSIGNE = `Tu es l'assistant d'un technicien de maintenance de robots de traite et de matériel d'élevage (robots de traite, systèmes de désinfection vapeur, groupes de vide, tanks à lait, compresseurs).
Écoute l'enregistrement dicté par le technicien à la fin de son intervention dans une ferme.
Rédige le contenu en français correct, propre et professionnel, prêt à figurer sur un rapport remis au client : phrases complètes, sans hésitations, sans familiarités. N'ajoute aucune information que le technicien n'a pas dite.

Renvoie UNIQUEMENT un objet JSON strict, sans texte autour, avec exactement cette structure :
{
  "type": "depannage" ou "preventif",
  "duration_minutes": nombre entier ou null (toujours null si preventif),
  "problem_description": "texte propre ou vide",
  "work_done": "texte propre",
  "maintenance_remarks": "texte propre ou vide",
  "parts": [
    { "part_ref": "référence sans espaces", "part_name": "nom pièce", "quantity": 1, "to_reorder": true ou false }
  ]
}

Règles :
- "type" vaut "preventif" pour un entretien ou une maintenance programmée, "depannage" pour une panne ou un dysfonctionnement.
- "duration_minutes" : temps passé converti en minutes entières (1 h 30 = 90). null si le temps n'est pas dit, et toujours null si preventif.
- "problem_description" : le problème constaté (dépannage). Chaîne vide si preventif ou non précisé.
- "work_done" : les travaux effectués.
- "maintenance_remarks" : remarques particulières de maintenance (preventif). Chaîne vide sinon.
- "parts" : une ligne par pièce changée. "part_ref" est la référence dictée, sans espaces ; chaîne vide si aucune référence n'est donnée. "quantity" vaut 1 par défaut. "to_reorder" vaut true seulement si le technicien dit qu'il faut la recommander ou qu'il n'en a plus en stock. Tableau vide si aucune pièce.
- Si l'enregistrement est vide ou incompréhensible, renvoie des chaînes vides et un tableau vide.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    type: { type: "STRING", enum: ["depannage", "preventif"] },
    duration_minutes: { type: "INTEGER", nullable: true },
    problem_description: { type: "STRING" },
    work_done: { type: "STRING" },
    maintenance_remarks: { type: "STRING" },
    parts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          part_ref: { type: "STRING" },
          part_name: { type: "STRING" },
          quantity: { type: "INTEGER" },
          to_reorder: { type: "BOOLEAN" },
        },
        required: ["part_ref", "part_name", "quantity", "to_reorder"],
      },
    },
  },
  required: ["type", "duration_minutes", "problem_description", "work_done", "maintenance_remarks", "parts"],
};

export type CodeErreurDictee = "cle_manquante" | "ia_saturee" | "ia_indisponible" | "ia_illisible";
export type ReponseGemini = { ok: true; donnees: unknown } | { ok: false; erreur: CodeErreurDictee };

type SortieGemini = { candidates?: { content?: { parts?: { text?: string }[] } }[] };

export async function analyserAvecGemini(audio: string, format: string, cle: string | undefined): Promise<ReponseGemini> {
  if (!cle) return { ok: false, erreur: "cle_manquante" };
  let brut: Response;
  try {
    brut = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELE}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: CONSIGNE }] },
        contents: [
          {
            role: "user",
            parts: [{ inlineData: { mimeType: format, data: audio } }, { text: "Voici la dictée du technicien. Renvoie uniquement l'objet JSON." }],
          },
        ],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: SCHEMA },
      }),
    });
  } catch (e) {
    console.error("dictée : Gemini injoignable", e);
    return { ok: false, erreur: "ia_indisponible" };
  }
  if (!brut.ok) {
    console.error("dictée : Gemini", brut.status, (await brut.text()).slice(0, 500));
    return { ok: false, erreur: brut.status === 429 ? "ia_saturee" : "ia_indisponible" };
  }
  try {
    const json = (await brut.json()) as SortieGemini;
    const texte = (json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    return { ok: true, donnees: JSON.parse(texte) as unknown };
  } catch (e) {
    console.error("dictée : réponse Gemini illisible", e);
    return { ok: false, erreur: "ia_illisible" };
  }
}
