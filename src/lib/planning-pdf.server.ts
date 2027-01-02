// Lecture du planning PDF, côté serveur. Un export vectoriel (Google Agenda) est lu exactement, forme par forme ;
// l'IA de Google (clé du propriétaire) ne sert que pour un scan ou une image.
import { TYPES_CRENEAU, type Reperes } from "./planning-regles";
import type { Boite, PagePdf } from "./planning-vectoriel";

type Matrice = [number, number, number, number, number, number];
const UNITE: Matrice = [1, 0, 0, 1, 0, 0];
/** `m` puis `base` : les coordonnées de `m` sont exprimées dans `base`. */
const composer = (base: Matrice, m: Matrice): Matrice => [
  base[0] * m[0] + base[2] * m[1],
  base[1] * m[0] + base[3] * m[1],
  base[0] * m[2] + base[2] * m[3],
  base[1] * m[2] + base[3] * m[3],
  base[0] * m[4] + base[2] * m[5] + base[4],
  base[1] * m[4] + base[3] * m[5] + base[5],
];
const point = (m: Matrice, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const;
const matrice = (v: unknown): Matrice | null => {
  const t = (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as ArrayLike<unknown>) : []) as number[];
  return t.length === 6 ? (t as Matrice) : null;
};

function boite(m: Matrice, x0: number, y0: number, x1: number, y1: number): Boite {
  const coins = [point(m, x0, y0), point(m, x1, y0), point(m, x0, y1), point(m, x1, y1)];
  const xs = coins.map((c) => c[0]);
  const ys = coins.map((c) => c[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Les sous-tracés d'un chemin PDF.js (0 aller, 1 ligne, 2 courbe, 3 quadratique, 4 fermer) : un rectangle chacun. */
function contours(donnees: ArrayLike<number>): [number, number, number, number][] {
  const taille = [2, 2, 6, 4, 0];
  const rendus: [number, number, number, number][] = [];
  let b: [number, number, number, number] | null = null;
  for (let i = 0; i < donnees.length; ) {
    const op = donnees[i++]!;
    const n = taille[op];
    if (n === undefined) return [];
    if (op === 0 && b) {
      rendus.push(b);
      b = null;
    }
    for (let k = 0; k < n; k += 2) {
      const x = donnees[i + k]!;
      const y = donnees[i + k + 1]!;
      b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
    }
    i += n;
  }
  if (b) rendus.push(b);
  return rendus;
}

const hexa = (args: unknown[]): string | null => {
  if (typeof args[0] === "string") return /^#[0-9a-f]{6}$/i.test(args[0]) ? args[0].toLowerCase() : null;
  const rvb = args.slice(0, 3);
  return rvb.length === 3 && rvb.every((v) => typeof v === "number") ? `#${(rvb as number[]).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}` : null;
};

/** Formes remplies, traits et textes (avec leur couleur) de la première page, origine en haut à gauche. */
export async function extrairePage(octets: Uint8Array): Promise<PagePdf> {
  const { getResolvedPDFJS } = await import("unpdf");
  const pdfjs = await getResolvedPDFJS();
  const tache = pdfjs.getDocument({ data: octets, disableFontFace: true, verbosity: 0 });
  try {
    const page = await (await tache.promise).getPage(1);
    const vue = page.getViewport({ scale: 1 });
    const { fnArray, argsArray } = await page.getOperatorList();
    const O = pdfjs.OPS;
    const remplis = new Set<number>([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke]);
    const traces = new Set<number>([O.stroke, O.closeStroke]);
    const resultat: PagePdf = { largeur: vue.width, hauteur: vue.height, formes: [], traits: [], textes: [] };

    let etat = { ctm: (matrice(vue.transform) ?? UNITE) as Matrice, fond: "#000000" as string | null, corps: 0, interligne: 0, lettres: 0, espaces: 0, echelle: 1, montee: 0 };
    const pile: (typeof etat)[] = [];
    let texte: Matrice = UNITE;
    let ligne: Matrice = UNITE;
    const avancer = (x: number, y: number) => {
      ligne = composer(ligne, [1, 0, 0, 1, x, y]);
      texte = ligne;
    };

    for (let i = 0; i < fnArray.length; i++) {
      const op = fnArray[i]!;
      const args = (argsArray[i] ?? []) as unknown[];
      const nombre = (n = 0) => Number(args[n] ?? 0);
      if (op === O.save) pile.push({ ...etat });
      else if (op === O.restore || op === O.paintFormXObjectEnd) etat = pile.pop() ?? etat;
      else if (op === O.paintFormXObjectBegin) {
        pile.push({ ...etat });
        const m = matrice(args[0]);
        if (m) etat.ctm = composer(etat.ctm, m);
      } else if (op === O.transform) etat.ctm = composer(etat.ctm, matrice(args) ?? UNITE);
      else if (op === O.setFillRGBColor) etat.fond = hexa(args);
      else if (op === O.setFillColorN || op === O.setFillTransparent) etat.fond = null;
      else if (op === O.beginText) texte = ligne = UNITE;
      else if (op === O.setTextMatrix) texte = ligne = matrice(args[0]) ?? matrice(args) ?? UNITE;
      else if (op === O.moveText) avancer(nombre(0), nombre(1));
      else if (op === O.setLeading) etat.interligne = nombre();
      else if (op === O.setLeadingMoveText) {
        etat.interligne = -nombre(1);
        avancer(nombre(0), nombre(1));
      } else if (op === O.nextLine) avancer(0, -etat.interligne);
      else if (op === O.setFont) etat.corps = nombre(1);
      else if (op === O.setCharSpacing) etat.lettres = nombre();
      else if (op === O.setWordSpacing) etat.espaces = nombre();
      else if (op === O.setHScale) etat.echelle = nombre() / 100;
      else if (op === O.setTextRise) etat.montee = nombre();
      else if (op === O.showText) {
        let lu = "";
        let avance = 0;
        for (const g of (args[0] ?? []) as (number | { unicode?: string; width?: number; isSpace?: boolean } | null)[]) {
          if (typeof g === "number") {
            if (g < -180 && lu && !lu.endsWith(" ")) lu += " ";
            avance -= (g / 1000) * etat.corps * etat.echelle;
          } else if (g) {
            lu += g.unicode ?? "";
            avance += (((g.width ?? 0) / 1000) * etat.corps + etat.lettres + (g.isSpace ? etat.espaces : 0)) * etat.echelle;
          }
        }
        const m = composer(etat.ctm, texte);
        const [x, y] = point(m, 0, etat.montee);
        if (lu) resultat.textes.push({ x, y, l: Math.abs(avance) * Math.hypot(m[0], m[1]), taille: Math.abs(etat.corps) * Math.hypot(m[2], m[3]), texte: lu, couleur: etat.fond ?? "#000000" });
        texte = composer(texte, [1, 0, 0, 1, avance, 0]);
      } else if (op === O.constructPath) {
        const peinture = nombre(0);
        const plein = remplis.has(peinture) && etat.fond;
        if (!plein && !traces.has(peinture)) continue;
        const chemin = (args[1] as (ArrayLike<number> | null)[] | undefined)?.[0];
        const limites = args[2] as ArrayLike<number> | null | undefined;
        const boites = chemin ? contours(chemin) : [];
        if (boites.length === 0 && limites) boites.push([limites[0]!, limites[1]!, limites[2]!, limites[3]!]);
        for (const b of boites) {
          const forme = boite(etat.ctm, ...b);
          if (plein) resultat.formes.push({ ...forme, couleur: etat.fond! });
          else resultat.traits.push(forme);
        }
      }
    }
    return resultat;
  } finally {
    await tache.destroy();
  }
}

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
