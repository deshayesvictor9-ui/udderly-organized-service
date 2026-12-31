// Rapport d'intervention au format PDF (A4 portrait, vectoriel, plusieurs pages si besoin). Chargé à la demande.
// Son contenu vient de DonneesRapport : les notes entre techs n'y figurent jamais.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { AMBRE, assurer, bandeau, blocTexte, BLANC, BLEU, BORD, CYAN, enTete, finTable, FOND, grilleInfos, MARGE, mention, net, nomPropre, optionsTable, piedDePage, ROUGE, SECOND, titreSection, UTILE, VERT, type Badge, type LigneInfo } from "./pdf-commun";
import { formatDate, formatDateCourte, formatMinutes, formatTemps, VISITES_CYCLE, type DonneesRapport } from "./traite";

/** Galerie sur deux colonnes : proportions respectées, jamais de photo coupée par un saut de page. */
function galerie(doc: jsPDF, y: number, photos: readonly string[]): number {
  const images = photos.flatMap((source) => {
    try {
      const p = doc.getImageProperties(source);
      return p.width > 0 && p.height > 0 ? [{ source, type: p.fileType, largeur: p.width, hauteur: p.height }] : [];
    } catch {
      return [];
    }
  });
  if (images.length === 0) return y;
  const ecart = 6;
  const largeur = (UTILE - ecart) / 2;
  const hauteurMax = 64;
  let position = y;
  for (let rang = 0; rang < images.length; rang += 2) {
    const paire = images.slice(rang, rang + 2).map((im) => {
      const k = Math.min(largeur / im.largeur, hauteurMax / im.hauteur);
      return { ...im, l: im.largeur * k, h: im.hauteur * k };
    });
    const hauteur = Math.max(...paire.map((im) => im.h));
    position = rang === 0 ? titreSection(doc, position, "PHOTOS DE L'INTERVENTION", hauteur + 8) : assurer(doc, position, hauteur + 8);
    paire.forEach((im, colonne) => {
      const x = MARGE + colonne * (largeur + ecart) + (largeur - im.l) / 2;
      const haut = position + (hauteur - im.h) / 2;
      try {
        doc.addImage(im.source, im.type, x, haut, im.l, im.h);
        doc.setDrawColor(...BORD);
        doc.setLineWidth(0.2);
        doc.rect(x, haut, im.l, im.h);
      } catch {
        // Image illisible : la case reste vide, le rapport sort quand même.
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(...SECOND);
      doc.text(`Photo ${rang + colonne + 1}`, MARGE + colonne * (largeur + ecart) + largeur / 2, position + hauteur + 3.8, { align: "center" });
    });
    position += hauteur + 8;
  }
  return position;
}

function dessiner(d: DonneesRapport, quand?: Date): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const depannage = d.type === "depannage";

  const badges: Badge[] = [
    depannage
      ? { texte: "DÉPANNAGE", couleur: CYAN }
      : { texte: d.numeroVisite ? `MAINTENANCE PRÉVENTIVE — Visite ${d.numeroVisite}/${VISITES_CYCLE}` : "MAINTENANCE PRÉVENTIVE", couleur: BLEU },
    ...(d.astreinte ? [{ texte: "ASTREINTE", couleur: AMBRE }] : []),
    ...(d.horsRobot ? [{ texte: "AUTRE (HORS ROBOT)", couleur: SECOND }] : []),
  ];
  let y = enTete(doc, { ...d, titre: "RAPPORT D'INTERVENTION", lignes: [formatDate(d.date), d.reference ? `Réf. ${d.reference}` : ""], badges });

  // Exploitation et intervention, côte à côte.
  const telephones = (d.fermeTelephones ?? []).map((t) => t.trim()).filter(Boolean);
  const exploitation: LigneInfo[] = [
    { libelle: "Ferme", valeur: d.ferme || "-", gras: true, taille: 13 },
    { libelle: "Adresse", valeur: d.fermeAdresse?.trim() || d.ville || "-" },
    ...(telephones.length > 0 ? [{ libelle: "Téléphone", valeur: telephones.join(" · ") }] : []),
    { libelle: "Équipement", valeur: d.equipement || "-", gras: true },
    ...(d.numeroSerie ? [{ libelle: "N° de série", valeur: d.numeroSerie }] : []),
    ...(d.garantieMiseEnRoute ? [{ libelle: "", valeur: `SOUS GARANTIE CONSTRUCTEUR (Mise en route : ${formatDateCourte(d.garantieMiseEnRoute)})`, couleur: VERT, gras: true }] : []),
  ];
  const horaires = [d.heureDebut, d.heureFin].filter(Boolean);
  const duree = depannage && (d.dureeMinutes ?? 0) > 0 ? formatTemps(d) : "";
  const intervention: LigneInfo[] = [
    { libelle: "Technicien", valeur: d.technicien || "-", gras: true, taille: 11.5 },
    { libelle: "Date", valeur: formatDateCourte(d.date), gras: true, taille: 11.5 },
    ...(horaires.length > 0 ? [{ libelle: "Horaires", valeur: d.heureDebut && d.heureFin ? `${d.heureDebut} - ${d.heureFin}` : d.heureDebut ? `Début ${d.heureDebut}` : `Fin ${d.heureFin ?? ""}` }] : []),
    ...(duree ? [{ libelle: "Durée totale", valeur: duree, gras: true, taille: 11.5 }] : []),
    ...(d.astreinte ? [{ libelle: "Astreinte", valeur: "Intervention en astreinte", couleur: AMBRE, gras: true }] : []),
  ];
  y = grilleInfos(doc, y, [
    { titre: "INTERVENTION", lignes: intervention },
    { titre: "EXPLOITATION", lignes: exploitation },
  ]);

  // Présence du client : seulement quand la question a été posée (jamais sur les anciens rapports).
  if (d.clientPresent === true) y = bandeau(doc, y, "Client présent lors de l'intervention", VERT, [240, 253, 244]);
  else if (d.clientPresent === false) y = bandeau(doc, y, "Client absent lors de l'intervention", ROUGE, [254, 242, 242]);

  y = titreSection(doc, y, "COMPTE-RENDU & TRAVAUX EFFECTUÉS", 20);
  y = blocTexte(doc, y, d.probleme, { barre: BLEU });
  // Complément des anciens rapports saisis en deux champs.
  if (d.travaux.trim()) {
    y = titreSection(doc, y, "TRAVAUX EFFECTUÉS (COMPLÉMENT)", 20);
    y = blocTexte(doc, y, d.travaux, { barre: CYAN });
  }
  if (d.remarques.trim()) {
    y = titreSection(doc, y, "REMARQUES COMPLÉMENTAIRES", 16);
    y = blocTexte(doc, y, d.remarques, { fond: FOND, taille: 9 });
  }

  y = titreSection(doc, y, "PIÈCES REMPLACÉES / POSÉES", 18);
  if (d.pieces.length === 0) {
    y = mention(doc, y, "Aucune pièce remplacée lors de cette intervention");
  } else {
    // Intervention sur plusieurs robots : une colonne dit sur lequel chaque pièce a été posée.
    const parRobot = d.pieces.some((p) => p.robot);
    // Rapport avec facturation : chaque pièce dit si elle est prise en garantie ou à facturer.
    const statutFacture = (p: (typeof d.pieces)[number]) => [
      ...(p.aFacturer
        ? ["À facturer", ...((p.tempsFacturableMinutes ?? 0) > 0 ? [`MO ${formatMinutes(p.tempsFacturableMinutes ?? 0)}`] : [])]
        : p.garantieAuto
          ? [`Garantie (< 1 an)${p.posePrecedente ? `\nDéjà posée le ${formatDateCourte(p.posePrecedente)}` : ""}`]
          : p.sousGarantie
            ? ["Garantie", "à conserver"]
            : ["Non facturée"]),
      ...(p.aRecommander ? ["À RECOMMANDER"] : []),
    ].join("\n");
    const statut = (p: (typeof d.pieces)[number]) =>
      typeof p.aFacturer === "boolean"
        ? statutFacture(p)
        : p.garantieAuto
        ? `< 1 an${p.posePrecedente ? `\nDéjà posée le ${formatDateCourte(p.posePrecedente)}` : ""}`
        : p.sousGarantie
          ? "À conserver"
          : p.aRecommander
            ? "À RECOMMANDER"
            : "Posée";
    const iQte = parRobot ? 3 : 2;
    const iStatut = iQte + 1;
    const iGarantie = iQte + 2;
    autoTable(doc, {
      ...optionsTable(),
      startY: y,
      head: [parRobot ? ["Référence", "Désignation", "Robot", "Qté", "Statut", "Garantie", "Annotation"] : ["Référence", "Désignation", "Qté", "Statut", "Garantie", "Annotation"]],
      body: d.pieces.map((p) => [p.reference, p.designation || "-", ...(parRobot ? [p.robot ?? "-"] : []), String(p.quantite), statut(p), "", ""]),
      columnStyles: parRobot
        ? {
            0: { cellWidth: 26, fontStyle: "bold" },
            2: { cellWidth: 22 },
            3: { cellWidth: 11, halign: "center" },
            4: { cellWidth: 31 },
            5: { cellWidth: 16, halign: "center" },
            6: { cellWidth: 30, minCellHeight: 8 },
          }
        : {
            0: { cellWidth: 30, fontStyle: "bold" },
            2: { cellWidth: 12, halign: "center" },
            3: { cellWidth: 32 },
            4: { cellWidth: 16, halign: "center" },
            5: { cellWidth: 32, minCellHeight: 8 },
          },
      didParseCell: (cellule) => {
        cellule.cell.text = cellule.cell.text.map(net);
        if (cellule.section === "head" && cellule.column.index === iQte) cellule.cell.styles.halign = "center";
        if (cellule.section === "head" && cellule.column.index === iGarantie) {
          cellule.cell.styles.halign = "center";
          cellule.cell.styles.fontSize = 7.5;
          cellule.cell.styles.cellPadding = { top: 1.9, bottom: 1.9, left: 0.5, right: 0.5 };
        }
        if (cellule.section !== "body" || cellule.column.index !== iStatut || typeof cellule.cell.raw !== "string") return;
        // Statuts sur plusieurs lignes : marges réduites pour que « À RECOMMANDER » tienne sur une seule.
        if (typeof d.pieces[cellule.row.index]?.aFacturer === "boolean") cellule.cell.styles.cellPadding = { top: 1.9, bottom: 1.9, left: 1, right: 0.5 };
        if (cellule.cell.raw.startsWith("À facturer")) {
          cellule.cell.styles.textColor = AMBRE;
          cellule.cell.styles.fontStyle = "bold";
        } else if (cellule.cell.raw.startsWith("Garantie")) {
          cellule.cell.styles.textColor = VERT;
          cellule.cell.styles.fontStyle = "bold";
        } else if (cellule.cell.raw.includes("À RECOMMANDER")) {
          cellule.cell.styles.textColor = ROUGE;
          cellule.cell.styles.fontStyle = "bold";
        } else if (cellule.cell.raw.includes("< 1 an") || cellule.cell.raw === "À conserver") {
          cellule.cell.styles.textColor = VERT;
          cellule.cell.styles.fontStyle = "bold";
        }
      },
      didDrawCell: (cellule) => {
        if (cellule.section !== "body" || cellule.column.index !== iGarantie) return;
        const p = d.pieces[cellule.row.index];
        if (!p) return;
        const cote = 3.6;
        const x = cellule.cell.x + (cellule.cell.width - cote) / 2;
        const haut = cellule.cell.y + (cellule.cell.height - cote) / 2;
        const coche = p.sousGarantie === true || p.garantieAuto === true;
        doc.setDrawColor(...(coche ? VERT : BORD));
        doc.setLineWidth(coche ? 0.35 : 0.25);
        doc.rect(x, haut, cote, cote, "S");
        if (coche) {
          doc.setDrawColor(...VERT);
          doc.setLineWidth(0.55);
          doc.line(x + 0.75, haut + 1.85, x + 1.5, haut + 2.6);
          doc.line(x + 1.5, haut + 2.6, x + 2.85, haut + 0.9);
        }
        doc.setDrawColor(...BORD);
        doc.setLineWidth(0.2);
      },
    });
    y = finTable(doc) + 4;
  }

  // Rien à facturer : le rapport n'est pas alourdi. Jamais de prix ni de montant sur le document du client.
  if (d.facturation) {
    const f = d.facturation;
    const lignes = [
      ...(f.toutFacturer ? [`Intervention 100 % à facturer${f.horsRobot ? ` (${f.horsRobot.libelle})` : ""}`] : []),
      ...(!f.toutFacturer && f.horsRobot ? [`Dépannage hors robot ${f.horsRobot.libelle}${f.horsRobot.description ? ` : ${f.horsRobot.description}` : ""}${f.horsRobot.minutes ? ` (${f.horsRobot.minutes})` : ""}`] : []),
      ...(!f.toutFacturer && d.pieces.some((p) => p.aFacturer) ? ["Pièces à facturer : voir le statut « À facturer » ci-dessus."] : []),
    ];
    y = titreSection(doc, y, "ÉLÉMENTS HORS GARANTIE / À FACTURER", 22);
    if (lignes.length > 0) y = blocTexte(doc, y, lignes.join("\n"), { barre: AMBRE });
    y = bandeau(doc, y, `Total main-d'œuvre à facturer : ${f.total}`, AMBRE, [255, 251, 235]);
  }

  y = titreSection(doc, y, "ANNOTATIONS", 26);
  const cadreAnnotations = assurer(doc, y, 24);
  doc.setFillColor(...BLANC);
  doc.setDrawColor(...BORD);
  doc.setLineWidth(0.2);
  doc.roundedRect(MARGE, cadreAnnotations, UTILE, 24, 1.5, 1.5, "FD");
  y = cadreAnnotations + 28;

  if (d.photos && d.photos.length > 0) galerie(doc, y, d.photos);
  piedDePage(doc, d.concession, quand);
  return doc;
}

/** `quand` : date de génération portée au pied de page (maintenant par défaut). */
export function octetsRapportPdf(d: DonneesRapport, quand?: Date): ArrayBuffer {
  return dessiner(d, quand).output("arraybuffer");
}

export function genererRapportPdf(d: DonneesRapport): Blob {
  return new Blob([octetsRapportPdf(d)], { type: "application/pdf" });
}

export function nomFichierRapport(d: DonneesRapport): string {
  return ["rapport", d.date, nomPropre(d.ferme), nomPropre(d.equipement)].filter(Boolean).join("-") + ".pdf";
}
