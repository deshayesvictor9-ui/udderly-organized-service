// Lecture visuelle du planning PDF par Google Gemini, avec la clé du propriétaire. Côté serveur uniquement.
import { TYPES_CRENEAU, type Reperes } from "./planning-regles";

export const MODELE_PLANNING = "gemini-3.5-flash-lite";
const SECOURS = "gemini-flash-latest";
/** Bien en dessous de la limite d'une fonction Netlify (60 s). */
const DELAI_MS = 40_000;

const CONSIGNE = `Tu lis l'export PDF d'un Google Agenda : le planning hebdomadaire d'une équipe de techniciens de maintenance de robots de traite. Analyse l'image de la page (positions et couleurs), pas seulement le texte.

RÈGLES DE LECTURE :
1. LÉGENDE (en haut à gauche) : chaque prénom ou nom a une couleur dédiée (bleu, marron, rouge, violet, vert, orange…). Le technicien d'un bloc ou d'un bandeau est identifié UNIQUEMENT par sa couleur, comparée à la légende. Pour la légende, chaque bandeau et chaque bloc, écris d'abord "couleur" (code hexadécimal #RRGGBB de son fond, tel que tu le vois), puis déduis-en le technicien de la légende dont la couleur est identique (attention à ne pas confondre marron et rouge, bleu et violet). Ne déduis jamais le technicien d'après le texte du bloc, sa position ou une habitude. Couleur absente de la légende ou douteuse : "technicienNom" vide.
2. DATES : la période écrite en haut à droite (ex. « lun. 4 janv. – ven. 8 janv. 2027 ») donne la date exacte de chaque colonne, au format YYYY-MM-DD. Les en-têtes de colonnes peuvent être au format américain M/D : « lun. 1/4 » = 4 janvier.
3. BANDEAUX horizontaux en haut (toute la semaine) : un élément par technicien et par rôle hebdomadaire, le texte tel qu'écrit (ex. ENTRETIEN, DEPANNAGE, RECUP + CONTRAT, ASTREINTE + DEPANNAGE). Un bandeau n'est pas un créneau.
4. BLOCS QUOTIDIENS : un élément par bloc coloré. "heureDebut" et "heureFin" en 24 h HH:mm (8am → 08:00, 5:30pm → 17:30) ; si l'horaire n'est pas écrit, lis-le d'après la position du bloc sur la grille.
5. "titre" : nettoyé, mots coupés par les retours à la ligne recollés, casse normale et accents (« ENTRE TIEN DU BOIS LACTE » → « Entretien du Bois Lacté », « PREPA MER FORESTERIE » → « Prépa MER Foresterie »). Sans les horaires.
6. BINÔME : deux blocs côte à côte de couleurs différentes pour la même ferme = une entrée par technicien.
7. "type" : entretien, depannage, contrat, recup, compresseur, prepa_mer ou autre.

RAPPROCHEMENTS (listes ci-dessous) :
- "technicienId" : la clé T… du technicien correspondant au nom de la légende, sinon "".
- "fermeId" : la clé F… seulement si le titre désigne clairement une seule ferme de la liste ; sinon "". Ne force jamais un rapprochement.

N'invente rien : uniquement ce qui est visible. Si ce document n'est pas un planning, renvoie des tableaux vides.`;

const chaine = { type: "STRING" } as const;
const liste = (properties: Record<string, unknown>) => ({ type: "ARRAY", items: { type: "OBJECT", properties, required: Object.keys(properties), propertyOrdering: Object.keys(properties) } });
const SCHEMA = {
  type: "OBJECT",
  properties: {
    semaineDebut: chaine,
    legende: liste({ technicienNom: chaine, technicienId: chaine, couleur: chaine }),
    // La couleur est demandée avant le nom : le modèle la regarde avant d'attribuer.
    bandeaux: liste({ couleur: chaine, technicienNom: chaine, technicienId: chaine, role: chaine }),
    evenements: liste({ date: chaine, heureDebut: chaine, heureFin: chaine, couleur: chaine, technicienNom: chaine, technicienId: chaine, titre: chaine, fermeId: chaine, type: { type: "STRING", enum: [...TYPES_CRENEAU] } }),
  },
  required: ["semaineDebut", "legende", "bandeaux", "evenements"],
  propertyOrdering: ["semaineDebut", "legende", "bandeaux", "evenements"],
};

export type CodeErreurPlanning = "ia_saturee" | "ia_indisponible" | "ia_illisible" | "ia_trop_longue";
export type LecturePlanning = { ok: true; donnees: unknown } | { ok: false; erreur: CodeErreurPlanning };

type SortieGemini = { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };

export async function lirePlanningPdf(pdfBase64: string, { techniciens, fermes }: Reperes, cle: string, modele: string = MODELE_PLANNING): Promise<LecturePlanning> {
  const signal = AbortSignal.timeout(DELAI_MS);
  const debut = Date.now();
  const noms = (l: Reperes["fermes"]) => l.map((x) => `${x.cle} = ${x.nom}`).join("\n");
  const consigne = `${CONSIGNE}\n\nTECHNICIENS :\n${noms(techniciens)}\n\nFERMES :\n${noms(fermes)}`;
  const appeler = (m: string) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": cle },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: consigne }] },
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: "application/pdf", data: pdfBase64 } }, { text: "Voici le planning de la semaine. Renvoie l'objet JSON." }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: SCHEMA,
          // Les petits caractères et les couleurs d'une grille demandent une image nette.
          mediaResolution: "MEDIA_RESOLUTION_HIGH",
          ...(m === SECOURS ? {} : { thinkingConfig: { thinkingLevel: "minimal" } }),
        },
      }),
    });
  try {
    let brut = await appeler(modele);
    // Uniquement si le modèle n'existe plus.
    if (brut.status === 404) {
      await brut.body?.cancel();
      brut = await appeler(SECOURS);
    }
    if (!brut.ok) {
      console.error("planning : Gemini", brut.status, (await brut.text()).slice(0, 500));
      return { ok: false, erreur: brut.status === 429 ? "ia_saturee" : "ia_indisponible" };
    }
    const json = (await brut.json()) as SortieGemini;
    const sortie = (json.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
    console.info("planning : analyse terminée", { dureeMs: Date.now() - debut });
    try {
      return { ok: true, donnees: JSON.parse(sortie) as unknown };
    } catch {
      console.error("planning : réponse Gemini illisible");
      return { ok: false, erreur: "ia_illisible" };
    }
  } catch (e) {
    if (signal.aborted) return { ok: false, erreur: "ia_trop_longue" };
    console.error("planning : Gemini injoignable", e instanceof Error ? e.message : e);
    return { ok: false, erreur: "ia_indisponible" };
  }
}
