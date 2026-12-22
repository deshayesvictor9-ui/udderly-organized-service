// Bilan annuel d'une ferme au format PDF (document client). Chargé à la demande.
// Son contenu vient de donneesBilan : les notes entre techs n'y figurent jamais.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { cartesKpi, enTete, finTable, ligneVide, MARGE, nomPropre, NUIT, optionsTable, piedDePage, SECOND, TEXTE, titreSection } from "./pdf-commun";
import { formatDateCourte, formatDuree, type DonneesBilan } from "./traite";

export function octetsBilanPdf(d: DonneesBilan, quand?: Date): ArrayBuffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const table = optionsTable();
  let y = enTete(doc, { ...d, titre: `Bilan annuel ${d.annee}`, lignes: ["Suivi des interventions"] });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...NUIT);
  doc.text(d.ferme || "Ferme", MARGE, y + 3);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...SECOND);
  doc.text([d.ville, `Année ${d.annee}`].filter(Boolean).join(" · "), MARGE, y + 8.5);
  doc.setTextColor(...TEXTE);
  y = cartesKpi(doc, y + 13, [
    { libelle: "Maintenances préventives", valeur: String(d.preventifs) },
    { libelle: "Dépannages", valeur: String(d.depannages) },
    { libelle: "Temps total de dépannage", valeur: formatDuree(d.minutesDepannage) },
  ]);

  y = titreSection(doc, y, "ÉQUIPEMENTS SUIVIS", 18);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [["Équipement", "Modèle / n° de série"]],
    body: d.equipements.length > 0 ? d.equipements.map((e) => [e.nom, e.detail || "-"]) : ligneVide("Aucun équipement.", 2),
    columnStyles: { 0: { cellWidth: 60, fontStyle: "bold" } },
  });
  if (d.suivi && d.suivi.length > 0) {
    y = titreSection(doc, finTable(doc) + 3, "SUIVI DES ENTRETIENS ET CONTRÔLES", 18);
    autoTable(doc, {
      ...table,
      startY: y,
      head: [["Suivi", "Dernier", "Prochaine échéance"]],
      body: d.suivi.map((l) => [l.libelle, l.dernier, l.prochain]),
      columnStyles: { 0: { fontStyle: "bold" }, 1: { cellWidth: 45 }, 2: { cellWidth: 45 } },
    });
  }
  y = titreSection(doc, finTable(doc) + 3, `INTERVENTIONS ${d.annee}`, 20);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [["Date", "Équipement", "Type", "Technicien", "Temps", "Résumé"]],
    body: d.lignes.length > 0 ? d.lignes.map((l) => [formatDateCourte(l.date), l.equipement, l.libelle, l.technicien, l.temps || "-", l.resume || "-"]) : ligneVide("Aucune intervention cette année.", 6),
    columnStyles: { 0: { cellWidth: 21 }, 1: { cellWidth: 26 }, 2: { cellWidth: 27 }, 3: { cellWidth: 27 }, 4: { cellWidth: 15 } },
    rowPageBreak: "auto",
  });
  y = titreSection(doc, finTable(doc) + 3, "SYNTHÈSE DES PIÈCES REMPLACÉES", 18);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [["Référence", "Désignation", "Qté"]],
    body: d.pieces.length > 0 ? d.pieces.map((p) => [p.reference, p.designation || "-", String(p.quantite)]) : ligneVide("Aucune pièce remplacée.", 3),
    columnStyles: { 0: { cellWidth: 45, fontStyle: "bold" }, 2: { cellWidth: 20, halign: "center" } },
  });
  piedDePage(doc, d.concession, quand);
  return doc.output("arraybuffer");
}

export const genererBilanPdf = (d: DonneesBilan): Blob => new Blob([octetsBilanPdf(d)], { type: "application/pdf" });
export const nomFichierBilan = (d: DonneesBilan): string => ["bilan", String(d.annee), nomPropre(d.ferme)].filter(Boolean).join("-") + ".pdf";
