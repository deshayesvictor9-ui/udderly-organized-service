// Bilan client (renouvellement de contrat) au format PDF, pour le rendez-vous avec l'éleveur. Chargé à la demande.
// Son contenu vient de DonneesBilanContrat : ni notes entre techs, ni mention interne de commande.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { ARDOISE, dessinerEnTete, finTable, GRIS, MARGE, MARINE, nomPropre, piedDePage, type RVB } from "./pdf-commun";
import { comparaisonParc, evolution, nombreFr, signe, type DonneesBilanContrat } from "./stats";
import { formatDateCourte, formatDuree, libelleMois } from "./traite";

export function octetsBilanContratPdf(d: DonneesBilanContrat): ArrayBuffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  dessinerEnTete(doc, { ...d, titre: "Bilan client", droite: "Suivi du contrat" });
  const marges = { left: MARGE, right: MARGE, top: 15, bottom: 16 };
  const base = { fontSize: 9.5, cellPadding: 1.8, textColor: [0, 0, 0] as RVB, lineColor: ARDOISE, lineWidth: 0.2, overflow: "linebreak" as const };
  const titre = { fillColor: ARDOISE, textColor: MARINE, fontStyle: "bold" as const };
  const tete = { fillColor: MARINE, textColor: [255, 255, 255] as RVB, fontStyle: "bold" as const };
  const vide = (texte: string, colonnes: number) => [[{ content: texte, colSpan: colonnes, styles: { textColor: GRIS } }]];
  const k = d.indicateurs;
  const avant = d.precedent;
  const evo = (actuel: number, precedent: number | undefined): string => {
    if (precedent === undefined) return "";
    const e = evolution(actuel, precedent);
    return e === null ? "-" : signe(e).replace("−", "-");
  };
  const ratio = (valeur: number | null, moyenne: number | null): string => {
    if (valeur === null) return "-";
    const c = comparaisonParc(valeur, moyenne);
    return `${nombreFr(valeur)}${moyenne === null ? "" : ` (parc : ${nombreFr(moyenne)}${c ? ` — ${c.libelle.replace("−", "-")}` : ""})`}`;
  };

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(d.ferme || "Ferme", MARGE, 41);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...GRIS);
  doc.text([d.ville, `Du ${formatDateCourte(d.periode.debut)} au ${formatDateCourte(d.periode.fin)}`, d.archives ? "" : "hors archives"].filter(Boolean).join(" · "), MARGE, 47);
  doc.text(d.robots.length > 0 ? `${d.robots.length} robot${d.robots.length > 1 ? "s" : ""} : ${d.robots.join(", ")}` : "Aucun robot enregistré", MARGE, 52, { maxWidth: 180 });
  doc.setTextColor(0, 0, 0);

  const colonnes = avant ? ["Indicateur", "Période", "Période précédente", "Évolution"] : ["Indicateur", "Période"];
  const ligne = (libelle: string, actuel: string, precedent?: string, e?: string) => (avant ? [libelle, actuel, precedent ?? "", e ?? ""] : [libelle, actuel]);
  autoTable(doc, {
    startY: 58,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: "INDICATEURS CLÉS", colSpan: colonnes.length, styles: titre }], colonnes],
    body: [
      ligne("Interventions", `${k.total} (${k.depannages} dépannages, ${k.preventifs} préventifs, ${k.autres} hors robot)`, avant ? String(avant.total) : undefined, evo(k.total, avant?.total)),
      ligne("Interventions en astreinte", `${k.astreintes} (${k.partAstreinte} %)`, avant ? `${avant.astreintes} (${avant.partAstreinte} %)` : undefined, evo(k.astreintes, avant?.astreintes)),
      ligne("Temps total passé", formatDuree(k.minutes), avant ? formatDuree(avant.minutes) : undefined, evo(k.minutes, avant?.minutes)),
      ligne("Durée moyenne par intervention", k.dureeMoyenne ? formatDuree(k.dureeMoyenne) : "-", avant ? (avant.dureeMoyenne ? formatDuree(avant.dureeMoyenne) : "-") : undefined, ""),
      ligne("Moyenne d'heures par mois", formatDuree(k.minutesParMois), avant ? formatDuree(avant.minutesParMois) : undefined, ""),
      ligne("Pièces remplacées", `${k.pieces} (${k.references} référence${k.references > 1 ? "s" : ""})`, avant ? String(avant.pieces) : undefined, evo(k.pieces, avant?.pieces)),
      ligne("Pièces sous garantie", `${k.piecesGarantie} (${k.interventionsGarantie} intervention${k.interventionsGarantie > 1 ? "s" : ""})`, avant ? String(avant.piecesGarantie) : undefined, ""),
      ligne("Heures par robot et par an", ratio(k.heuresRobotAn, d.parc.heuresRobotAn), avant?.heuresRobotAn == null ? (avant ? "-" : undefined) : nombreFr(avant.heuresRobotAn), ""),
      ligne("Dépannages par robot et par an", ratio(k.depannagesRobotAn, d.parc.depannagesRobotAn), avant?.depannagesRobotAn == null ? (avant ? "-" : undefined) : nombreFr(avant.depannagesRobotAn), ""),
    ],
    columnStyles: { 0: { cellWidth: 58, fontStyle: "bold" } },
  });

  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: "SYNTHÈSE MENSUELLE", colSpan: 7, styles: titre }], ["Mois", "Dépannages", "Préventifs", "Astreintes", "Hors robot", "Total", "Heures"]],
    body:
      d.mois.some((m) => m.total > 0)
        ? d.mois.filter((m) => m.total > 0).map((m) => [libelleMois(m.mois), String(m.depannage), String(m.preventif), String(m.astreinte), String(m.autre), String(m.total), formatDuree(m.minutes)])
        : vide("Aucune intervention sur la période.", 7),
    columnStyles: { 1: { halign: "center" }, 2: { halign: "center" }, 3: { halign: "center" }, 4: { halign: "center" }, 5: { halign: "center", fontStyle: "bold" }, 6: { halign: "center" } },
  });

  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: `PIÈCES LES PLUS REMPLACÉES (TOP ${d.pieces.length || 15})`, colSpan: 6, styles: titre }], ["Référence", "Désignation", "Quantité", "Interventions", "Dernière pose", "Remarque"]],
    body:
      d.pieces.length > 0
        ? d.pieces.map((p) => [p.reference, p.designation || "-", String(p.quantite), String(p.interventions), p.dernierePose ? formatDateCourte(p.dernierePose) : "-", [p.recurrente ? "Récurrente" : "", p.garanties ? `Garantie x${p.garanties}` : ""].filter(Boolean).join(" · ") || "-"])
        : vide("Aucune pièce remplacée sur la période.", 6),
    columnStyles: { 0: { cellWidth: 34 }, 2: { cellWidth: 19, halign: "center" }, 3: { cellWidth: 24, halign: "center" }, 4: { cellWidth: 25 }, 5: { cellWidth: 34 } },
  });

  const p = d.preventifs;
  autoTable(doc, {
    startY: finTable(doc) + 5,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: tete,
    head: [[{ content: "SUIVI ENTRETIEN ET QUALITÉ DU CONTRAT", colSpan: 3, styles: titre }], ["Suivi", "Dernier", "Prochaine échéance"]],
    body: [
      [
        { content: `Préventifs sur la période : ${p.journees} journée${p.journees > 1 ? "s" : ""}${p.kits.length ? ` (kits ${p.kits.join(", ")})` : ""}${p.ecartMoyenMois === null ? "" : ` — écart moyen ${nombreFr(p.ecartMoyenMois)} mois (cible ${p.cibleMois} mois)`}`, colSpan: 3 },
      ],
      ...d.suivi.map((l) => [l.libelle, l.dernier, l.prochain]),
      ...(d.presence ? [[{ content: `Client présent sur ${d.presence.presents} des ${d.presence.renseignees} interventions renseignées (${d.presence.taux} %)`, colSpan: 3 }]] : []),
    ],
    columnStyles: { 1: { cellWidth: 45 }, 2: { cellWidth: 45 } },
  });

  if (d.techniciens.length > 0) {
    autoTable(doc, {
      startY: finTable(doc) + 5,
      margin: marges,
      theme: "grid",
      styles: base,
      headStyles: tete,
      head: [[{ content: "INTERVENANTS", colSpan: 3, styles: titre }], ["Technicien", "Visites", "Heures"]],
      body: d.techniciens.map((t) => [t.technicien, String(t.visites), formatDuree(t.minutes)]),
      columnStyles: { 1: { cellWidth: 30, halign: "center" }, 2: { cellWidth: 30, halign: "center" } },
    });
  }
  piedDePage(doc, "Bilan généré avec Lait's Track");
  return doc.output("arraybuffer");
}

export const genererBilanContratPdf = (d: DonneesBilanContrat): Blob => new Blob([octetsBilanContratPdf(d)], { type: "application/pdf" });
export const nomFichierBilanContrat = (d: DonneesBilanContrat): string => ["bilan-client", nomPropre(d.ferme), d.periode.debut, d.periode.fin].filter(Boolean).join("-") + ".pdf";
