// Charte commune à tous les PDF (rapport d'intervention, bilan client, bilan annuel, feuille d'astreinte) :
// A4 portrait, vectoriel, sobre et économe en encre. En-tête, titres de section, encadrés, tableaux, pied de page.
import type { jsPDF } from "jspdf";
import type { UserOptions } from "jspdf-autotable";

export type RVB = [number, number, number];
export const BLEU: RVB = [0, 75, 147];
export const NUIT: RVB = [0, 49, 102];
export const CYAN: RVB = [0, 136, 206];
export const TEXTE: RVB = [30, 41, 59];
export const SECOND: RVB = [100, 116, 139];
export const FOND: RVB = [244, 247, 251];
export const BORD: RVB = [203, 213, 225];
export const ZEBRE: RVB = [248, 250, 252];
export const ROUGE: RVB = [220, 38, 38];
export const VERT: RVB = [5, 150, 105];
export const AMBRE: RVB = [217, 119, 6];
export const BLANC: RVB = [255, 255, 255];

export const LARGEUR = 210;
export const MARGE = 15;
export const UTILE = LARGEUR - 2 * MARGE;
/** Haut du contenu sur les pages de suite, et limite basse avant le pied de page. */
export const HAUT = 16;
export const BAS = 278;

/** Caractères que la police du PDF ne sait pas écrire : espaces fines, flèches, signe moins typographique. */
export function net(texte: string): string {
  return texte
    .replace(/[\u202F\u00A0\u2009\u2007]/g, " ")
    .replace(/[→➜➔]/g, "->")
    .replace(/−/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\t/g, "    ");
}

const lignesDe = (doc: jsPDF, texte: string, largeur: number): string[] => doc.splitTextToSize(net(texte), largeur) as string[];
/** Hauteur d'une ligne de texte, en mm, pour une taille en points. */
const interligne = (taille: number): number => taille * 0.3528 * 1.38;

/** Passe à la page suivante si `hauteur` ne tient plus avant le pied de page. */
export function assurer(doc: jsPDF, y: number, hauteur: number): number {
  if (y + hauteur <= BAS) return y;
  doc.addPage();
  return HAUT;
}

export type Badge = { texte: string; couleur: RVB };
export type EnTete = {
  concession: string;
  adresse: string;
  telephone: string;
  logo?: string;
  /** Titre du cartouche de droite, en majuscules. */
  titre: string;
  /** Lignes du cartouche (date, référence, période…) ; la première est mise en avant. */
  lignes: string[];
  badges?: Badge[];
};

/**
 * En-tête : à gauche le logo (facultatif, jamais bloquant), la concession et ses coordonnées ;
 * à droite le cartouche du document. Renvoie la position du contenu qui suit.
 */
export function enTete(doc: jsPDF, e: EnTete): number {
  const haut = 12;
  const largeurCartouche = 70;
  const xCartouche = LARGEUR - MARGE - largeurCartouche;

  // Cartouche : mesuré d'abord, dessiné ensuite.
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  const badges = (e.badges ?? []).map((b) => ({ ...b, texte: net(b.texte), largeur: doc.getTextWidth(net(b.texte)) + 5 }));
  const rangs: (typeof badges)[] = [];
  for (const b of badges) {
    const rang = rangs[rangs.length - 1];
    if (rang && rang.reduce((s, x) => s + x.largeur + 1.5, 0) + b.largeur <= largeurCartouche - 8) rang.push(b);
    else rangs.push([b]);
  }
  const lignes = e.lignes.filter(Boolean);
  const hauteurCartouche = 10.5 + lignes.length * 4.6 + rangs.length * 6.4 + 2;
  doc.setFillColor(...FOND);
  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.2);
  doc.roundedRect(xCartouche, haut, largeurCartouche, hauteurCartouche, 1.5, 1.5, "FD");
  doc.setFillColor(...BLEU);
  doc.rect(xCartouche, haut, 1.6, hauteurCartouche, "F");
  doc.setTextColor(...BLEU);
  doc.setFontSize(11);
  doc.text(net(e.titre), xCartouche + 5, haut + 7);
  let y = haut + 12;
  lignes.forEach((ligne, n) => {
    doc.setFont("helvetica", n === 0 ? "bold" : "normal");
    doc.setFontSize(n === 0 ? 10 : 8.5);
    doc.setTextColor(...(n === 0 ? TEXTE : SECOND));
    doc.text(lignesDe(doc, ligne, largeurCartouche - 9)[0] ?? "", xCartouche + 5, y);
    y += 4.6;
  });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  for (const rang of rangs) {
    let x = xCartouche + 5;
    for (const b of rang) {
      doc.setFillColor(...b.couleur);
      doc.roundedRect(x, y - 3.4, b.largeur, 5, 1, 1, "F");
      doc.setTextColor(...BLANC);
      doc.text(b.texte, x + 2.5, y + 0.2);
      x += b.largeur + 1.5;
    }
    y += 6.4;
  }

  // Concession : logo, nom, coordonnées (adresse sur deux lignes au plus, téléphone toujours sur sa ligne).
  let gauche = MARGE;
  if (e.logo) {
    try {
      const image = doc.getImageProperties(e.logo);
      const k = Math.min(22 / image.width, 20 / image.height);
      doc.addImage(e.logo, image.fileType, MARGE, haut + (20 - image.height * k) / 2, image.width * k, image.height * k);
      gauche = MARGE + image.width * k + 4;
    } catch {
      gauche = MARGE;
    }
  }
  const largeurGauche = xCartouche - 6 - gauche;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...NUIT);
  doc.text(lignesDe(doc, e.concession.trim() || "Lait's Track", largeurGauche)[0] ?? "", gauche, haut + 6.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...SECOND);
  const adresse = e.adresse.replace(/\s*[\r\n]+\s*/g, ", ").trim();
  const visibles = adresse ? lignesDe(doc, adresse, largeurGauche) : [];
  const coupees = visibles.slice(0, 2);
  if (visibles.length > 2 && coupees[1]) coupees[1] = `${coupees[1].slice(0, -1).trimEnd()}…`;
  let yGauche = haut + 12;
  for (const ligne of [...coupees, e.telephone.trim() ? `Tél. ${net(e.telephone.trim())}` : ""].filter(Boolean)) {
    doc.text(ligne, gauche, yGauche);
    yGauche += 4.1;
  }

  const bas = Math.max(haut + hauteurCartouche, haut + 20, yGauche - 2) + 4.5;
  doc.setDrawColor(...BLEU);
  doc.setLineWidth(0.7);
  doc.line(MARGE, bas, LARGEUR - MARGE, bas);
  doc.setDrawColor(...CYAN);
  doc.setLineWidth(0.25);
  doc.line(MARGE, bas + 1.1, LARGEUR - MARGE, bas + 1.1);
  doc.setTextColor(...TEXTE);
  return bas + 8;
}

/** Sous-titre en petites majuscules avec son filet bleu ; `reserve` : hauteur qui doit tenir sous le titre sur la même page. */
export function titreSection(doc: jsPDF, y: number, titre: string, reserve = 12): number {
  const depart = assurer(doc, y + 2, 7 + reserve);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...BLEU);
  doc.text(net(titre), MARGE, depart + 3);
  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.2);
  doc.line(MARGE, depart + 5, LARGEUR - MARGE, depart + 5);
  doc.setDrawColor(...BLEU);
  doc.setLineWidth(0.6);
  doc.line(MARGE, depart + 5, MARGE + 16, depart + 5);
  doc.setTextColor(...TEXTE);
  return depart + 8;
}

export type LigneInfo = { libelle: string; valeur: string; couleur?: RVB; gras?: boolean; taille?: number };

/** Deux encadrés côte à côte (libellé gris, valeur), de même hauteur. */
export function grilleInfos(doc: jsPDF, y: number, colonnes: [{ titre: string; lignes: LigneInfo[] }, { titre: string; lignes: LigneInfo[] }]): number {
  const ecart = 5;
  const largeur = (UTILE - ecart) / 2;
  const marge = 3.6;
  const libelle = 24;
  const mesures = colonnes.map((c) =>
    c.lignes.map((l) => {
      const taille = l.taille ?? 9.5;
      doc.setFont("helvetica", l.gras ? "bold" : "normal");
      doc.setFontSize(taille);
      return { ...l, taille, pas: interligne(taille), texte: lignesDe(doc, l.valeur || "-", largeur - 2 * marge - (l.libelle ? libelle : 0)) };
    }),
  );
  const hauteurs = mesures.map((lignes) => 9.5 + lignes.reduce((s, l) => s + l.texte.length * l.pas + 1.4, 0) + 1.5);
  const hauteur = Math.max(...hauteurs);
  const depart = assurer(doc, y, hauteur);
  mesures.forEach((lignes, n) => {
    const x = MARGE + n * (largeur + ecart);
    doc.setFillColor(...FOND);
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, depart, largeur, hauteur, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...BLEU);
    doc.text(net(colonnes[n]?.titre ?? ""), x + marge, depart + 5.6);
    let yLigne = depart + 9.5;
    for (const l of lignes) {
      if (l.libelle) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(...SECOND);
        doc.text(net(l.libelle), x + marge, yLigne + l.pas * 0.72);
      }
      doc.setFont("helvetica", l.gras ? "bold" : "normal");
      doc.setFontSize(l.taille);
      doc.setTextColor(...(l.couleur ?? TEXTE));
      l.texte.forEach((t, k) => doc.text(t, x + marge + (l.libelle ? libelle : 0), yLigne + l.pas * (k + 0.72)));
      yLigne += l.texte.length * l.pas + 1.4;
    }
  });
  doc.setTextColor(...TEXTE);
  return depart + hauteur + 4;
}

/** Bandeau fin sur toute la largeur (présence du client) : contour et texte de couleur, fond très léger. */
export function bandeau(doc: jsPDF, y: number, texte: string, couleur: RVB, fond: RVB): number {
  const depart = assurer(doc, y, 10);
  doc.setFillColor(...fond);
  doc.setDrawColor(...couleur);
  doc.setLineWidth(0.4);
  doc.roundedRect(MARGE, depart, UTILE, 9, 1.5, 1.5, "FD");
  doc.setFillColor(...couleur);
  doc.circle(MARGE + 5.2, depart + 4.5, 1.3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...couleur);
  doc.text(net(texte), MARGE + 9.5, depart + 5.9);
  doc.setTextColor(...TEXTE);
  return depart + 13;
}

/**
 * Encadré de texte libre sur plusieurs lignes, qui se poursuit proprement sur les pages suivantes.
 * `barre` : filet épais à gauche (compte-rendu) ; `fond` : encadré secondaire discret.
 */
export function blocTexte(doc: jsPDF, y: number, texte: string, style: { barre?: RVB; fond?: RVB; couleur?: RVB; taille?: number } = {}): number {
  const taille = style.taille ?? 9.5;
  const marge = 3.4;
  const retrait = style.barre ? 2.2 : 0;
  const pas = interligne(taille);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(taille);
  const lignes = lignesDe(doc, texte.trim() || "-", UTILE - 2 * marge - retrait);
  let position = y;
  let rang = 0;
  while (rang < lignes.length) {
    const place = Math.floor((BAS - position - 2 * marge) / pas);
    if (place < Math.min(3, lignes.length - rang)) {
      doc.addPage();
      position = HAUT;
      continue;
    }
    const nombre = Math.min(place, lignes.length - rang);
    const hauteur = nombre * pas + 2 * marge;
    doc.setFillColor(...(style.fond ?? BLANC));
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.2);
    doc.rect(MARGE, position, UTILE, hauteur, "FD");
    if (style.barre) {
      doc.setFillColor(...style.barre);
      doc.rect(MARGE, position, 1.4, hauteur, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(taille);
    doc.setTextColor(...(style.couleur ?? TEXTE));
    for (let k = 0; k < nombre; k++) doc.text(lignes[rang + k] ?? "", MARGE + marge + retrait, position + marge + pas * (k + 0.74));
    position += hauteur;
    rang += nombre;
    if (rang < lignes.length) {
      doc.addPage();
      position = HAUT;
    }
  }
  doc.setTextColor(...TEXTE);
  return position + 3;
}

/** Mention discrète en italique (« Aucune pièce… »). */
export function mention(doc: jsPDF, y: number, texte: string): number {
  const depart = assurer(doc, y, 7);
  doc.setFont("helvetica", "italic");
  doc.setFontSize(9);
  doc.setTextColor(...SECOND);
  doc.text(net(texte), MARGE, depart + 3.5);
  doc.setTextColor(...TEXTE);
  return depart + 8;
}

export type Carte = { libelle: string; valeur: string; detail?: string; couleur?: RVB };

/** Ligne de cartes d'indicateurs alignées (4 à 5). */
export function cartesKpi(doc: jsPDF, y: number, cartes: Carte[]): number {
  const ecart = 3;
  const largeur = (UTILE - ecart * (cartes.length - 1)) / cartes.length;
  const hauteur = 23;
  const depart = assurer(doc, y, hauteur);
  cartes.forEach((c, n) => {
    const x = MARGE + n * (largeur + ecart);
    const centre = x + largeur / 2;
    doc.setFillColor(...FOND);
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.2);
    doc.rect(x, depart, largeur, hauteur, "FD");
    doc.setFillColor(...BLEU);
    doc.rect(x, depart, largeur, 1.1, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(...SECOND);
    doc.text(lignesDe(doc, c.libelle.toUpperCase(), largeur - 3)[0] ?? "", centre, depart + 6, { align: "center" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...NUIT);
    doc.text(net(c.valeur), centre, depart + 13.8, { align: "center" });
    if (c.detail) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(...(c.couleur ?? SECOND));
      lignesDe(doc, c.detail, largeur - 3)
        .slice(0, 2)
        .forEach((t, k) => doc.text(t, centre, depart + 18 + k * 2.9, { align: "center" }));
    }
  });
  doc.setTextColor(...TEXTE);
  return depart + hauteur + 4;
}

/** Réglages communs des tableaux : en-tête bleu nuit, lignes zébrées, bordures fines, reprise propre sur la page suivante. */
export function optionsTable(echelle = 1): Pick<UserOptions, "margin" | "theme" | "styles" | "headStyles" | "bodyStyles" | "alternateRowStyles" | "rowPageBreak" | "didParseCell"> {
  return {
    margin: { left: MARGE, right: MARGE, top: HAUT, bottom: 297 - BAS },
    theme: "grid",
    styles: { font: "helvetica", fontSize: 9 * echelle, cellPadding: { top: 1.9 * echelle, bottom: 1.9 * echelle, left: 2.2, right: 2.2 }, textColor: TEXTE, lineColor: BORD, lineWidth: 0.1, overflow: "linebreak", valign: "middle" },
    headStyles: { fillColor: NUIT, textColor: BLANC, fontStyle: "bold", fontSize: 8.5 * echelle, lineColor: NUIT },
    bodyStyles: { fillColor: BLANC },
    alternateRowStyles: { fillColor: ZEBRE },
    rowPageBreak: "avoid",
    didParseCell: (c) => {
      c.cell.text = c.cell.text.map(net);
    },
  };
}

/** Ligne unique d'un tableau vide (« Aucune… »). */
export const ligneVide = (texte: string, colonnes: number) => [[{ content: texte, colSpan: colonnes, styles: { textColor: SECOND, fontStyle: "italic" as const } }]];

export const finTable = (doc: jsPDF): number => (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;

const deux = (n: number): string => String(n).padStart(2, "0");

/** Pied de page répété sur chaque page : filet gris, mention de génération à gauche, « Page X / Y » à droite. */
export function piedDePage(doc: jsPDF, concession: string, quand: Date = new Date()): void {
  const date = `${deux(quand.getDate())}/${deux(quand.getMonth() + 1)}/${quand.getFullYear()} à ${deux(quand.getHours())}:${deux(quand.getMinutes())}`;
  const nom = concession.trim();
  const texte = net(`Document généré via Lait's Track${nom ? ` — ${nom}` : ""} le ${date}`);
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...BORD);
    doc.setLineWidth(0.2);
    doc.line(MARGE, 284, LARGEUR - MARGE, 284);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...SECOND);
    doc.text(lignesDe(doc, texte, UTILE - 28)[0] ?? "", MARGE, 288.5);
    doc.text(`Page ${page} / ${pages}`, LARGEUR - MARGE, 288.5, { align: "right" });
  }
}

export const nomPropre = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
