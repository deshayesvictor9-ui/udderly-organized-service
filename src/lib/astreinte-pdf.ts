// Feuille d'astreinte au format PDF, une page A4, sans encart de signature. Chargé à la demande.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ARDOISE, dessinerEnTete, finTable, GRIS, MARGE, MARINE, nomPropre, piedDePage, type RVB } from "./pdf-commun";
import { formatDateCourte, formatDuree, LIBELLE_PERIODE, nomJour, totauxAstreinte, type DonneesAstreinte } from "./traite";

function dessiner(d: DonneesAstreinte, echelle: number): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const periode = `Du ${formatDateCourte(d.debut)} au ${formatDateCourte(d.fin)}`;
  dessinerEnTete(doc, { ...d, titre: "Feuille d'astreinte", droite: periode }, echelle);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13 * echelle);
  doc.text(`Technicien : ${d.technicien}`, MARGE, 40);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5 * echelle);
  doc.text(periode, MARGE, 46);
  doc.setTextColor(...GRIS);
  doc.text("Plage normale : Lun–Ven 8h–17h. Astreinte : avant 8h, après 17h, samedi et dimanche.", MARGE, 51.5);
  doc.setTextColor(0, 0, 0);

  const t = totauxAstreinte(d.lignes);
  const base = { fontSize: 9.5 * echelle, cellPadding: 1.8 * echelle, textColor: [0, 0, 0] as RVB, lineColor: ARDOISE, lineWidth: 0.2, overflow: "linebreak" as const };
  autoTable(doc, {
    startY: 56,
    margin: { left: MARGE, right: MARGE, bottom: 14 },
    theme: "grid",
    styles: base,
    headStyles: { fillColor: MARINE, textColor: [255, 255, 255], fontStyle: "bold" },
    head: [["Date", "Jour", "Ferme / Client", "Motif", "Début", "Fin", "Durée", "Type"]],
    body:
      d.lignes.length > 0
        ? d.lignes.map((l) => [formatDateCourte(l.date), nomJour(l.date), l.ferme || "-", l.motif || "-", l.debut || "-", l.fin || "-", formatDuree(l.minutes), LIBELLE_PERIODE[l.periode]])
        : [[{ content: "Aucune ligne d'astreinte sur cette période.", colSpan: 8, styles: { textColor: GRIS } }]],
    columnStyles: { 0: { cellWidth: 21 }, 1: { cellWidth: 19 }, 4: { cellWidth: 14, halign: "center" }, 5: { cellWidth: 14, halign: "center" }, 6: { cellWidth: 15, halign: "right" }, 7: { cellWidth: 19 } },
  });
  autoTable(doc, {
    startY: finTable(doc) + 4 * echelle,
    margin: { left: MARGE, right: MARGE, bottom: 14 },
    theme: "grid",
    styles: { ...base, fontSize: 11 * echelle, fontStyle: "bold", halign: "center" },
    headStyles: { fillColor: ARDOISE, textColor: MARINE, fontStyle: "bold" },
    head: [["Total Semaine (hors 8h–17h)", "Total Week-end (Sam / Dim)", "Total général d'astreinte"]],
    body: [[formatDuree(t.semaine), formatDuree(t.weekend), formatDuree(t.total)]],
  });
  piedDePage(doc, "Feuille d'astreinte générée avec Lait's Track");
  return doc;
}

/** Réduit la taille du texte tant que la feuille ne tient pas sur une page A4. */
export function octetsAstreintePdf(d: DonneesAstreinte): ArrayBuffer {
  let doc = dessiner(d, 1);
  for (const echelle of [0.9, 0.8, 0.7, 0.6]) {
    if (doc.getNumberOfPages() === 1) break;
    doc = dessiner(d, echelle);
  }
  return doc.output("arraybuffer");
}

export const genererAstreintePdf = (d: DonneesAstreinte): Blob => new Blob([octetsAstreintePdf(d)], { type: "application/pdf" });
export const nomFichierAstreinte = (d: DonneesAstreinte): string => ["astreinte", nomPropre(d.technicien), d.debut, d.fin].filter(Boolean).join("-") + ".pdf";
