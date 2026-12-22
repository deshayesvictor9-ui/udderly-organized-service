// Feuille d'astreinte au format PDF, une page A4, sans encart de signature. Chargé à la demande.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { cartesKpi, enTete, finTable, ligneVide, MARGE, nomPropre, NUIT, optionsTable, piedDePage, SECOND, TEXTE } from "./pdf-commun";
import { formatDateCourte, formatDuree, LIBELLE_PERIODE, nomJour, totauxAstreinte, type DonneesAstreinte } from "./traite";

function dessiner(d: DonneesAstreinte, echelle: number, quand?: Date): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const periode = `Du ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`;
  let y = enTete(doc, { ...d, titre: "FEUILLE D'ASTREINTE", lignes: [periode] });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NUIT);
  doc.text(`Technicien : ${d.technicien}`, MARGE, y + 2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...SECOND);
  doc.text("Plage normale : Lun–Ven 8h–17h. Astreinte : avant 8h, après 17h, samedi et dimanche.", MARGE, y + 7.5);
  doc.setTextColor(...TEXTE);
  y += 12;

  const t = totauxAstreinte(d.lignes);
  autoTable(doc, {
    ...optionsTable(echelle),
    startY: y,
    head: [["Date", "Jour", "Ferme / Client", "Motif", "Début", "Fin", "Durée", "Type"]],
    body:
      d.lignes.length > 0
        ? d.lignes.map((l) => [formatDateCourte(l.date), nomJour(l.date), l.ferme || "-", l.motif || "-", l.debut || "-", l.fin || "-", formatDuree(l.minutes), LIBELLE_PERIODE[l.periode]])
        : ligneVide("Aucune ligne d'astreinte sur cette période.", 8),
    columnStyles: { 0: { cellWidth: 21 }, 1: { cellWidth: 19 }, 4: { cellWidth: 14, halign: "center" }, 5: { cellWidth: 14, halign: "center" }, 6: { cellWidth: 16, halign: "right", fontStyle: "bold" }, 7: { cellWidth: 20 } },
  });
  cartesKpi(doc, finTable(doc) + 5, [
    { libelle: "Total semaine (hors 8h–17h)", valeur: formatDuree(t.semaine) },
    { libelle: "Total week-end (sam / dim)", valeur: formatDuree(t.weekend) },
    { libelle: "Total général d'astreinte", valeur: formatDuree(t.total) },
  ]);
  piedDePage(doc, d.concession, quand);
  return doc;
}

/** Réduit la taille du tableau tant que la feuille ne tient pas sur une page A4. */
export function octetsAstreintePdf(d: DonneesAstreinte, quand?: Date): ArrayBuffer {
  let doc = dessiner(d, 1, quand);
  for (const echelle of [0.9, 0.8, 0.7, 0.6]) {
    if (doc.getNumberOfPages() === 1) break;
    doc = dessiner(d, echelle, quand);
  }
  return doc.output("arraybuffer");
}

export const genererAstreintePdf = (d: DonneesAstreinte): Blob => new Blob([octetsAstreintePdf(d)], { type: "application/pdf" });
export const nomFichierAstreinte = (d: DonneesAstreinte): string => ["astreinte", nomPropre(d.technicien), d.debut, d.fin].filter(Boolean).join("-") + ".pdf";
