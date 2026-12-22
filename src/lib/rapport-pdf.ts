// Rapport d'intervention au format PDF (A4 portrait, vectoriel, plusieurs pages si besoin). Chargé à la demande.
// Son contenu vient de DonneesRapport : les notes entre techs n'y figurent jamais.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { AMBRE, assurer, bandeau, blocTexte, BLEU, BORD, CYAN, enTete, finTable, FOND, grilleInfos, MARGE, mention, net, nomPropre, optionsTable, piedDePage, ROUGE, SECOND, titreSection, UTILE, VERT, type Badge, type LigneInfo } from "./pdf-commun";
import { formatDate, formatDateCourte, formatTemps, VISITES_CYCLE, type DonneesRapport } from "./traite";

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
    { libelle: "Ferme", valeur: d.ferme || "-", gras: true },
    { libelle: "Adresse", valeur: d.fermeAdresse?.trim() || d.ville || "-" },
    ...(telephones.length > 0 ? [{ libelle: "Téléphone", valeur: telephones.join(" · ") }] : []),
    { libelle: "Équipement", valeur: d.equipement || "-", gras: true },
    ...(d.numeroSerie ? [{ libelle: "N° de série", valeur: d.numeroSerie }] : []),
    ...(d.garantieMiseEnRoute ? [{ libelle: "", valeur: `SOUS GARANTIE CONSTRUCTEUR (Mise en route : ${formatDateCourte(d.garantieMiseEnRoute)})`, couleur: VERT, gras: true }] : []),
  ];
  const horaires = [d.heureDebut, d.heureFin].filter(Boolean);
  const duree = depannage && (d.dureeMinutes ?? 0) > 0 ? formatTemps(d) : "";
  const intervention: LigneInfo[] = [
    { libelle: "Technicien", valeur: d.technicien || "-", gras: true },
    { libelle: "Date", valeur: formatDateCourte(d.date) },
    ...(horaires.length > 0 ? [{ libelle: "Horaires", valeur: d.heureDebut && d.heureFin ? `${d.heureDebut} - ${d.heureFin}` : d.heureDebut ? `Début ${d.heureDebut}` : `Fin ${d.heureFin ?? ""}` }] : []),
    ...(duree ? [{ libelle: "Durée totale", valeur: duree, gras: true }] : []),
    ...(d.astreinte ? [{ libelle: "Astreinte", valeur: "Intervention en astreinte", couleur: AMBRE, gras: true }] : []),
  ];
  y = grilleInfos(doc, y, [
    { titre: "EXPLOITATION", lignes: exploitation },
    { titre: "INTERVENTION", lignes: intervention },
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
    const statut = (p: (typeof d.pieces)[number]) =>
      [
        p.garantieAuto ? `Pièce < 1 an — Garantie${p.posePrecedente ? `\nDéjà posée le ${formatDateCourte(p.posePrecedente)}` : ""}` : p.sousGarantie ? "Sous garantie — À conserver" : "",
        p.aRecommander ? "À RECOMMANDER" : "",
      ]
        .filter(Boolean)
        .join("\n") || "Posée";
    const iQte = parRobot ? 3 : 2;
    autoTable(doc, {
      ...optionsTable(),
      startY: y,
      head: [parRobot ? ["Référence", "Désignation", "Robot", "Qté", "Statut"] : ["Référence", "Désignation", "Qté", "Statut"]],
      body: d.pieces.map((p) => [p.reference, p.designation || "-", ...(parRobot ? [p.robot ?? "-"] : []), String(p.quantite), statut(p)]),
      columnStyles: parRobot
        ? { 0: { cellWidth: 34, fontStyle: "bold" }, 2: { cellWidth: 28 }, 3: { cellWidth: 14, halign: "center" }, 4: { cellWidth: 46 } }
        : { 0: { cellWidth: 40, fontStyle: "bold" }, 2: { cellWidth: 16, halign: "center" }, 3: { cellWidth: 46 } },
      didParseCell: (cellule) => {
        cellule.cell.text = cellule.cell.text.map(net);
        if (cellule.section === "head" && cellule.column.index === iQte) cellule.cell.styles.halign = "center";
        if (cellule.section !== "body" || cellule.column.index !== iQte + 1 || typeof cellule.cell.raw !== "string") return;
        // « À RECOMMANDER » reste en rouge gras ; une pièce seulement sous garantie est en vert gras.
        if (cellule.cell.raw.includes("À RECOMMANDER")) {
          cellule.cell.styles.textColor = ROUGE;
          cellule.cell.styles.fontStyle = "bold";
        } else if (/garantie/i.test(cellule.cell.raw)) {
          cellule.cell.styles.textColor = VERT;
          cellule.cell.styles.fontStyle = "bold";
        }
      },
    });
    y = finTable(doc) + 4;
  }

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
