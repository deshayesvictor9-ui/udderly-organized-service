// @vitest-environment node
// Lecture exacte du planning PDF : un faux export de même structure que Google Agenda (noms et fermes inventés).
import { describe, expect, it } from "vitest";
import { binomesDe, prenomsCourts, rolesDuJour, titreCourt } from "@/lib/agenda-vue";
import { extrairePage } from "@/lib/planning-pdf.server";
import { normaliserAnalyse, peutGererCreneau, reperes } from "@/lib/planning-regles";
import { lirePageVectorielle, recoller, relierLegende, separerHoraire, titreLisible } from "@/lib/planning-vectoriel";

const refs = {
  techniciens: reperes(
    [
      { id: "u-paul", nom: "Martin Paul", technicien: false },
      { id: "u-marc", nom: "Marc Petit", technicien: true },
      { id: "u-hugo", nom: "Hugo Leroux", technicien: true, surnoms: ["Junior"] },
      { id: "u-hugo2", nom: "Hugo Dubois", technicien: true },
    ],
    "T",
  ),
  fermes: reperes([{ id: "f-bois", nom: "DU BOIS LACTE" }, { id: "f-haies", nom: "DES HAUTES HAIES" }], "F"),
};

// --- Un PDF minimal : la page appelle un « Form XObject » qui dessine tout, comme PDFium. ---

const BLEU = "0.0118 0.6078 0.898";
const ROUGE = "0.8353 0 0";
const VERT = "0 0.5882 0.5333";

/** Coordonnées données depuis le haut de la page (612 de haut). */
const rond = (couleur: string, x0: number, y0: number, x1: number, y1: number) => {
  const [b, h] = [612 - y1, 612 - y0];
  return `${couleur} rg ${x0 + 2} ${h} m ${x1 - 2} ${h} l ${x1} ${h} ${x1} ${h} ${x1} ${h - 2} c ${x1} ${b} l ${x0} ${b} l ${x0} ${h - 2} l ${x0} ${h} ${x0} ${h} ${x0 + 2} ${h} c h f\n`;
};
const ecrit = (couleur: string, x: number, y: number, texte: string) => `q 1 0 0 -1 ${x} ${612 - y} cm BT 1 0 0 -1 0 0 Tm /F1 8 Tf ${couleur} rg (${texte.replace(/[()\\]/g, "\\$&")}) Tj ET Q\n`;
const trait = (x0: number, y0: number, x1: number, y1: number) => `0.75 0.75 0.75 RG 0.5 w ${x0} ${612 - y0} m ${x1} ${612 - y1} l S\n`;
/** Un créneau : rectangle puis texte découpé ligne par ligne. */
const bloc = (couleur: string, x: number, lignes: string[], bas = 560) => rond(couleur, x, 147, x + 32, bas) + lignes.map((l, n) => ecrit("1 1 1", x + 3, 156 + n * 9, l)).join("");

// Cinq colonnes de 140 de large à partir de x = 56.
const colonne = (jour: number) => 56 + jour * 140;

function faussePage(): string {
  let dessin = "0.909 0.933 0.968 rg 28 20 28 472 re f\n";
  dessin += ecrit(BLEU, 25, 32, "JUNIOR") + ecrit("0 0 0", 55, 32, ", ") + ecrit(ROUGE, 62, 32, "Marc") + ecrit("0 0 0", 82, 32, ", ") + ecrit(VERT, 90, 32, "Martin");
  dessin += ecrit("0 0 0", 520, 32, "lun. 4 janv. - ven. 8 janv. 2027");
  ["lun. 1/4", "mar. 1/5", "mer. 1/6", "jeu. 1/7", "ven. 1/8"].forEach((d, i) => (dessin += ecrit("0 0.19 0.8", colonne(i) + 55, 45, d)));
  for (let i = 1; i < 5; i++) dessin += trait(colonne(i) - 1, 49, colonne(i) - 1, 583) + trait(colonne(i) + 1, 49, colonne(i) + 1, 583);
  dessin += trait(25, 49, 763, 49) + trait(25, 100, 25, 590);
  for (let y = 124; y < 580; y += 11) dessin += trait(56, y, 756, y);
  dessin += ecrit("0 0.19 0.8", 33, 149, "8am") + ecrit("0 0.19 0.8", 33, 542, "5pm");
  // Bandeaux : Marc en entretien lundi-mercredi puis dépannage jeudi-vendredi.
  dessin += rond(ROUGE, 58, 50, 474, 59) + ecrit("1 1 1", 62, 57, "ENTRETIEN");
  dessin += rond(ROUGE, 478, 50, 754, 59) + ecrit("1 1 1", 482, 57, "DEPANNAGE");
  dessin += rond(BLEU, 58, 61, 754, 70) + ecrit("1 1 1", 62, 68, "ASTREINTE + DEPANNAGE");
  // Lundi : un binôme sur la même ferme, et un mot très coupé.
  dessin += bloc(VERT, colonne(0) + 2, ["ENTRE", "TIEN ", "DU ", "BOIS ", "LACTE", "8am - ", "5:", "30pm"]);
  dessin += bloc(ROUGE, colonne(0) + 36, ["ENTRE", "TIEN ", "DU ", "BOIS ", "LACTE", "8am - ", "5:", "30pm"]);
  dessin += bloc(BLEU, colonne(0) + 70, ["RECU", "P OU ", "DEPA", "NNAG", "E", "8am - ", "5:", "30pm"]);
  dessin += bloc(VERT, colonne(4) + 2, ["PREPA ", "MER ", "FORES", "TERIE", "8am - ", "4:", "30pm"], 517);
  return dessin;
}

function pdf(dessin: string): Uint8Array {
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /XObject << /Form1 5 0 R >> >> /Contents 4 0 R >>",
    "<< /Length 9 >>\nstream\n/Form1 Do\nendstream",
    `<< /Type /XObject /Subtype /Form /BBox [0 0 792 612] /Resources << /Font << /F1 6 0 R >> >> /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let corps = "%PDF-1.6\n";
  const positions = objets.map((o, i) => {
    const p = corps.length;
    corps += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const xref = corps.length;
  corps += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${positions.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(corps);
}

const lire = async () => {
  const lu = lirePageVectorielle(await extrairePage(pdf(faussePage())), refs);
  if (lu.statut !== "vectoriel") throw new Error(lu.statut);
  const net = normaliserAnalyse(lu.brut, refs);
  if (!net.ok) throw new Error(net.erreur);
  return { ...net.analyse, legende: lu.legende };
};

describe("lecture vectorielle du planning", () => {
  it("la couleur de la légende désigne le technicien, la colonne donne la date", async () => {
    const { semaine, legende, evenements } = await lire();
    expect(semaine).toBe("2027-01-04");
    expect(legende).toEqual([
      { nom: "JUNIOR", couleur: "#039be5", technicien: "Hugo Leroux" },
      { nom: "Marc", couleur: "#d50000", technicien: "Marc Petit" },
      { nom: "Martin", couleur: "#009688", technicien: "Martin Paul" },
    ]);
    expect(evenements.map((e) => [e.jour, e.technicienId, e.heureDebut, e.heureFin, e.titre, e.fermeId])).toEqual([
      ["2027-01-04", "u-hugo", "08:00", "17:30", "Récup ou Dépannage", null],
      ["2027-01-04", "u-marc", "08:00", "17:30", "Entretien du Bois Lacté", "f-bois"],
      ["2027-01-04", "u-paul", "08:00", "17:30", "Entretien du Bois Lacté", "f-bois"],
      ["2027-01-08", "u-paul", "08:00", "16:30", "Prépa MER Foresterie", null],
    ]);
  });

  it("un bandeau sur une partie de la semaine donne un rôle jour par jour", async () => {
    const { semaine, bandeaux } = await lire();
    expect(bandeaux.map((b) => [b.technicienId, b.role, b.jours?.length])).toEqual([
      ["u-marc", "ENTRETIEN", 3],
      ["u-marc", "DEPANNAGE", 2],
      ["u-hugo", "ASTREINTE + DEPANNAGE", 5],
    ]);
    expect(rolesDuJour(bandeaux, semaine, "2027-01-06", "u-marc")).toEqual(["Entretien"]);
    expect(rolesDuJour(bandeaux, semaine, "2027-01-07", "u-marc")).toEqual(["Dépannage"]);
    // Ancien import sans jours précis : toute la semaine ouvrée, pas le week-end.
    const ancien = [{ technicienId: "u-marc", technicienNom: "Marc Petit", role: "ENTRETIEN", couleur: null }];
    expect([rolesDuJour(ancien, semaine, "2027-01-08", "u-marc"), rolesDuJour(ancien, semaine, "2027-01-09", "u-marc")]).toEqual([["Entretien"], []]);
  });

  it("une page sans aucune couleur n'est pas vectorielle", () => {
    expect(lirePageVectorielle({ largeur: 792, hauteur: 612, formes: [], traits: [], textes: [] }, refs)).toEqual({ statut: "non-vectoriel" });
  });
});

describe("mots coupés et horaires", () => {
  it("recolle les mots coupés sans espace, garde les mots séparés", () => {
    expect(titreLisible(recoller(["ENTRE", "TIEN ", "DU ", "BOIS ", "LACTE"]))).toBe("Entretien du Bois Lacté");
    expect(titreLisible(recoller(["RECU", "P OU ", "DEPA", "NNAG", "E"]))).toBe("Récup ou Dépannage");
    expect(titreLisible(recoller(["PREPA ", "MER ", "FORES", "TERIE"]))).toBe("Prépa MER Foresterie");
  });

  it("convertit les horaires en 24 h, même coupés", () => {
    expect(separerHoraire(["CONT", "RAT", "8am - ", "5:", "30pm"])).toEqual({ titre: "CONTRAT", debut: "08:00", fin: "17:30" });
    expect(separerHoraire(["PLE", "11:30am - ", "1pm"])).toEqual({ titre: "PLE", debut: "11:30", fin: "13:00" });
    expect(separerHoraire(["PLE", "1 - 3pm"])).toEqual({ titre: "PLE", debut: "13:00", fin: "15:00" });
    expect(separerHoraire(["PLE"])).toEqual({ titre: "PLE", debut: null, fin: null });
  });
});

describe("noms et binômes", () => {
  it("un prénom partagé reste sans technicien tant qu'il n'est pas départagé", () => {
    expect(relierLegende(["Hugo"], refs.techniciens).map((t) => t?.id)).toEqual(["u-hugo2"]); // l'autre Hugo se fait appeler Junior
    const sans = refs.techniciens.map(({ surnoms: _s, ...t }) => t);
    expect(relierLegende(["Hugo"], sans)).toEqual([null]);
  });

  it("binôme : même ferme ou même titre le même jour", async () => {
    const { evenements } = await lire();
    const marc = evenements.find((e) => e.technicienId === "u-marc")!;
    expect(binomesDe(marc, evenements).map((e) => e.technicienId)).toEqual(["u-paul"]);
    expect(binomesDe({ ...marc, fermeId: null, titre: "ENTRETIEN DU BOIS LACTÉ" }, evenements).map((e) => e.technicienId)).toEqual(["u-paul"]);
    expect(binomesDe({ ...marc, jour: "2027-01-05" }, evenements)).toEqual([]);
  });

  it("prénom court d'après le roulement, et titre court pour la grille", () => {
    const creneaux = [{ ordre: 1, reference: "2027-01-04", techs: [{ id: "u-paul", nom: "Paul Martin" }, { id: "u-hugo", nom: "Hugo Leroux (Junior)" }] }];
    expect(prenomsCourts([{ id: "u-paul", nom: "Martin Paul" }, { id: "u-hugo", nom: "Hugo Leroux" }], creneaux)).toEqual({ "u-paul": "Paul", "u-hugo": "Junior" });
    expect(["Entretien du Bois Lacté", "Entretien PLE", "Récup ou Dépannage", "Prépa MER Foresterie", "Entretien"].map(titreCourt)).toEqual(["Bois Lacté", "PLE", "Récup", "Prépa MER", "Entretien"]);
  });
});

describe("créneaux saisis à la main", () => {
  it("chacun pour soi, le bureau pour tous", () => {
    const tech = { userId: "u-marc", ecriture: true, gestion: false };
    expect([peutGererCreneau(tech, "u-marc"), peutGererCreneau(tech, "u-paul"), peutGererCreneau(tech, null)]).toEqual([true, false, false]);
    expect(peutGererCreneau({ ...tech, gestion: true }, "u-paul")).toBe(true);
    expect(peutGererCreneau({ ...tech, gestion: true, ecriture: false }, "u-paul")).toBe(false);
  });
});
