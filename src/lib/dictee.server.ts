// Analyse de la dictée par Google Gemini. Côté serveur uniquement : la clé ne quitte jamais le serveur.
// Version rapide fixe : l'alias Flash peut changer de vitesse sans prévenir.
const MODELE = "gemini-3.5-flash-lite";
const SECOURS = "gemini-flash-latest";

/** Vocabulaire du métier, donné au modèle pour qu'il ne déforme pas les mots entendus dans le bruit. */
export const LEXIQUE_METIER = [
  "DeLaval", "VMS", "V300", "Classic", "manchons", "gobelets", "faisceaux", "griffes", "pulsateur", "pompe à vide", "vérin", "bras", "caméra", "laser",
  "électrovanne", "capteur", "débitmètre", "lactoduc", "compresseur", "sécheur", "préventif", "Optitraite", "détartrage", "tuyau lait", "tuyau air", "joint",
  "membrane", "carte électronique", "boîtier", "vanne", "nettoyage",
] as const;

const CONSIGNE = `Tu es l'assistant d'un technicien de maintenance de robots de traite et de matériel d'élevage (robots de traite, systèmes de désinfection vapeur, groupes de vide, tanks à lait, compresseurs).
Tu écoutes l'enregistrement dicté par le technicien à la fin de son intervention dans une ferme, souvent dans le bruit d'une salle de traite, et tu en tires les champs d'un rapport.

FIDÉLITÉ — règle absolue :
- N'écris que ce que le technicien a réellement prononcé. N'invente jamais une action, une pièce, une référence, une quantité, une cause de panne ou une phrase.
- Si un passage est inaudible, coupé, couvert par le bruit (machines, vaches, radio, autres voix) ou douteux : ne le devine pas et ne le complète pas. Garde seulement ce qui est clairement compris, ou laisse le champ vide.
- Ne déduis rien de « logique » ou d'« habituel » pour ce type de panne. Un champ vide vaut toujours mieux qu'un contenu inventé.
- Ignore les voix et les bruits qui ne sont pas la dictée du technicien.
- Si l'enregistrement est vide ou incompréhensible, renvoie des chaînes vides, un tableau vide, "duration_minutes" à null et "type" à "inconnu".

LEXIQUE MÉTIER — quand un mot entendu ressemble à l'un de ces termes, écris ce terme exactement ainsi (ne le remplace pas par un mot courant qui sonne pareil) ; n'ajoute jamais un terme du lexique qui n'a pas été prononcé :
${LEXIQUE_METIER.join(", ")}.

TEMPS PASSÉ ET TRAVAIL EFFECTUÉ — deux informations strictement séparées :
1. Le temps passé va UNIQUEMENT dans "duration_minutes", "start_time" et "end_time".
   - Durée dite à l'oral : convertis-la en minutes entières (« 1 h 30 » = 90, « 45 minutes » = 45, « deux heures et demie » = 150, « trois quarts d'heure » = 45).
   - Créneau dit à l'oral (« de 9 h à 11 h 15 ») : "start_time" = "09:00", "end_time" = "11:15", et "duration_minutes" = la durée du créneau (135).
   - Aucune durée ni aucun créneau prononcé : "duration_minutes" = null, "start_time" = "" et "end_time" = "". Ne devine jamais un temps.
2. Le travail effectué va dans "problem_description", "work_done" et "maintenance_remarks" : un compte rendu technique clair, fidèle et concis, en français correct, phrases complètes, sans hésitations ni familiarités.
   - Ces textes ne contiennent AUCUNE mention du temps passé, d'une durée ou d'un horaire d'intervention, ni aucune formule orale parasite (« j'y ai passé 1 h 30 pour… », « voilà », « du coup », « euh », « donc »).
   - Exemple : « j'y ai passé 1 h 30 pour changer le pulsateur du robot 2 » → "duration_minutes" = 90 et "work_done" = "Remplacement du pulsateur du robot 2."
   - Si le technicien ne dicte qu'une durée, tous les textes restent vides. S'il ne dicte qu'un travail, "duration_minutes" reste null.

Renvoie UNIQUEMENT un objet JSON strict, sans texte autour, avec exactement cette structure :
{
  "type": "depannage", "preventif" ou "inconnu",
  "duration_minutes": nombre entier ou null,
  "start_time": "HH:MM" ou "",
  "end_time": "HH:MM" ou "",
  "problem_description": "texte propre ou vide",
  "work_done": "texte propre ou vide",
  "maintenance_remarks": "texte propre ou vide",
  "parts": [
    { "part_ref": "référence sans espaces", "part_name": "nom pièce", "quantity": 1, "to_reorder": true ou false }
  ]
}

Règles des champs :
- "type" : "preventif" pour un entretien ou une maintenance programmée, "depannage" pour une panne ou un dysfonctionnement, "inconnu" si rien de ce qui est dit ne permet de le savoir (par exemple une durée seule).
- "problem_description" : le problème constaté (dépannage). Chaîne vide si preventif ou non précisé.
- "work_done" : les travaux réellement effectués. Chaîne vide si aucun travail n'est dicté.
- "maintenance_remarks" : remarques particulières de maintenance (preventif). Chaîne vide sinon.
- "parts" : une ligne par pièce que le technicien dit avoir changée, et seulement celles-là. "part_ref" est la référence dictée, sans espaces ; chaîne vide si aucune référence n'est donnée ou si elle est mal entendue. "quantity" vaut 1 par défaut. "to_reorder" vaut true seulement si le technicien dit qu'il faut la recommander ou qu'il n'en a plus en stock. Tableau vide si aucune pièce.`;

const SCHEMA = {
  type: "OBJECT",
  properties: {
    type: { type: "STRING", enum: ["depannage", "preventif", "inconnu"] },
    duration_minutes: { type: "INTEGER", nullable: true },
    start_time: { type: "STRING" },
    end_time: { type: "STRING" },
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
  required: ["type", "duration_minutes", "start_time", "end_time", "problem_description", "work_done", "maintenance_remarks", "parts"],
};

export type CodeErreurDictee = "cle_manquante" | "ia_saturee" | "ia_indisponible" | "ia_illisible" | "ia_trop_longue";
export type ReponseGemini = { ok: true; donnees: unknown } | { ok: false; erreur: CodeErreurDictee };

type SortieGemini = { candidates?: { content?: { parts?: { text?: string }[] } }[] };

export async function analyserAvecGemini(audio: string, format: string, cle: string | undefined): Promise<ReponseGemini> {
  if (!cle) return { ok: false, erreur: "cle_manquante" };
  const signal = AbortSignal.timeout(40_000);
  const debut = Date.now();
  let brut: Response;
  try {
    const appeler = (modele: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: CONSIGNE }] },
        contents: [
          {
            role: "user",
            parts: [{ inlineData: { mimeType: format, data: audio } }, { text: "Voici la dictée du technicien. Renvoie uniquement l'objet JSON, sans rien inventer : laisse vide ce qui n'est pas clairement prononcé." }],
          },
        ],
        generationConfig: {
          temperature: 0, responseMimeType: "application/json", responseSchema: SCHEMA,
          ...(modele === MODELE ? { thinkingConfig: { thinkingLevel: "minimal" } } : {}),
        },
      }),
    });
    brut = await appeler(MODELE);
    // Uniquement si le modèle n'est plus disponible, jamais sur saturation ou lenteur.
    if (brut.status === 404) {
      await brut.body?.cancel();
      brut = await appeler(SECOURS);
    }
  } catch (e) {
    if (signal.aborted) return { ok: false, erreur: "ia_trop_longue" };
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
    console.info("dictée : analyse terminée", { dureeMs: Date.now() - debut });
    return { ok: true, donnees: JSON.parse(texte) as unknown };
  } catch (e) {
    if (signal.aborted) return { ok: false, erreur: "ia_trop_longue" };
    console.error("dictée : réponse Gemini illisible", e);
    return { ok: false, erreur: "ia_illisible" };
  }
}
