// Bilan client (renouvellement de contrat) au format PDF, pour le rendez-vous avec l'éleveur. Chargé à la demande.
// Son contenu vient de DonneesBilanContrat : ni notes entre techs, ni mention interne de commande.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { BLEU, BORD, blocTexte, cartesKpi, enTete, finTable, FOND, ligneVide, MARGE, net, nomPropre, NUIT, optionsTable, piedDePage, ROUGE, SECOND, titreSection, UTILE, VERT, type RVB } from "./pdf-commun";
import { comparaisonParc, evolution, nombreFr, signe, type DonneesBilanContrat } from "./stats";
import { formatDateCourte, formatDuree, libelleMois } from "./traite";

/** Bandeau de la ferme : nom, période analysée, robots actifs. */
function bandeauFerme(doc: jsPDF, y: number, d: DonneesBilanContrat): number {
  const robots = d.robots.length > 0 ? `${d.robots.length} robot${d.robots.length > 1 ? "s" : ""} actif${d.robots.length > 1 ? "s" : ""} : ${d.robots.join(", ")}` : "Aucun robot enregistré";
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const lignesRobots = (doc.splitTextToSize(net(robots), UTILE - 10) as string[]).slice(0, 3);
  const hauteur = 19 + lignesRobots.length * 4.3;
  doc.setFillColor(...FOND);
  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.2);
  doc.rect(MARGE, y, UTILE, hauteur, "FD");
  doc.setFillColor(...BLEU);
  doc.rect(MARGE, y, 1.6, hauteur, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...NUIT);
  doc.text((doc.splitTextToSize(net(d.ferme || "Ferme"), UTILE - 10) as string[])[0] ?? "", MARGE + 6, y + 8.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(...SECOND);
  doc.text(net([d.ville, `Période analysée : du ${formatDateCourte(d.periode.debut)} au ${formatDateCourte(d.periode.fin)}`, d.archives ? "" : "hors archives"].filter(Boolean).join(" · ")), MARGE + 6, y + 14.2, { maxWidth: UTILE - 10 });
  doc.setFontSize(9);
  lignesRobots.forEach((ligne, n) => doc.text(ligne, MARGE + 6, y + 19.2 + n * 4.3));
  return y + hauteur + 5;
}

export function octetsBilanContratPdf(d: DonneesBilanContrat, quand?: Date): ArrayBuffer {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const table = optionsTable();
  const k = d.indicateurs;
  const avant = d.precedent;
  const evo = (actuel: number, precedent: number | undefined): string => {
    if (precedent === undefined) return "";
    const e = evolution(actuel, precedent);
    return e === null ? "-" : signe(e);
  };
  const ratio = (valeur: number | null, moyenne: number | null): string => {
    if (valeur === null) return "-";
    const c = comparaisonParc(valeur, moyenne);
    return `${nombreFr(valeur)}${moyenne === null ? "" : ` (parc : ${nombreFr(moyenne)}${c ? ` — ${c.libelle}` : ""})`}`;
  };

  let y = enTete(doc, { ...d, titre: "BILAN CLIENT", lignes: ["Renouvellement de contrat", `Du ${formatDateCourte(d.periode.debut)} au ${formatDateCourte(d.periode.fin)}`] });
  y = bandeauFerme(doc, y, d);

  const comparaison = k.heuresRobotAn === null ? null : comparaisonParc(k.heuresRobotAn, d.parc.heuresRobotAn);
  y = cartesKpi(doc, y, [
    { libelle: "Interventions", valeur: String(k.total), detail: `${k.depannages} dépannage${k.depannages > 1 ? "s" : ""} · ${k.preventifs} préventif${k.preventifs > 1 ? "s" : ""}` },
    { libelle: "Heures totales", valeur: formatDuree(k.minutes), detail: k.dureeMoyenne ? `${formatDuree(k.dureeMoyenne)} en moyenne` : "" },
    { libelle: "Astreintes", valeur: String(k.astreintes), detail: `${k.partAstreinte} % des interventions` },
    { libelle: "Pièces posées", valeur: String(k.pieces), detail: `${k.references} référence${k.references > 1 ? "s" : ""}` },
    { libelle: "Heures / robot / an", valeur: k.heuresRobotAn === null ? "-" : nombreFr(k.heuresRobotAn), detail: d.parc.heuresRobotAn === null ? "" : `Moyenne parc : ${nombreFr(d.parc.heuresRobotAn)}${comparaison ? ` — ${comparaison.libelle}` : ""}` },
  ]);

  const colonnes = avant ? ["Indicateur", "Période", "Période précédente", "Évolution"] : ["Indicateur", "Période"];
  const ligne = (libelle: string, actuel: string, precedent?: string, e?: string) => (avant ? [libelle, actuel, precedent ?? "", e ?? ""] : [libelle, actuel]);
  y = titreSection(doc, y, "INDICATEURS DÉTAILLÉS", 20);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [colonnes],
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
    columnStyles: { 0: { cellWidth: 58, fontStyle: "bold" }, 3: { halign: "center", cellWidth: 24 } },
  });

  const centre = { halign: "center" as const };
  y = titreSection(doc, finTable(doc) + 3, "RÉCAPITULATIF MENSUEL", 20);
  const moisActifs = d.mois.filter((m) => m.total > 0);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [["Mois", "Dépannages", "Préventifs", "Astreintes", "Hors robot", "Total", "Heures"]],
    body: moisActifs.length > 0 ? moisActifs.map((m) => [libelleMois(m.mois), String(m.depannage), String(m.preventif), String(m.astreinte), String(m.autre), String(m.total), formatDuree(m.minutes)]) : ligneVide("Aucune intervention sur la période.", 7),
    columnStyles: { 1: centre, 2: centre, 3: centre, 4: centre, 5: { ...centre, fontStyle: "bold" }, 6: centre },
    didParseCell: (c) => {
      c.cell.text = c.cell.text.map(net);
      if (c.section === "head" && c.column.index > 0) c.cell.styles.halign = "center";
    },
  });

  y = titreSection(doc, finTable(doc) + 3, `TOP ${d.pieces.length || 15} PIÈCES LES PLUS REMPLACÉES`, 20);
  autoTable(doc, {
    ...table,
    startY: y,
    head: [["Référence", "Désignation", "Qté", "Interventions", "Dernière pose", "Remarque"]],
    body:
      d.pieces.length > 0
        ? d.pieces.map((p) => [p.reference, p.designation || "-", String(p.quantite), String(p.interventions), p.dernierePose ? formatDateCourte(p.dernierePose) : "-", [p.recurrente ? "Récurrente" : "", p.garanties ? `Garantie x${p.garanties}` : ""].filter(Boolean).join(" · ") || "-"])
        : ligneVide("Aucune pièce remplacée sur la période.", 6),
    columnStyles: { 0: { cellWidth: 34, fontStyle: "bold" }, 2: { cellWidth: 15, ...centre }, 3: { cellWidth: 25, ...centre }, 4: { cellWidth: 25 }, 5: { cellWidth: 36 } },
    didParseCell: (c) => {
      c.cell.text = c.cell.text.map(net);
      if (c.section !== "body" || c.column.index !== 5 || typeof c.cell.raw !== "string") return;
      const couleur: RVB | null = c.cell.raw.includes("Récurrente") ? ROUGE : c.cell.raw.includes("Garantie") ? VERT : null;
      if (couleur) {
        c.cell.styles.textColor = couleur;
        c.cell.styles.fontStyle = "bold";
      }
    },
  });

  const p = d.preventifs;
  y = titreSection(doc, finTable(doc) + 3, "SUIVI PRÉVENTIF / OPTITRAITE / COMPRESSEUR", 24);
  const synthese = [
    `Préventifs sur la période : ${p.journees} journée${p.journees > 1 ? "s" : ""}${p.kits.length ? ` (kits ${p.kits.join(", ")})` : ""}${p.ecartMoyenMois === null ? "" : ` — écart moyen ${nombreFr(p.ecartMoyenMois)} mois (cible ${p.cibleMois} mois)`}.`,
    ...(d.presence ? [`Client présent sur ${d.presence.presents} des ${d.presence.renseignees} interventions renseignées (${d.presence.taux} %).`] : []),
  ].join("\n");
  y = blocTexte(doc, y, synthese, { fond: FOND, barre: BLEU, taille: 9 });
  if (d.suivi.length > 0) {
    autoTable(doc, {
      ...table,
      startY: y,
      head: [["Suivi", "Dernier", "Prochaine échéance"]],
      body: d.suivi.map((l) => [l.libelle, l.dernier, l.prochain]),
      columnStyles: { 0: { fontStyle: "bold" }, 1: { cellWidth: 45 }, 2: { cellWidth: 45 } },
    });
    y = finTable(doc) + 3;
  }

  if (d.techniciens.length > 0) {
    y = titreSection(doc, y, "INTERVENANTS", 18);
    autoTable(doc, {
      ...table,
      startY: y,
      tableWidth: 110,
      head: [["Technicien", "Visites", "Heures"]],
      body: d.techniciens.map((t) => [t.technicien, String(t.visites), formatDuree(t.minutes)]),
      columnStyles: { 1: { cellWidth: 25, ...centre }, 2: { cellWidth: 25, ...centre } },
    });
  }
  piedDePage(doc, d.concession, quand);
  return doc.output("arraybuffer");
}

export const genererBilanContratPdf = (d: DonneesBilanContrat): Blob => new Blob([octetsBilanContratPdf(d)], { type: "application/pdf" });
export const nomFichierBilanContrat = (d: DonneesBilanContrat): string => ["bilan-client", nomPropre(d.ferme), d.periode.debut, d.periode.fin].filter(Boolean).join("-") + ".pdf";
