// Rapport d'intervention au format PDF, une page A4. Chargé à la demande (import dynamique).
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatDate, formatDateCourte, formatTemps, VISITES_CYCLE, type DonneesRapport, mentionPresenceClient } from "./traite";

type RVB = [number, number, number];
const MARINE: RVB = [0, 75, 147];
const ORANGE: RVB = [0, 136, 206]; // accent bleu clair du thème
const ROUGE: RVB = [220, 38, 38];
const ARDOISE: RVB = [220, 229, 240];
const GRIS: RVB = [95, 105, 120];
const VERT: RVB = [4, 120, 87];

const LARGEUR = 210;
const MARGE = 15;
const UTILE = LARGEUR - 2 * MARGE;

function dessiner(d: DonneesRapport, echelle: number): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pt = (n: number) => n * echelle;
  const depannage = d.type === "depannage";
  const finTable = () => (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 0;

  // En-tête : concession, date
  doc.setFillColor(...MARINE);
  doc.rect(0, 0, LARGEUR, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(pt(19));
  // Logo de la concession : facultatif, et jamais bloquant si l'image est illisible.
  let gauche = MARGE;
  if (d.logo) {
    try {
      const image = doc.getImageProperties(d.logo);
      const echelleLogo = Math.min(20 / image.width, 20 / image.height);
      const largeur = image.width * echelleLogo;
      const hauteur = image.height * echelleLogo;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(MARGE, 4, 22, 22, 2, 2, "F");
      doc.addImage(d.logo, image.fileType, MARGE + 1 + (20 - largeur) / 2, 5 + (20 - hauteur) / 2, largeur, hauteur);
      gauche = MARGE + 26;
    } catch {
      gauche = MARGE;
    }
  }
  // Coordonnées : l'adresse sur deux lignes au plus, le téléphone toujours sur sa propre ligne.
  const largeurTitre = LARGEUR - MARGE - gauche - 50;
  const adresse = d.adresse.replace(/\s*[\r\n]+\s*/g, ", ").trim();
  const telephone = d.telephone.trim() ? `Tél. ${d.telephone.trim()}` : "";
  const coordonnees = adresse !== "" || telephone !== "";
  const concession = (doc.splitTextToSize(d.concession || "Concession", largeurTitre) as string[])[0] ?? "";
  doc.text(concession, gauche, coordonnees ? 10.5 : 14);
  doc.setFontSize(pt(13));
  doc.text(formatDate(d.date), LARGEUR - MARGE, coordonnees ? 10.5 : 14, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(pt(10.5));
  if (coordonnees) doc.text("Rapport d'intervention", LARGEUR - MARGE, 17, { align: "right" });
  else doc.text("Rapport d'intervention", gauche, 22);
  if (coordonnees) {
    doc.setFontSize(pt(9));
    const lignes = adresse ? (doc.splitTextToSize(adresse, largeurTitre) as string[]) : [];
    const visibles = lignes.slice(0, 2);
    if (lignes.length > 2 && visibles[1]) visibles[1] = `${visibles[1].slice(0, -1).trimEnd()}…`;
    let y = 16;
    for (const ligne of [...visibles, telephone].filter(Boolean)) {
      doc.text(ligne, gauche, y);
      y += 4.3;
    }
  }

  // Badge du type et technicien
  const libelle = depannage ? "DÉPANNAGE" : d.numeroVisite ? `MAINTENANCE PRÉVENTIVE — Visite ${d.numeroVisite}/${VISITES_CYCLE}` : "MAINTENANCE PRÉVENTIVE";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(pt(13));
  const largeurBadge = doc.getTextWidth(libelle) + 10;
  doc.setFillColor(...(depannage ? ORANGE : MARINE));
  doc.roundedRect(MARGE, 36, largeurBadge, 10, 2, 2, "F");
  doc.text(libelle, MARGE + 5, 42.8);
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(pt(11));
  doc.text(`Technicien : ${d.technicien}`, LARGEUR - MARGE, 42.8, { align: "right", maxWidth: UTILE - largeurBadge - 6 });

  const base = { fontSize: pt(10.5), cellPadding: 2 * echelle, textColor: [0, 0, 0] as RVB, lineColor: ARDOISE, lineWidth: 0.2, overflow: "linebreak" as const };
  const titre = { fillColor: ARDOISE, textColor: MARINE, fontStyle: "bold" as const, fontSize: pt(10.5) };
  const marges = { left: MARGE, right: MARGE, bottom: 14 };

  // Bloc client
  autoTable(doc, {
    startY: 51,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: titre,
    head: [[{ content: "CLIENT", colSpan: 4 }]],
    body: [
      ["Ferme", d.ferme || "-", "Ville", d.ville || "-"],
      ["Équipement", d.equipement || "-", "N° de série", d.numeroSerie || "-"],
      ...(d.garantieMiseEnRoute
        ? [[{ content: `SOUS GARANTIE CONSTRUCTEUR (Mise en route : ${formatDateCourte(d.garantieMiseEnRoute)})`, colSpan: 4, styles: { textColor: VERT, fontStyle: "bold" as const } }]]
        : []),
    ],
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 26, textColor: GRIS },
      2: { fontStyle: "bold", cellWidth: 26, textColor: GRIS },
    },
  });

  // Dépannage : temps + compte-rendu. Préventif : compte-rendu + remarques, jamais de temps. « Travaux » : complément des anciens rapports.
  const blocs: [string, string][] = depannage
    ? [
        ["TEMPS PASSÉ", formatTemps(d)],
        ["COMPTE-RENDU / TRAVAUX EFFECTUÉS", d.probleme || "-"],
        ...(d.travaux ? ([["TRAVAUX EFFECTUÉS", d.travaux]] satisfies [string, string][]) : []),
      ]
    : [
        ["COMPTE-RENDU / TRAVAUX EFFECTUÉS", d.probleme || "-"],
        ...(d.travaux ? ([["TRAVAUX EFFECTUÉS", d.travaux]] satisfies [string, string][]) : []),
        ["REMARQUES SPÉCIALES MAINTENANCE", d.remarques || "Aucune"],
      ];
  // Présence du client : inscrite noir sur blanc dès que la question a été posée (jamais sur les anciens rapports).
  const presence = mentionPresenceClient(d.clientPresent);
  if (presence) blocs.push(["PRÉSENCE DU CLIENT", presence]);
  for (const [nom, texte] of blocs) {
    autoTable(doc, {
      startY: finTable() + 4 * echelle,
      margin: marges,
      theme: "grid",
      styles: base,
      headStyles: titre,
      head: [[nom]],
      body: [[texte]],
    });
  }

  // Pièces changées
  autoTable(doc, {
    startY: finTable() + 4 * echelle,
    margin: marges,
    theme: "grid",
    styles: base,
    headStyles: { ...titre, fillColor: MARINE, textColor: [255, 255, 255] },
    head: [[{ content: "PIÈCES CHANGÉES", colSpan: 4, styles: titre }], ["Référence", "Désignation", "Quantité", "Statut"]],
    body:
      d.pieces.length > 0
        ? d.pieces.map((p) => [p.reference, p.designation || "-", String(p.quantite), [p.sousGarantie ? "GARANTIE — À conserver" : "", p.aRecommander ? "À RECOMMANDER" : ""].filter(Boolean).join("\n") || "OK"])
        : [[{ content: "Aucune pièce changée.", colSpan: 4, styles: { textColor: GRIS } }]],
    columnStyles: { 0: { cellWidth: 40 }, 2: { cellWidth: 22, halign: "center" }, 3: { cellWidth: 40 } },
    didParseCell: (cellule) => {
      if (cellule.section !== "body" || cellule.column.index !== 3 || typeof cellule.cell.raw !== "string") return;
      // "À RECOMMANDER" reste en rouge gras ; une pièce seulement sous garantie est en vert gras.
      if (cellule.cell.raw.includes("À RECOMMANDER")) {
        cellule.cell.styles.textColor = ROUGE;
        cellule.cell.styles.fontStyle = "bold";
      } else if (cellule.cell.raw.includes("GARANTIE")) {
        cellule.cell.styles.textColor = VERT;
        cellule.cell.styles.fontStyle = "bold";
      }
    },
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...GRIS);
  for (let page = 1; page <= doc.getNumberOfPages(); page++) {
    doc.setPage(page);
    doc.text("Rapport généré avec Lait's Track", MARGE, 290);
  }
  return doc;
}

/** Réduit la taille du texte tant que le rapport ne tient pas sur une page A4. */
export function octetsRapportPdf(d: DonneesRapport): ArrayBuffer {
  let doc = dessiner(d, 1);
  for (const echelle of [0.9, 0.8, 0.7]) {
    if (doc.getNumberOfPages() === 1) break;
    doc = dessiner(d, echelle);
  }
  return doc.output("arraybuffer");
}

export function genererRapportPdf(d: DonneesRapport): Blob {
  return new Blob([octetsRapportPdf(d)], { type: "application/pdf" });
}

export function nomFichierRapport(d: DonneesRapport): string {
  const propre = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return ["rapport", d.date, propre(d.ferme), propre(d.equipement)].filter(Boolean).join("-") + ".pdf";
}
