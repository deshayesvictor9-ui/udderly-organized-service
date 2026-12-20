// Bilan annuel d'une ferme au format PDF (document client). Chargé à la demande.
// Son contenu vient de donneesBilan : les notes entre techs n'y figurent jamais.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ARDOISE, dessinerEnTete, finTable, GRIS, MARGE, MARINE, nomPropre, piedDePage, type RVB } from "./pdf-commun";
import { formatDateCourte, formatDuree, type DonneesBilan } from "./traite";

export function octetsBilanPdf(d: DonneesBilan): ArrayBuffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  dessinerEnTete(doc, { ...d, titre: `Bilan annuel ${d.annee}`, droite: "Suivi des interventions" });
  const marges = { left: MARGE, right: MARGE, top: 15, bottom: 16 };
  const base = { fontSize: 9.5, cellPadding: 1.8, textColor: [0, 0, 0] as RVB, lineColor: ARDOISE, lineWidth: 0.2, overflow: "linebreak" as const };
  const titre = { fillColor: ARDOISE, textColor: MARINE, fontStyle: "bold" as const };
  const tete = { fillColor: MARINE, textColor: [255, 255, 255] as RVB, fontStyle: "bold" as const };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(d.ferme || "Ferme", MARGE, 41);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...GRIS);
  doc.text([d.ville, `Année ${d.annee}`].filter(Boolean).join(" · "), MARGE, 47);
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 52,
    margin: marges,
    theme: "grid",
    styles: { ...base, fontSize: 12, fontStyle: "bold", halign: "center" },
    headStyles: titre,
    head: [["Maintenances préventives", "Dépannages", "Temps total de dépannage"]],
    body: [[String(d.preventifs), String(d.depannages), formatDuree(d.minutesDepannage)]],
  });
  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: "ÉQUIPEMENTS SUIVIS", colSpan: 2, styles: titre }], ["Équipement", "Modèle / n° de série"]],
    body: d.equipements.length > 0 ? d.equipements.map((e) => [e.nom, e.detail || "-"]) : [[{ content: "Aucun équipement.", colSpan: 2, styles: { textColor: GRIS } }]],
    columnStyles: { 0: { cellWidth: 60 } },
  });
  if (d.suivi && d.suivi.length > 0) {
    autoTable(doc, {
      startY: finTable(doc) + 5,
      margin: marges,
      theme: "grid",
      styles: base,
      headStyles: tete,
      head: [[{ content: "SUIVI DES ENTRETIENS ET CONTRÔLES", colSpan: 3, styles: titre }], ["Suivi", "Dernier", "Prochaine échéance"]],
      body: d.suivi.map((l) => [l.libelle, l.dernier, l.prochain]),
      columnStyles: { 1: { cellWidth: 45 }, 2: { cellWidth: 45 } },
    });
  }
  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: `INTERVENTIONS ${d.annee}`, colSpan: 6, styles: titre }], ["Date", "Équipement", "Type", "Technicien", "Temps", "Résumé"]],
    body:
      d.lignes.length > 0
        ? d.lignes.map((l) => [formatDateCourte(l.date), l.equipement, l.libelle, l.technicien, l.temps || "-", l.resume || "-"])
        : [[{ content: "Aucune intervention cette année.", colSpan: 6, styles: { textColor: GRIS } }]],
    columnStyles: { 0: { cellWidth: 21 }, 1: { cellWidth: 26 }, 2: { cellWidth: 27 }, 3: { cellWidth: 27 }, 4: { cellWidth: 15 } },
  });
  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: "SYNTHÈSE DES PIÈCES REMPLACÉES", colSpan: 3, styles: titre }], ["Référence", "Désignation", "Quantité"]],
    body: d.pieces.length > 0 ? d.pieces.map((p) => [p.reference, p.designation || "-", String(p.quantite)]) : [[{ content: "Aucune pièce remplacée.", colSpan: 3, styles: { textColor: GRIS } }]],
    columnStyles: { 0: { cellWidth: 45 }, 2: { cellWidth: 24, halign: "center" } },
  });
  piedDePage(doc, "Bilan généré avec Lait's Track");
  return doc.output("arraybuffer");
}

export const genererBilanPdf = (d: DonneesBilan): Blob => new Blob([octetsBilanPdf(d)], { type: "application/pdf" });
export const nomFichierBilan = (d: DonneesBilan): string => ["bilan", String(d.annee), nomPropre(d.ferme)].filter(Boolean).join("-") + ".pdf";
