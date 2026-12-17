// Éléments partagés par les PDF secondaires (feuille d'astreinte, bilan annuel) : couleurs et en-tête de concession.
import type { jsPDF } from "jspdf";

export type RVB = [number, number, number];
export const MARINE: RVB = [0, 75, 147];
export const BLEU_CLAIR: RVB = [0, 136, 206];
export const ARDOISE: RVB = [220, 229, 240];
export const GRIS: RVB = [95, 105, 120];
export const LARGEUR = 210;
export const MARGE = 15;

export type EnTete = { concession: string; adresse: string; telephone: string; logo?: string; titre: string; droite: string };

/** Bandeau bleu : logo (facultatif, jamais bloquant), concession, coordonnées, titre du document. */
export function dessinerEnTete(doc: jsPDF, e: EnTete, echelle = 1): void {
  doc.setFillColor(...MARINE);
  doc.rect(0, 0, LARGEUR, 30, "F");
  doc.setTextColor(255, 255, 255);
  let gauche = MARGE;
  if (e.logo) {
    try {
      const image = doc.getImageProperties(e.logo);
      const k = Math.min(20 / image.width, 20 / image.height);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(MARGE, 4, 22, 22, 2, 2, "F");
      doc.addImage(e.logo, image.fileType, MARGE + 1 + (20 - image.width * k) / 2, 5 + (20 - image.height * k) / 2, image.width * k, image.height * k);
      gauche = MARGE + 26;
    } catch {
      gauche = MARGE;
    }
  }
  const largeurTitre = LARGEUR - MARGE - gauche - 70;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(19 * echelle);
  doc.text((doc.splitTextToSize(e.concession || "Concession", largeurTitre) as string[])[0] ?? "", gauche, 10.5);
  doc.setFontSize(13 * echelle);
  doc.text(e.titre, LARGEUR - MARGE, 10.5, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5 * echelle);
  doc.text(e.droite, LARGEUR - MARGE, 17, { align: "right" });
  doc.setFontSize(9 * echelle);
  const adresse = e.adresse.replace(/\s*[\r\n]+\s*/g, ", ").trim();
  const lignes = adresse ? (doc.splitTextToSize(adresse, largeurTitre) as string[]).slice(0, 2) : [];
  let y = 16;
  for (const ligne of [...lignes, e.telephone.trim() ? `Tél. ${e.telephone.trim()}` : ""].filter(Boolean)) {
    doc.text(ligne, gauche, y);
    y += 4.3;
  }
  doc.setTextColor(0, 0, 0);
}

export function piedDePage(doc: jsPDF, texte: string): void {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GRIS);
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.text(texte, MARGE, 290);
    if (pages > 1) doc.text(`${page} / ${pages}`, LARGEUR - MARGE, 290, { align: "right" });
  }
}

export const finTable = (doc: jsPDF): number => (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;

export const nomPropre = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
