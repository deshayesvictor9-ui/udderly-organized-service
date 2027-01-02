import { describe, expect, it } from "vitest";
import { barreParDefaut, basculerOngletBarre, deplacerOngletBarre, ongletsAutorises, partagerAFaire, positionPlus, reglageBarre } from "@/lib/traite";
import { ciblePiece, concerneRobot, etatPiece, interventionsDuRobot, nomEquipementDe, piecesAEnregistrer, posePrecedente, robotsDe, type Piece, ARRETS_MAX_TOURNEE, clesFermes, detecterFermes, fermeReconnue, lienTournee, ordonnerTournee, tourneeDe } from "@/lib/traite";
import { octetsRapportPdf } from "@/lib/rapport-pdf";
import { rapportMail } from "@/lib/rapport-mail";
import { classerPieces, devinerColonnesCodial, motifRecherche, motsRecherche, preRemplissagePiece, surlignerRecherche, tableauCsv } from "@/lib/traite";
import { compteRendu, libellePeriodicite, MENTION_ARCHIVE_EXCEL, peutModifierIntervention, texteCompteRendu, textePiecesACommander, confirmationSuppression, doublonsEquipement, droitsSuppression, ajouterAnnees, compteursCompresseurs, compteursPeriode, echeanceCompresseur, etatReseau, grouperParSecteur, interventionsPeriode, lireFileAttente, listeCompresseurs, normaliserPanne, remplaceDernierCompresseur, topPannes, travauxPreventif, robotsDuRapportPreventif, accesCanalTechniciens, compterNonLus, doitNotifier, doitProposerNotifications, relanceTechnicien, libelleNonLus, lireLusChat, ajouterPieceScannee, grouperPieces, analyserCsvCatalogue, completerDesignations, decoderCsv, erreurTailleDoc, LIMITE_DOC_MO, TAILLE_MAX_DOC, exporterCsvCatalogue, filtrerCatalogue, lienMailSecretariat, suggererPieces, trouverParCodeBarres, aRecommander, champsDepuisDictee, donneesRapport, filtrerLignes, textePieces, type Intervention, type LigneSecretariat, formatDate, formatTemps, pannesRecurrentes } from "@/lib/traite";

describe("affichage secrétariat", () => {
  it("affiche la durée pour un dépannage", () => {
    expect(formatTemps({ type: "depannage", dureeMinutes: 95 })).toBe("1 h 35");
    expect(formatTemps({ type: "depannage", dureeMinutes: 45 })).toBe("45 min");
  });

  it('affiche "Préventif" pour une maintenance préventive', () => {
    expect(formatTemps({ type: "preventif", dureeMinutes: null })).toBe("Préventif");
  });

  it("signale une intervention dès qu'une pièce est à recommander", () => {
    const piece = { reference: "1", designation: "", quantite: 1 };
    expect(aRecommander({ pieces: [{ ...piece, aRecommander: false }, { ...piece, aRecommander: true }] })).toBe(true);
    expect(aRecommander({ pieces: [{ ...piece, aRecommander: false }] })).toBe(false);
    expect(aRecommander({ pieces: [] })).toBe(false);
  });

  it("formate les dates en français", () => {
    expect(formatDate("2026-12-02")).toBe("2 déc. 2026");
  });
});

describe("détecteur de pannes récurrentes", () => {
  const piece = (reference: string) => ({ reference, designation: "", quantite: 1, aRecommander: false });

  it("signale une pièce posée 2 fois en 90 jours, avec dates et techniciens", () => {
    const interventions = [
      { date: "2026-10-08", technicien: "Sophie Lambert", pieces: [piece("98765432"), piece("45120078")] },
      { date: "2026-12-02", technicien: "Julien Morel", pieces: [piece("98765432")] },
    ];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([
      {
        reference: "98765432",
        nombre: 2,
        remplacements: [
          { date: "2026-12-02", technicien: "Julien Morel" },
          { date: "2026-10-08", technicien: "Sophie Lambert" },
        ],
      },
    ]);
  });

  it("normalise les références : majuscules et sans espaces", () => {
    const interventions = [
      { date: "2026-12-02", technicien: "A", pieces: [piece("ab 12-c")] },
      { date: "2026-11-20", technicien: "B", pieces: [piece(" AB12-C ")] },
    ];
    const [r] = pannesRecurrentes(interventions, "2026-12-16");
    expect(r?.reference).toBe("AB12-C");
    expect(r?.nombre).toBe(2);
  });

  it("ignore les poses de plus de 90 jours", () => {
    const interventions = [
      { date: "2026-12-02", technicien: "A", pieces: [piece("98765432")] },
      { date: "2026-09-01", technicien: "B", pieces: [piece("98765432")] },
    ];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([]);
  });

  it("ne signale rien pour une pièce posée une seule fois, même en plusieurs exemplaires", () => {
    const interventions = [{ date: "2026-12-02", technicien: "A", pieces: [{ ...piece("30014455"), quantite: 4 }] }];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([]);
  });
});

const DEPANNAGE: Intervention = {
  id: "i1",
  equipementId: "e1",
  date: "2026-12-02",
  type: "depannage",
  technicien: "Julien Morel",
  dureeMinutes: 95,
  probleme: "Echecs de branchement",
  travaux: "Remplacement du capteur",
  remarques: "",
  pieces: [
    { reference: "98765432", designation: "Capteur de position bras", quantite: 1, aRecommander: true },
    { reference: "45120078", designation: "", quantite: 2, aRecommander: false },
  ],
  saisiCodial: false,
  numeroVisite: null,
  photos: [],
  astreinte: false,
  heureDebut: null,
  heureFin: null,
};
const PREVENTIF: Intervention = {
  ...DEPANNAGE,
  id: "i2",
  type: "preventif",
  technicien: "Sophie Lambert",
  dureeMinutes: 60,
  probleme: "",
  travaux: "Entretien semestriel",
  remarques: "Compresseur bruyant",
  pieces: [],
  saisiCodial: true,
};

function textePdf(octets: ArrayBuffer): string {
  return new TextDecoder("latin1").decode(octets);
}

describe("rapport PDF", () => {
  const equipement = { nom: "Robot 1", numeroSerie: "RT-2021-004587", notes: "NOTEPRIVEEEQUIPE a ne jamais imprimer" };
  const ferme = { nom: "GAEC des Trois Chenes", commune: "Plouigneau" };

  it("accepte un compte-rendu de 6 000 caractères et le répartit sur plusieurs pages sans rien couper", () => {
    const lignes = Array.from({ length: 180 }, (_, n) => `Ligne ${String(n + 1).padStart(3, "0")} controle du robot termine`);
    const compteRendu = lignes.join("\n");
    expect(compteRendu.length).toBeGreaterThan(6000);
    const d = donneesRapport("Concession Ouest", { ...DEPANNAGE, probleme: compteRendu, travaux: "" }, equipement, ferme);
    const pdf = textePdf(octetsRapportPdf(d));
    for (const l of lignes) expect(pdf).toContain(l);
    expect(pdf.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
    // Le même texte passe aussi le contrôle de l'e-mail au client, comme des remarques de 8 000 caractères.
    expect(rapportMail.shape.probleme.safeParse(compteRendu).success).toBe(true);
    expect(rapportMail.shape.remarques.safeParse("a".repeat(8000)).success).toBe(true);
  });

  it("ne contient jamais les notes entre techs", () => {
    const d = donneesRapport("Concession Ouest", DEPANNAGE, equipement, ferme);
    expect(JSON.stringify(d)).not.toContain("NOTEPRIVEEEQUIPE");
    const pdf = textePdf(octetsRapportPdf(d));
    expect(pdf).toContain("RT-2021-004587");
    expect(pdf).not.toContain("NOTEPRIVEEEQUIPE");
  });

  it("dépannage : temps passé, problème et travaux ; pas de remarques maintenance", () => {
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", DEPANNAGE, equipement, ferme)));
    expect(pdf).toContain("1 h 35");
    expect(pdf).toContain("Echecs de branchement");
    expect(pdf).toContain("Remplacement du capteur");
    expect(pdf).not.toContain("MAINTENANCE");
  });

  it("maintenance préventive : pas de temps passé, travaux et remarques", () => {
    const d = donneesRapport("Concession Ouest", PREVENTIF, equipement, ferme);
    expect(d.dureeMinutes).toBeNull();
    const pdf = textePdf(octetsRapportPdf(d));
    expect(pdf).not.toContain("TEMPS PASS");
    expect(pdf).toContain("Entretien semestriel");
    expect(pdf).toContain("Compresseur bruyant");
  });

  it("un rapport long se poursuit sur plusieurs pages, avec le pied « Page X / Y » sur chacune", () => {
    const long = { ...DEPANNAGE, probleme: "Alarme bras de traite. ".repeat(400), travaux: "Remplacement et essai. ".repeat(60),
      pieces: Array.from({ length: 14 }, (_, n) => ({ reference: `REF${n}`, designation: "Piece", quantite: 1, aRecommander: n % 2 === 0 })) };
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", long, equipement, ferme), new Date(2026, 11, 22, 9, 5)));
    const pages = pdf.match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(pages).toBeGreaterThan(1);
    for (let n = 1; n <= pages; n++) expect(pdf).toContain(`Page ${n} / ${pages}`);
    expect(pdf.split("Concession Ouest le 22/12/2026").length - 1).toBe(pages);
    expect(pdf).toContain("09:05");
    expect(pdf).toContain("REF13");
  });

  it("un rapport courant tient sur une page", () => {
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", DEPANNAGE, equipement, ferme)));
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(pdf).toContain("Page 1 / 1");
    expect(pdf).toContain("ANNOTATIONS");
  });

  it("ajoute les colonnes Garantie et Annotation, avec une case vectorielle et un statut court", () => {
    const i = {
      ...DEPANNAGE,
      pieces: [
        { ...DEPANNAGE.pieces[0]!, sousGarantie: true, garantieAuto: true, posePrecedente: "2026-01-15" },
        { ...DEPANNAGE.pieces[1]!, sousGarantie: true },
      ],
    };
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", i, equipement, ferme)));
    expect(pdf).toContain("Garantie");
    expect(pdf).toContain("Annotation");
    expect(pdf).toContain("ANNOTATIONS");
    expect(pdf).toContain("< 1 an");
    expect(pdf).toContain("Déjà posée le");
    expect(pdf).toContain("15/01/2026");
    expect(pdf).toContain("À conserver");
    expect(pdf).not.toContain("☐");
    expect(pdf).not.toContain("☑");
  });

  it("facturation : encadré et total seulement s'il y a quelque chose à facturer, jamais de montant", () => {
    const sans = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", { ...DEPANNAGE, toutFacturer: false, pieces: DEPANNAGE.pieces.map((p) => ({ ...p, aFacturer: false })) }, equipement, ferme)));
    expect(sans).not.toContain("FACTURER");
    expect(sans).toContain("Non facturée");
    expect(sans).not.toContain("à conserver");
    const i = {
      ...DEPANNAGE,
      toutFacturer: false,
      horsRobotFacture: { type: "HN" as const, precision: "", description: "Vanne de lavage", minutes: 30 },
      pieces: [
        { ...DEPANNAGE.pieces[0]!, aFacturer: true, tempsFacturableMinutes: 20 },
        { ...DEPANNAGE.pieces[1]!, aFacturer: false, sousGarantie: true, aRecommander: true },
      ],
    };
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", i, equipement, ferme)));
    for (const texte of ["MO 20 min", "Vanne de lavage", "Total main-d'", "50 min", "Garantie"]) expect(pdf).toContain(texte);
    expect(pdf).toMatch(/FACTURER/);
    expect(pdf).toMatch(/RECOMMANDER/);
    expect(pdf).not.toMatch(/€| EUR| HT\b/);
  });

  it("présence du client : bandeau présent ou absent, rien sur les anciens rapports", () => {
    const rapport = (clientPresent: boolean | null) => textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", { ...DEPANNAGE, clientPresent }, equipement, ferme)));
    expect(rapport(true)).toContain("Client présent lors de l'intervention");
    expect(rapport(false)).toContain("Client absent lors de l'intervention");
    expect(rapport(null)).not.toMatch(/Client (présent|absent)/);
  });

  it("porte l'adresse et les numéros de la ferme, les horaires, l'astreinte et la référence", () => {
    const i = { ...DEPANNAGE, id: "5acbf3e4-175a-4925-828e-8097f381cb18", astreinte: true, heureDebut: "19:10", heureFin: "20:45" };
    const d = donneesRapport("Concession Ouest", i, equipement, { ...ferme, adresse: "3 route du Loir, 29610 Plouigneau", telephone: "06 11 22 33 44", telephone2: "" });
    expect(d).toMatchObject({ reference: "5ACBF3E4", fermeAdresse: "3 route du Loir, 29610 Plouigneau", fermeTelephones: ["06 11 22 33 44"], astreinte: true });
    const pdf = textePdf(octetsRapportPdf(d));
    for (const attendu of ["5ACBF3E4", "3 route du Loir, 29610 Plouigneau", "06 11 22 33 44", "19:10 - 20:45", "ASTREINTE", "RAPPORT D'INTERVENTION"]) expect(pdf).toContain(attendu);
  });

  it("sans pièce : mention discrète ; photo illisible : le rapport sort quand même", () => {
    const d = { ...donneesRapport("Concession Ouest", { ...DEPANNAGE, pieces: [] }, equipement, ferme), photos: ["data:image/jpeg;base64,AAAA"] };
    const pdf = textePdf(octetsRapportPdf(d));
    expect(pdf).toContain("Aucune pièce remplacée lors de cette intervention");
    expect(pdf).not.toContain("PHOTOS DE L'INTERVENTION");
  });
});

describe("secrétariat", () => {
  it("copie les pièces : référence, quantité, désignation et mention à recommander", () => {
    expect(textePieces(DEPANNAGE)).toBe("98765432 x 1 - Capteur de position bras [À RECOMMANDER]\n45120078 x 2");
  });

  const lignes: LigneSecretariat[] = [
    { i: DEPANNAGE, equipement: "Robot 1", ferme: "GAEC des Trois Chênes", fermeId: "f1" },
    { i: PREVENTIF, equipement: "Tank à lait", ferme: "EARL du Val Fleuri", fermeId: "f2" },
  ];
  const aucun = { q: "", ferme: "", tech: "", nonSaisis: false, aCommander: false };
  const ids = (f: Partial<typeof aucun>) => filtrerLignes(lignes, { ...aucun, ...f }).map((l) => l.i.id);

  it("filtre par ferme, technicien, non saisis et pièces à recommander", () => {
    expect(ids({})).toEqual(["i1", "i2"]);
    expect(ids({ ferme: "f2" })).toEqual(["i2"]);
    expect(ids({ tech: "Julien Morel" })).toEqual(["i1"]);
    expect(ids({ nonSaisis: true })).toEqual(["i1"]);
    expect(ids({ aCommander: true })).toEqual(["i1"]);
    expect(ids({ ferme: "f2", nonSaisis: true })).toEqual([]);
  });

  it("recherche sans tenir compte des accents ni de la casse, y compris dans les pièces", () => {
    expect(ids({ q: "chenes" })).toEqual(["i1"]);
    expect(ids({ q: "TANK" })).toEqual(["i2"]);
    expect(ids({ q: "4512" })).toEqual(["i1"]);
  });
});

describe("dictée vocale", () => {
  it("remplit un dépannage : temps en heures et minutes, références sans espaces", () => {
    const c = champsDepuisDictee({
      type: "depannage",
      duration_minutes: 95,
      problem_description: " Fuite sur le bras. ",
      work_done: "Remplacement du flexible.",
      maintenance_remarks: "à ignorer",
      parts: [
        { part_ref: "98 765 432", part_name: "Flexible", quantity: 2, to_reorder: true },
        { part_ref: "A1", part_name: "", quantity: 0, to_reorder: false },
      ],
    });
    expect(c).toEqual({
      type: "depannage",
      heures: "1",
      minutes: "35",
      probleme: "Fuite sur le bras.\nRemplacement du flexible.",
      travaux: "",
      // Rendues telles quelles : sur une fiche de dépannage, elles rejoignent le compte-rendu.
      remarques: "à ignorer",
      pieces: [
        { reference: "98765432", designation: "Flexible", quantite: 2, aRecommander: true },
        { reference: "A1", designation: "", quantite: 1, aRecommander: false },
      ],
    });
  });

  it("rend tout ce qui est dicté, quel que soit le type supposé par l'IA", () => {
    const c = champsDepuisDictee({
      type: "preventif",
      duration_minutes: 60,
      problem_description: "x",
      work_done: "Entretien annuel.",
      maintenance_remarks: "Manchons à prévoir.",
      parts: [],
    });
    expect(c).toMatchObject({ type: "preventif", heures: "1", minutes: "0", probleme: "x\nEntretien annuel.", travaux: "", remarques: "Manchons à prévoir.", pieces: [] });
  });

  it("refuse une réponse inexploitable", () => {
    expect(champsDepuisDictee(null)).toBeNull();
    expect(champsDepuisDictee({ type: "autre" })).toBeNull();
  });
});

describe("réglage du détecteur de pannes récurrentes", () => {
  const pose = (date: string) => ({ date, technicien: "Luc", pieces: [{ reference: "AB-1", designation: "", quantite: 1, aRecommander: false }] });
  const poses = [pose("2026-12-10"), pose("2026-11-01"), pose("2026-06-01")];

  it("utilise le seuil et la période de la concession", () => {
    expect(pannesRecurrentes(poses, "2026-12-16")).toHaveLength(1); // 2 poses en 90 jours
    expect(pannesRecurrentes(poses, "2026-12-16", { min: 3, jours: 90 })).toEqual([]);
    expect(pannesRecurrentes(poses, "2026-12-16", { min: 3, jours: 365 })[0]?.nombre).toBe(3);
    expect(pannesRecurrentes(poses, "2026-12-16", { min: 2, jours: 30 })).toEqual([]);
  });
});

describe("catalogue de pièces", () => {
  const catalogue = [
    { id: "1", codeBarres: "3700000000011", reference: "98765432", designation: "Vérin de bras" },
    { id: "2", codeBarres: "3700000000028", reference: "MAN-22", designation: "Manchon trayeur" },
    { id: "3", codeBarres: "3700000000035", reference: "FLT-9", designation: "" },
  ];

  it("retrouve une pièce par son code-barres exact", () => {
    expect(trouverParCodeBarres(catalogue, " 3700000000028 ")?.reference).toBe("MAN-22");
    expect(trouverParCodeBarres(catalogue, "000")).toBeUndefined();
  });

  it("filtre sur le code-barres, la référence ou la désignation", () => {
    expect(filtrerCatalogue(catalogue, "verin").map((p) => p.id)).toEqual(["1"]);
    expect(filtrerCatalogue(catalogue, "man-22").map((p) => p.id)).toEqual(["2"]);
    expect(filtrerCatalogue(catalogue, "0035").map((p) => p.id)).toEqual(["3"]);
    expect(filtrerCatalogue(catalogue, "")).toHaveLength(3);
  });

  it("suggère pendant la saisie d'une référence ou d'une désignation", () => {
    expect(suggererPieces(catalogue, "man").map((p) => p.reference)).toEqual(["MAN-22"]);
    expect(suggererPieces(catalogue, "bras").map((p) => p.reference)).toEqual(["98765432"]);
    expect(suggererPieces(catalogue, "")).toEqual([]);
  });

  it("scan d'une pièce connue : nouvelle ligne avec le réglage « À recommander » du technicien", () => {
    const r = ajouterPieceScannee([], { reference: "MAN-22", designation: "Manchon trayeur" }, true);
    expect(r).toEqual({ pieces: [{ reference: "MAN-22", designation: "Manchon trayeur", quantite: 1, aRecommander: true }], quantite: null });
    expect(ajouterPieceScannee([], { reference: "MAN-22", designation: "" }, false).pieces[0]?.aRecommander).toBe(false);
  });

  it("scan d'une référence déjà dans l'intervention : pas de doublon, quantité +1", () => {
    const pieces = [{ reference: "man 22", designation: "Manchon", quantite: 2, aRecommander: false }];
    const r = ajouterPieceScannee(pieces, { reference: "MAN22", designation: "Manchon trayeur" }, true);
    expect(r.quantite).toBe(3);
    expect(r.pieces).toEqual([{ reference: "man 22", designation: "Manchon", quantite: 3, aRecommander: false }]);
  });

  it("scan depuis une ligne existante : remplit cette ligne", () => {
    const pieces = [{ reference: "", designation: "", quantite: 4, aRecommander: true }];
    const r = ajouterPieceScannee(pieces, { reference: "FLT-9", designation: "Filtre" }, false, 0);
    expect(r.pieces).toEqual([{ reference: "FLT-9", designation: "Filtre", quantite: 4, aRecommander: true }]);
  });

  it("dictée : complète la désignation manquante depuis le catalogue, sans écraser celle de l'IA", () => {
    const pieces = [
      { reference: "man-22", designation: "", quantite: 1, aRecommander: false },
      { reference: "98765432", designation: "Vérin neuf", quantite: 1, aRecommander: false },
      { reference: "INCONNUE", designation: "", quantite: 1, aRecommander: false },
    ];
    expect(completerDesignations(pieces, catalogue).map((p) => p.designation)).toEqual(["Manchon trayeur", "Vérin neuf", ""]);
  });
});

describe("import et export CSV du catalogue", () => {
  it("lit un CSV français à points-virgules, avec accents et guillemets", () => {
    const csv = '\uFEFFCode_barres;Référence;Désignation\r\n123;AB-1;"Joint ; torique ""bleu"""\r\n456;CD-2;Électrovanne\r\n';
    expect(analyserCsvCatalogue(csv)).toEqual({
      lignes: [
        { codeBarres: "123", reference: "AB-1", designation: 'Joint ; torique "bleu"' },
        { codeBarres: "456", reference: "CD-2", designation: "Électrovanne" },
      ],
      ignorees: 0,
      erreur: "",
    });
  });

  it("lit un CSV à virgules avec les colonnes barcode, part_ref, part_name", () => {
    const r = analyserCsvCatalogue("barcode,part_ref,part_name\n123,AB-1,Joint\n");
    expect(r.lignes).toEqual([{ codeBarres: "123", reference: "AB-1", designation: "Joint" }]);
  });

  it("ignore les lignes incomplètes et ne garde qu'une ligne par code-barres", () => {
    const r = analyserCsvCatalogue("barcode;part_ref;part_name\n123;AB-1;Ancien\n;AB-2;Sans code\n789;;Sans ref\n123;AB-1;Nouveau\n");
    expect(r.lignes).toEqual([{ codeBarres: "123", reference: "AB-1", designation: "Nouveau" }]);
    expect(r.ignorees).toBe(2);
  });

  it("refuse un fichier sans les colonnes attendues", () => {
    expect(analyserCsvCatalogue("nom;prix\nJoint;3\n").erreur).not.toBe("");
  });

  it("décode un fichier Excel (Windows-1252) comme un fichier UTF-8", () => {
    expect(decoderCsv(new Uint8Array([0x44, 0xe9, 0x73]).buffer)).toBe("Dés");
    expect(decoderCsv(new TextEncoder().encode("Dés").buffer as ArrayBuffer)).toBe("Dés");
  });

  it("l'export se relit à l'identique", () => {
    const pieces = [
      { codeBarres: "123", reference: "AB-1", designation: 'Joint ; "bleu"', anciennesRefs: "90128130, 1790128130" },
      { codeBarres: "456", reference: "CD-2", designation: "", anciennesRefs: "" },
    ];
    expect(analyserCsvCatalogue(exporterCsvCatalogue(pieces)).lignes).toEqual(pieces);
  });
});

describe("coordonnées de la concession dans le PDF et mail au secrétariat", () => {
  const equipement = { nom: "Robot 1", numeroSerie: "RT-2021-004587", notes: "NOTEPRIVEEEQUIPE" };
  const ferme = { nom: "GAEC des Trois Chenes", commune: "Plouigneau" };
  const concession = { nom: "Concession Ouest", adresse: "12 rue du Lait\n29600 Morlaix", telephone: "02 98 00 00 00" };

  it("le PDF porte l'adresse et le téléphone de la concession, jamais les notes entre techs", () => {
    const pdf = textePdf(octetsRapportPdf(donneesRapport(concession, DEPANNAGE, equipement, ferme)));
    expect(pdf).toContain("12 rue du Lait, 29600 Morlaix");
    expect(pdf).toContain("02 98 00 00 00");
    expect(pdf).not.toContain("NOTEPRIVEEEQUIPE");
  });

  it("une adresse très longue ne fait jamais disparaître le téléphone du PDF", () => {
    const longue = { ...concession, adresse: "Zone artisanale des Quatre Vents, bâtiment C, ".repeat(5) };
    expect(textePdf(octetsRapportPdf(donneesRapport(longue, DEPANNAGE, equipement, ferme)))).toContain("02 98 00 00 00");
  });

  it("un logo illisible ne bloque jamais la création du PDF", () => {
    const d = { ...donneesRapport(concession, DEPANNAGE, equipement, ferme), logo: "data:image/png;base64,AAAA" };
    expect(textePdf(octetsRapportPdf(d))).toContain("RT-2021-004587");
  });

  it("mail : destinataire, objet clair et pièces à recommander", () => {
    const i = {
      ...DEPANNAGE,
      pieces: [
        { reference: "AB-1", designation: "Joint", quantite: 2, aRecommander: true },
        { reference: "CD-2", designation: "", quantite: 1, aRecommander: false },
      ],
    };
    const lien = lienMailSecretariat("secretariat@concession.fr", donneesRapport(concession, i, equipement, ferme));
    expect(lien.startsWith("mailto:secretariat@concession.fr?subject=")).toBe(true);
    const parametres = new URLSearchParams(lien.slice(lien.indexOf("?") + 1));
    expect(parametres.get("subject")).toBe(`Rapport Lait's Track - GAEC des Trois Chenes - Robot 1 - ${formatDate(DEPANNAGE.date)}`);
    const corps = parametres.get("body") ?? "";
    expect(corps.slice(corps.indexOf("PIÈCES À RECOMMANDER"))).toContain("- AB-1 x 2 - Joint");
    expect(corps.slice(corps.indexOf("PIÈCES À RECOMMANDER"))).not.toContain("CD-2");
    expect(corps).not.toContain("NOTEPRIVEEEQUIPE");
  });
});

describe("catégories et carte d'identité technique", () => {
  it("ne propose que 2 catégories, Station de traite en premier", async () => {
    const { CATEGORIES } = await import("@/lib/traite");
    expect([...CATEGORIES]).toEqual(["Station de traite", "Autre"]);
  });

  it("convertit les anciennes catégories : Robot de traite devient Station de traite, le reste Autre", async () => {
    const { categorieDepuisBase } = await import("@/lib/traite");
    expect(categorieDepuisBase("Robot de traite")).toBe("Station de traite");
    expect(categorieDepuisBase("Station de traite")).toBe("Station de traite");
    for (const ancienne of ["Système de désinfection", "Groupe de vide", "Tank", "Compresseur", "Autre"]) expect(categorieDepuisBase(ancienne)).toBe("Autre");
  });

  it("un équipement Autre n'a jamais de carte d'identité technique, et l'année suit le modèle", async () => {
    const { identiteAEnregistrer } = await import("@/lib/traite");
    const saisie = { modele: "VMS V300", generation: "2021-2022", orientation: "Droite (R)", options: ["OCC", "MCA"] } as const;
    expect(identiteAEnregistrer("Autre", { ...saisie, options: [...saisie.options] })).toEqual({ modele: null, generation: null, orientation: null, options: [] });
    expect(identiteAEnregistrer("Station de traite", { ...saisie, options: [...saisie.options] })).toEqual({ modele: "VMS V300", generation: "2021-2022", orientation: "Droite (R)", options: ["OCC", "MCA"] });
    // Une année V300 ne reste pas sur un VMS Classic.
    expect(identiteAEnregistrer("Station de traite", { ...saisie, modele: "VMS Classic", options: [] }).generation).toBeNull();
  });

  it("liste officielle : 4 tranches par modèle, options sans PCF, TCA ni Litière sable", async () => {
    const { generationsDuModele, generationsDuDoc, OPTIONS_EQUIPEMENT, OPTIONS_DOC, libelleModele } = await import("@/lib/traite");
    expect([...generationsDuModele("VMS Classic")]).toEqual(["2006-2011", "2012-2013", "2014-2015", "2016-2017"]);
    expect([...generationsDuModele("VMS V300")]).toEqual(["2018-2020 (Avant 2021)", "2021-2022", "2023-juin 2025", "Après juin 2025"]);
    expect(generationsDuDoc("Tous")).toHaveLength(8);
    expect([...OPTIONS_EQUIPEMENT]).toEqual(["HN", "OCC", "MCA", "SBF Vapeur", "FRM"]);
    expect(OPTIONS_DOC[0]).toBe("Porte intelligente");
    expect(libelleModele({ modele: "VMS Classic", generation: "2012-2013" })).toBe("VMS Classic • 2012-2013");
  });
});

describe("documents techniques assignés automatiquement", () => {
  type Docs = Parameters<typeof import("@/lib/traite").docsPourEquipement>[0];
  const doc = (titre: string, cible: Partial<Docs[number]> = {}) => ({ titre, categorieCible: "Toutes", modeleCible: "Tous", generations: [], optionRequise: null, ...cible }) as Docs[number] & { titre: string };
  const docs = [
    doc("Réseau DelPro"),
    doc("Schéma V300 2023", { categorieCible: "Station de traite", modeleCible: "VMS V300", generations: ["2023-juin 2025"] }),
    doc("Schéma Classic 2012", { categorieCible: "Station de traite", modeleCible: "VMS Classic", generations: ["2012-2013"] }),
    doc("Mémo V300", { modeleCible: "VMS V300" }),
    doc("Aide HN", { optionRequise: "HN" }),
    doc("Portes intelligentes", { optionRequise: "Porte intelligente" }),
    doc("Notice tank", { categorieCible: "Autre" }),
  ];
  const fermeNue = { portesIntelligentes: 0, options: [] };
  const titres = async (eq: Parameters<typeof import("@/lib/traite").docsPourEquipement>[1], ferme: Parameters<typeof import("@/lib/traite").docsPourEquipement>[2]) => {
    const { docsPourEquipement } = await import("@/lib/traite");
    return docsPourEquipement(docs, eq, ferme).map((d) => d.titre);
  };
  const v300 = { categorie: "Station de traite", modele: "VMS V300", generation: "2023-juin 2025", options: [] } as const;
  const classic = { categorie: "Station de traite", modele: "VMS Classic", generation: "2012-2013", options: [] } as const;

  it("trie par catégorie, modèle et année exacte", async () => {
    expect(await titres({ ...v300, options: [] }, fermeNue)).toEqual(["Réseau DelPro", "Schéma V300 2023", "Mémo V300"]);
    expect(await titres({ ...classic, options: [] }, fermeNue)).toEqual(["Réseau DelPro", "Schéma Classic 2012"]);
    expect(await titres({ ...v300, generation: "2021-2022", options: [] }, fermeNue)).toEqual(["Réseau DelPro", "Mémo V300"]);
    expect(await titres({ categorie: "Autre", modele: null, generation: null, options: [] }, fermeNue)).toEqual(["Réseau DelPro", "Notice tank"]);
  });

  it("une option requise compte si elle est cochée sur le robot OU sur la ferme", async () => {
    expect(await titres({ ...classic, options: ["HN"] }, fermeNue)).toContain("Aide HN");
    expect(await titres({ ...classic, options: [] }, { portesIntelligentes: 0, options: ["HN"] })).toContain("Aide HN");
    expect(await titres({ ...classic, options: ["OCC"] }, fermeNue)).not.toContain("Aide HN");
  });

  it("l'option Porte intelligente dépend du nombre de portes de la ferme", async () => {
    expect(await titres({ ...classic, options: [] }, { portesIntelligentes: 2, options: [] })).toContain("Portes intelligentes");
    expect(await titres({ ...classic, options: [] }, fermeNue)).not.toContain("Portes intelligentes");
    expect(await titres({ ...classic, options: [] }, undefined)).not.toContain("Portes intelligentes");
  });

  it("Docs ferme : docs générales, portes si présentes, options de la ferme, jamais les docs propres à un robot", async () => {
    const { docsPourFerme } = await import("@/lib/traite");
    expect(docsPourFerme(docs, fermeNue).map((d) => d.titre)).toEqual(["Réseau DelPro", "Notice tank"]);
    expect(docsPourFerme(docs, { portesIntelligentes: 1, options: ["HN"] }).map((d) => d.titre)).toEqual(["Réseau DelPro", "Aide HN", "Portes intelligentes", "Notice tank"]);
  });
});

describe("configurateur de ferme", () => {
  it("résume la ferme en badges : robots par modèle, portes, options", async () => {
    const { resumeFerme } = await import("@/lib/traite");
    const eqs = [
      { categorie: "Station de traite", modele: "VMS Classic" },
      { categorie: "Station de traite", modele: "VMS V300" },
      { categorie: "Autre", modele: null },
    ] as const;
    expect(resumeFerme({ portesIntelligentes: 2, options: ["MCA", "HN", "OCC"] }, [...eqs])).toEqual(["1x VMS Classic", "1x VMS V300", "2 Portes intelligentes", "HN", "OCC", "MCA"]);
    expect(resumeFerme({ portesIntelligentes: 0, options: [] }, [])).toEqual([]);
  });

  it("compte les robots par modèle : total, badges V300 / Classic côte à côte pour une ferme mixte", async () => {
    const { parcRobots, badgesRobots, libelleRobots } = await import("@/lib/traite");
    const mixte = parcRobots([
      { categorie: "Station de traite", modele: "VMS V300" },
      { categorie: "Station de traite", modele: "VMS V300" },
      { categorie: "Station de traite", modele: "VMS Classic" },
      { categorie: "Autre", modele: null },
    ]);
    expect(mixte.total).toBe(3);
    expect(libelleRobots(mixte.total)).toBe("3 robots");
    expect(badgesRobots(mixte)).toEqual(["2× V300", "1× Classic"]);
    expect(libelleRobots(1)).toBe("1 robot");
    expect(badgesRobots(parcRobots([]))).toEqual([]);
  });

  it("filtre les fermes : Toutes, V300 seul, Classic seul, Mixte", async () => {
    const { parcRobots, correspondAuFiltre, filtreParcDepuisUrl } = await import("@/lib/traite");
    const st = (modele: "VMS V300" | "VMS Classic") => ({ categorie: "Station de traite" as const, modele });
    const v300 = parcRobots([st("VMS V300"), st("VMS V300")]);
    const classic = parcRobots([st("VMS Classic")]);
    const mixte = parcRobots([st("VMS V300"), st("VMS Classic")]);
    const vide = parcRobots([]);
    const passe = (f: "Toutes" | "V300" | "Classic" | "Mixte") => [v300, classic, mixte, vide].map((p) => correspondAuFiltre(p, f));
    expect(passe("Toutes")).toEqual([true, true, true, true]);
    expect(passe("V300")).toEqual([true, false, false, false]);
    expect(passe("Classic")).toEqual([false, true, false, false]);
    expect(passe("Mixte")).toEqual([false, false, true, false]);
    expect(filtreParcDepuisUrl("Mixte")).toBe("Mixte");
    expect(filtreParcDepuisUrl("n'importe quoi")).toBe("Toutes");
  });

  it("bascule de modèle et nom du robot ajouté", async () => {
    const { autreModele, nomRobotLibre } = await import("@/lib/traite");
    expect(autreModele("VMS V300")).toBe("VMS Classic");
    expect(autreModele("VMS Classic")).toBe("VMS V300");
    expect(nomRobotLibre(["Robot 1", "Robot 3"])).toBe("Robot 2");
    expect(nomRobotLibre([])).toBe("Robot 1");
  });

  it("pré-remplit le nom des robots ajoutés : Robot 1, Robot 2...", async () => {
    const { robotSuivant } = await import("@/lib/traite");
    const premier = robotSuivant([]);
    expect(premier).toEqual({ nom: "Robot 1", modele: "VMS V300", generation: null, orientation: null });
    expect(robotSuivant([premier]).nom).toBe("Robot 2");
  });
});

describe("cycle des 12 visites de maintenance préventive", () => {
  const prev = (date: string, numeroVisite: number | null) => ({ type: "preventif" as const, date, numeroVisite });
  const dep = (date: string) => ({ type: "depannage" as const, date, numeroVisite: null });

  it("propose la dernière visite + 1, repasse à 1 après la 12, et 1 sans préventif", async () => {
    const { prochaineVisite } = await import("@/lib/traite");
    expect(prochaineVisite([])).toBe(1);
    expect(prochaineVisite([dep("2026-09-01")])).toBe(1);
    expect(prochaineVisite([prev("2026-08-12", 4), prev("2026-05-02", 3), dep("2026-09-01")])).toBe(5);
    expect(prochaineVisite([prev("2026-05-02", 3), prev("2026-08-12", 4)])).toBe(5);
    expect(prochaineVisite([prev("2026-08-12", 12), prev("2026-05-02", 11)])).toBe(1);
  });

  it("résume le suivi sur la fiche équipement seulement s'il existe un préventif", async () => {
    const { suiviPreventif } = await import("@/lib/traite");
    expect(suiviPreventif([dep("2026-09-01")])).toBeNull();
    expect(suiviPreventif([prev("2026-08-12", 4), dep("2026-09-01")])).toBe("Dernier préventif : Visite 4 (12/08/2026) → Prochaine : Visite 5");
  });

  it("affiche le numéro de visite à côté du type, y compris dans le PDF", async () => {
    const { libelleIntervention } = await import("@/lib/traite");
    expect(libelleIntervention({ type: "preventif", numeroVisite: 5 })).toBe("Maintenance préventive — Visite 5/12");
    expect(libelleIntervention({ type: "preventif", numeroVisite: null })).toBe("Maintenance préventive");
    expect(libelleIntervention({ type: "depannage", numeroVisite: null })).toBe("Dépannage");
    const d = donneesRapport("Concession", { ...PREVENTIF, numeroVisite: 5 }, undefined, undefined);
    expect(d.numeroVisite).toBe(5);
    expect(donneesRapport("Concession", { ...DEPANNAGE, numeroVisite: 5 }, undefined, undefined).numeroVisite).toBeNull();
    expect(textePdf(octetsRapportPdf(d))).toContain("Visite 5/12");
  });
});

describe("photos d'intervention", () => {
  it("ramène la plus grande dimension à 1280 px au plus, sans déformer, tourner ni agrandir", async () => {
    const { dimensionsPhoto, PHOTOS_MAX, PHOTO_QUALITE } = await import("@/lib/traite");
    expect(dimensionsPhoto(4000, 3000)).toEqual({ largeur: 1280, hauteur: 960 });
    expect(dimensionsPhoto(3000, 4000)).toEqual({ largeur: 960, hauteur: 1280 });
    expect(dimensionsPhoto(1280, 720)).toEqual({ largeur: 1280, hauteur: 720 });
    expect(dimensionsPhoto(800, 600)).toEqual({ largeur: 800, hauteur: 600 });
    expect(PHOTOS_MAX).toBe(3);
    expect(PHOTO_QUALITE).toBe(0.75);
  });

  it("garde telle quelle une photo de moins de 200 Ko, et annonce l'avancement quand il y en a plusieurs", async () => {
    const { photoIntacte, libelleCompression } = await import("@/lib/traite");
    expect(photoIntacte(150 * 1024, "image/jpeg")).toBe(true);
    expect(photoIntacte(200 * 1024, "image/jpeg")).toBe(false);
    expect(photoIntacte(5 * 1024 * 1024, "image/jpeg")).toBe(false);
    expect(libelleCompression(2, 3)).toBe("Compression 2 / 3…");
    expect(libelleCompression(1, 1)).toBe("Préparation…");
  });
});

describe("« Tant que tu y es »", () => {
  const FERME: { id: string; prochainEntretien: string | null; dernierCompresseur: string | null; intervalleCompresseur: number } = { id: "f1", prochainEntretien: null, dernierCompresseur: null, intervalleCompresseur: 1 };
  const ROBOTS = [
    { id: "r1", fermeId: "f1", nom: "VMS 1", categorie: "Station de traite" as const, dernierOptitraite: null },
    { id: "r2", fermeId: "f1", nom: "VMS 2", categorie: "Station de traite" as const, dernierOptitraite: null },
    { id: "r9", fermeId: "f2", nom: "VMS 9", categorie: "Station de traite" as const, dernierOptitraite: null },
  ];
  const rappel = (id: string, equipementId: string, description: string) => ({ id, equipementId, description, auteur: "Victor", date: "2026-12-01" });

  it("liste les rappels ouverts des robots de la ferme, avec le nom du robot, et ignore les autres fermes et les rappels vides", async () => {
    const { tantQueTuYEs, resumeRappels } = await import("@/lib/traite");
    const infos = tantQueTuYEs(FERME, ROBOTS, [rappel("a", "r2", "Graisser le bras"), rappel("b", "r1", "Changer le joint vérin bras"), rappel("c", "r9", "Autre ferme"), rappel("d", "r1", "  ")], "2026-12-22");
    expect(infos.rappels).toEqual([
      { id: "b", equipementId: "r1", robot: "VMS 1", description: "Changer le joint vérin bras" },
      { id: "a", equipementId: "r2", robot: "VMS 2", description: "Graisser le bras" },
    ]);
    expect(infos.echeances).toEqual([]);
    expect(resumeRappels(infos.rappels.slice(0, 1))).toBe("1 rappel prochaine visite sur VMS 1");
    expect(resumeRappels(infos.rappels)).toBe("2 rappels prochaine visite sur VMS 1, VMS 2");
    expect(resumeRappels([])).toBe("");
  });

  it("exclut les échéances d'entretien, même imminentes ou en retard", async () => {
    const { tantQueTuYEs } = await import("@/lib/traite");
    const libelles = (ferme: Partial<typeof FERME>, robots: { id: string; fermeId: string; nom: string; categorie: "Station de traite"; dernierOptitraite: string | null }[] = ROBOTS) => tantQueTuYEs({ ...FERME, ...ferme }, robots, [], "2026-12-22").echeances.map((e) => e.libelle);
    expect(libelles({ prochainEntretien: "2027-01-05" })).toEqual([]);
    expect(libelles({ prochainEntretien: "2027-01-20" })).toEqual([]);
    expect(libelles({ prochainEntretien: "2026-10-10" })).toEqual([]);
    expect(libelles({ dernierCompresseur: "2025-06-01" })).toEqual([]);
    expect(libelles({ dernierCompresseur: "2026-06-01" })).toEqual([]);
    expect(libelles({}, [{ ...ROBOTS[0]!, dernierOptitraite: "2025-01-10" }])).toEqual([]);
  });

  it("ajoute une seule fois la ligne du rappel fait au compte-rendu, la retire si on décoche, et ne clôt que les rappels encore ouverts", async () => {
    const { ligneRappelFait, avecLigne, sansLigne, rappelsAClore } = await import("@/lib/traite");
    const ligne = ligneRappelFait({ robot: "VMS 1", description: "Changer le joint\nvérin bras" });
    expect(ligne).toBe("VMS 1 : Changer le joint vérin bras — fait.");
    const texte = avecLigne("Capteur remplacé.", ligne);
    expect(texte).toBe("Capteur remplacé.\nVMS 1 : Changer le joint vérin bras — fait.");
    expect(avecLigne(texte, ligne)).toBe(texte);
    expect(avecLigne("", ligne)).toBe(ligne);
    expect(sansLigne(texte, ligne)).toBe("Capteur remplacé.");
    expect(sansLigne("Autre texte", ligne)).toBe("Autre texte");
    expect(rappelsAClore(["a", "a", "z"], [{ id: "a" }, { id: "b" }])).toEqual(["a"]);
  });
});

describe("garantie constructeur (1 an après la mise en route)", async () => {
  const { sousGarantie, finGarantie, interventionSousGarantie, donneesRapport, filtrerLignes } = await import("@/lib/traite");

  it("sous garantie strictement avant mise en route + 1 an, jamais sans date", () => {
    expect(finGarantie("2026-03-15")).toBe("2027-03-15");
    expect(sousGarantie("2026-03-15", "2026-12-18")).toBe(true);
    expect(sousGarantie("2026-03-15", "2027-03-14")).toBe(true);
    expect(sousGarantie("2026-03-15", "2027-03-15")).toBe(false);
    expect(sousGarantie("2025-03-15", "2026-12-18")).toBe(false);
    expect(sousGarantie(null, "2026-12-18")).toBe(false);
  });

  const piece = (sousG: boolean) => ({ reference: "A", designation: "", quantite: 1, aRecommander: false, sousGarantie: sousG });

  it("intervention concernée : robot de moins d'un an à sa date, ou une pièce marquée sous garantie", () => {
    expect(interventionSousGarantie({ date: "2026-12-01", pieces: [] }, { miseEnRoute: "2026-03-15" })).toBe(true);
    expect(interventionSousGarantie({ date: "2027-04-01", pieces: [] }, { miseEnRoute: "2026-03-15" })).toBe(false);
    expect(interventionSousGarantie({ date: "2027-04-01", pieces: [piece(true)] }, { miseEnRoute: "2026-03-15" })).toBe(true);
    expect(interventionSousGarantie({ date: "2026-12-01", pieces: [piece(false)] }, { miseEnRoute: null })).toBe(false);
  });

  it("rapport : mise en route portée seulement si le robot est sous garantie à la date de l'intervention", () => {
    const i = { id: "i", equipementId: "e", date: "2026-12-01", type: "depannage" as const, technicien: "T", dureeMinutes: 30, probleme: "", travaux: "", remarques: "", pieces: [piece(true)], saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null };
    const d = donneesRapport("ALDS", i, { nom: "Robot 1", numeroSerie: "", miseEnRoute: "2026-03-15" }, undefined);
    expect(d.garantieMiseEnRoute).toBe("2026-03-15");
    expect(d.pieces[0]?.sousGarantie).toBe(true);
    expect(donneesRapport("ALDS", { ...i, date: "2027-06-01" }, { nom: "Robot 1", numeroSerie: "", miseEnRoute: "2026-03-15" }, undefined).garantieMiseEnRoute).toBeUndefined();
    const lignes = [{ i, equipement: "R", ferme: "F", fermeId: "f", garantie: true }, { i, equipement: "R2", ferme: "F", fermeId: "f", garantie: false }];
    expect(filtrerLignes(lignes, { q: "", ferme: "", tech: "", nonSaisis: false, aCommander: false, garantie: true }).map((l) => l.equipement)).toEqual(["R"]);
  });
});

describe("échéancier des préventifs (tous les 4 mois)", async () => {
  const { ajouterMois, echeancePreventif, echeancierPreventifs, statutEcheance } = await import("@/lib/traite");
  const prev = (date: string, numeroVisite: number | null) => ({ type: "preventif" as const, date, numeroVisite });

  it("estime la prochaine visite 4 mois après la dernière, avec le numéro suivant", () => {
    expect(echeancePreventif([prev("2026-04-10", 3), prev("2026-08-12", 4)], "2026-12-17")).toEqual({
      derniereVisite: 4,
      derniereDate: "2026-08-12",
      prochaineVisite: 5,
      dateEstimee: "2026-12-12",
      statut: "retard",
    });
  });

  it("revient à la visite 1 après la 12, et ne propose rien sans préventif", () => {
    expect(echeancePreventif([prev("2026-11-02", 12)], "2026-12-17")?.prochaineVisite).toBe(1);
    expect(echeancePreventif([{ type: "depannage", date: "2026-11-02", numeroVisite: null }], "2026-12-17")).toBeNull();
  });

  it("ajoute 4 mois en passant l'année et en restant dans le mois", () => {
    expect(ajouterMois("2026-10-31", 4)).toBe("2027-02-28");
    expect(ajouterMois("2026-09-15", 4)).toBe("2027-01-15");
  });

  it("classe l'échéance : en retard, ce mois-ci, mois prochain, à venir", () => {
    expect(statutEcheance("2026-12-16", "2026-12-17")).toBe("retard");
    expect(statutEcheance("2026-12-17", "2026-12-17")).toBe("ce-mois");
    expect(statutEcheance("2026-12-31", "2026-12-17")).toBe("ce-mois");
    expect(statutEcheance("2027-01-05", "2026-12-17")).toBe("mois-prochain");
    expect(statutEcheance("2027-02-01", "2026-12-17")).toBe("a-venir");
  });

  it("date de référence : le préventif saisi s'il est postérieur à la fiche, sinon les dates de la fiche", async () => {
    const { echeanceEntretien } = await import("@/lib/traite");
    const jour = "2026-12-17";
    // Préventif plus récent que le dernier entretien de la fiche : + 4 mois et visite suivante.
    expect(echeanceEntretien({ dernierEntretien: "2026-08-01", prochainEntretien: "2026-12-01" }, [prev("2026-11-20", 2)], jour)).toMatchObject({ source: "intervention", dateEstimee: "2027-03-20", prochaineVisite: 3 });
    // Fiche vide : le préventif saisi fait foi.
    expect(echeanceEntretien({ dernierEntretien: null, prochainEntretien: null }, [prev("2026-08-12", 4)], jour)).toMatchObject({ source: "intervention", dateEstimee: "2026-12-12", prochaineVisite: 5 });
    // Préventif plus ancien que la fiche : prochain entretien de la fiche, numéro de visite inconnu.
    expect(echeanceEntretien({ dernierEntretien: "2026-09-21", prochainEntretien: "2027-01-21" }, [prev("2026-05-02", 3)], jour)).toEqual({ source: "fiche", derniereVisite: null, derniereDate: "2026-09-21", prochaineVisite: null, dateEstimee: "2027-01-21", statut: "mois-prochain" });
    // Seul le dernier entretien est rempli : + 4 mois.
    expect(echeanceEntretien({ dernierEntretien: "2026-07-01", prochainEntretien: null }, [], jour)).toMatchObject({ dateEstimee: "2026-11-01", statut: "retard" });
    // Premier entretien : pas de dernière date.
    expect(echeanceEntretien({ dernierEntretien: null, prochainEntretien: "2027-02-20" }, [], jour)).toMatchObject({ derniereDate: null, dateEstimee: "2027-02-20", prochaineVisite: null });
    expect(echeanceEntretien({ dernierEntretien: null, prochainEntretien: null }, [], jour)).toBeNull();
  });

  it("liste aussi les stations qui n'ont qu'une date d'entretien sur leur fiche", () => {
    const lignes = echeancierPreventifs(
      [
        { id: "R1", nom: "R1", categorie: "Station de traite" as const, prochainEntretien: "2027-01-05", dernierEntretien: null },
        { id: "R2", nom: "R2", categorie: "Station de traite" as const },
        { id: "Tank", nom: "Tank", categorie: "Autre" as const, prochainEntretien: "2027-01-05" },
      ],
      [],
      "2026-12-17",
    );
    expect(lignes.map((l) => l.equipement.id)).toEqual(["R1"]);
  });

  it("ne liste que les stations de traite ayant déjà un préventif, la plus proche en premier", () => {
    const eq = (id: string, categorie: "Station de traite" | "Autre") => ({ id, fermeId: "f", nom: id, categorie, numeroSerie: "", notes: "", modele: null, generation: null, orientation: null, options: [] });
    const lignes = echeancierPreventifs(
      [eq("R1", "Station de traite"), eq("R2", "Station de traite"), eq("R3", "Station de traite"), eq("Tank", "Autre")],
      [
        { equipementId: "R1", ...prev("2026-11-20", 2) },
        { equipementId: "R2", ...prev("2026-08-01", 7) },
        { equipementId: "R3", type: "depannage", date: "2026-12-01", numeroVisite: null },
        { equipementId: "Tank", ...prev("2026-08-01", 1) },
      ],
      "2026-12-17",
    );
    expect(lignes.map((l) => [l.equipement.id, l.echeance.statut])).toEqual([["R2", "retard"], ["R1", "a-venir"]]);
  });
});

describe("aperçu des kits V300", async () => {
  const { KITS_V300, kitDeVisite, libelleKit, pointsSpecifiques } = await import("@/lib/traite");

  it("donne les 12 kits V300, références 2150025306 à 2150025317", () => {
    expect(Object.keys(KITS_V300)).toHaveLength(12);
    expect(Array.from({ length: 12 }, (_, n) => KITS_V300[n + 1]?.reference)).toEqual(Array.from({ length: 12 }, (_, n) => `21500253${String(6 + n).padStart(2, "0")}`));
    expect(libelleKit("VMS V300", 4)).toBe("Kit 4 — 2150025309");
  });

  it("n'a pas de kit détaillé pour un VMS Classic", () => {
    expect(kitDeVisite("VMS Classic", 4)).toBeNull();
    expect(libelleKit("VMS Classic", 4)).toBe("Visite 4");
  });

  it("rappelle le ressort de pompe selon l'orientation aux visites 5 et 11 seulement", () => {
    expect(pointsSpecifiques(5, { orientation: "Gauche (L)", options: [] })).toEqual(["Ressort pompe à lait FMP55 — Gauche (L) : 99543701"]);
    expect(pointsSpecifiques(11, { orientation: "Droite (R)", options: [] })).toEqual(["Ressort pompe à lait FMP55 — Droite (R) : 99543702"]);
    expect(pointsSpecifiques(4, { orientation: "Droite (R)", options: [] })).toEqual([]);
  });

  it("rappelle les pièces des options OCC, HN et MCA, cochées sur le robot ou sur la ferme", () => {
    expect(pointsSpecifiques(2, { orientation: null, options: ["OCC"] })).toEqual(["OCC : kit tuyaux (2150030426) + tuyau SSO (2150018856) + seringue (2150030427)"]);
    expect(pointsSpecifiques(3, { orientation: null, options: ["OCC"] })).toEqual(["OCC : kit tuyaux (2150030426) + tuyau SSO (2150018856)"]);
    const points = pointsSpecifiques(3, { orientation: null, options: ["MCA"] }, { options: ["HN"] });
    expect(points).toEqual(["HN : flow module HN100 (2150021481), diluant (2150010268) et tuyau SSO (2150018856)", "MCA : kit joints pompe (64300901)"]);
  });
});

describe("anciennes références", async () => {
  const { remplacementDe, tableRemplacements } = await import("@/lib/traite");
  const catalogue = [
    { codeBarres: "1", reference: "2150090128", designation: "Manchon", anciennesRefs: "90128130, 17 90128130" },
    { codeBarres: "2", reference: "AB-1", designation: "Joint" },
  ];

  it("signale la nouvelle référence quand on tape une ancienne", () => {
    expect(remplacementDe(catalogue, " 90128130 ")?.reference).toBe("2150090128");
    expect(remplacementDe(catalogue, "1790128130")?.reference).toBe("2150090128");
    expect(remplacementDe(catalogue, "2150090128")).toBeUndefined();
    expect(remplacementDe(catalogue, "AB-1")).toBeUndefined();
  });

  it("compte ensemble l'ancienne et la nouvelle référence dans les pannes récurrentes", () => {
    const piece = (reference: string) => ({ reference, designation: "", quantite: 1, aRecommander: false });
    const interventions = [
      { date: "2026-10-08", technicien: "Sophie", pieces: [piece("90128130")] },
      { date: "2026-12-02", technicien: "Julien", pieces: [piece("2150090128")] },
    ];
    expect(pannesRecurrentes(interventions, "2026-12-16")).toEqual([]);
    const r = pannesRecurrentes(interventions, "2026-12-16", undefined, tableRemplacements(catalogue));
    expect(r.map((x) => [x.reference, x.nombre])).toEqual([["2150090128", 2]]);
  });

  it("retrouve une pièce par son ancienne référence et lit la colonne old_refs du CSV", () => {
    expect(filtrerCatalogue(catalogue, "90128130").map((p) => p.reference)).toEqual(["2150090128"]);
    const lu = analyserCsvCatalogue("barcode;part_ref;part_name;old_refs\n1;2150090128;Manchon;90128130 , 1790128130\n2;AB-1;Joint;\n");
    expect(lu.lignes).toEqual([
      { codeBarres: "1", reference: "2150090128", designation: "Manchon", anciennesRefs: "90128130, 1790128130" },
      { codeBarres: "2", reference: "AB-1", designation: "Joint", anciennesRefs: "" },
    ]);
  });

  it("CSV sans colonne old_refs : les anciennes références ne sont pas touchées", () => {
    expect(analyserCsvCatalogue("barcode;part_ref;part_name\n2;AB-1;Joint\n").lignes).toEqual([{ codeBarres: "2", reference: "AB-1", designation: "Joint" }]);
  });
});

describe("duplication et accès ferme", async () => {
  const { copieIntervention, lienGoogleMaps, lienWaze } = await import("@/lib/traite");

  it("reprend type, visite, compte-rendu unique et pièces", () => {
    const pieces = [{ reference: "AB-1", designation: "Joint", quantite: 2, aRecommander: true }];
    expect(copieIntervention({ type: "preventif", numeroVisite: 5, probleme: "", travaux: "Kit 5 posé", remarques: "RAS", pieces })).toEqual({
      type: "preventif",
      visite: 5,
      probleme: "Kit 5 posé",
      travaux: "",
      remarques: "RAS",
      pieces,
    });
    expect(copieIntervention({ type: "depannage", numeroVisite: null, probleme: "Fuite", travaux: "Joint changé", remarques: "", pieces: [] }).visite).toBeNull();
  });

  it("guide vers l'adresse, sinon vers le nom et la commune", () => {
    expect(lienGoogleMaps({ nom: "GAEC du Pré", commune: "Vitré", adresse: "12 route des Prés, 35500 Vitré" })).toBe("https://www.google.com/maps/dir/?api=1&destination=12%20route%20des%20Pr%C3%A9s%2C%2035500%20Vitr%C3%A9");
    expect(lienWaze({ nom: "GAEC du Pré", commune: "Vitré", adresse: "" })).toBe("https://waze.com/ul?q=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9&navigate=yes");
  });
});

describe("astreinte (heures normales : lundi au vendredi 8h–17h)", async () => {
  const { astreinteDetectee, dureeHoraire, formatDuree, lienMailAstreinte, lignesAstreinte, segmentsAstreinte, semaineDe, totauxAstreinte } = await import("@/lib/traite");
  // 2026-12-15 est un mardi, 2026-12-18 un vendredi, 2026-12-19 un samedi, 2026-12-20 un dimanche.

  it("détecte l'astreinte : week-end, avant 8h ou après 17h en semaine", () => {
    expect(astreinteDetectee("2026-12-19", null, null)).toBe(false);
    expect(astreinteDetectee("2026-12-20", "10:00", "11:00")).toBe(true);
    expect(astreinteDetectee("2026-12-15", "18:30", "20:00")).toBe(true);
    expect(astreinteDetectee("2026-12-15", "06:30", "09:00")).toBe(true);
    expect(astreinteDetectee("2026-12-15", "16:00", "18:30")).toBe(true);
    expect(astreinteDetectee("2026-12-15", "09:00", "12:00")).toBe(false);
    expect(astreinteDetectee("2026-12-15", "08:00", "17:00")).toBe(false);
    expect(astreinteDetectee("2026-12-15", null, null)).toBe(false);
  });

  it("compte le passage après minuit : 23:00 → 01:00 = 120 min", () => {
    expect(dureeHoraire("23:00", "01:00")).toBe(120);
    expect(dureeHoraire("18:30", "20:00")).toBe(90);
    expect(dureeHoraire("18:30", "")).toBeNull();
    expect(segmentsAstreinte("2026-12-15", "23:00", "01:00", null)).toEqual([{ date: "2026-12-15", debut: "23:00", fin: "01:00", minutes: 120, periode: "semaine_hors_horaires" }]);
  });

  it("à cheval sur la plage normale, ne garde que la partie hors 8h–17h : mardi 16:00 → 18:30 = 1h30", () => {
    expect(segmentsAstreinte("2026-12-15", "16:00", "18:30", 150)).toEqual([{ date: "2026-12-15", debut: "17:00", fin: "18:30", minutes: 90, periode: "semaine_hors_horaires" }]);
  });

  it("dépannage qui déborde le matin et le soir : deux lignes", () => {
    expect(segmentsAstreinte("2026-12-15", "06:00", "18:30", null)).toEqual([
      { date: "2026-12-15", debut: "06:00", fin: "08:00", minutes: 120, periode: "semaine_hors_horaires" },
      { date: "2026-12-15", debut: "17:00", fin: "18:30", minutes: 90, periode: "semaine_hors_horaires" },
    ]);
  });

  it("le week-end, toute la durée compte", () => {
    expect(segmentsAstreinte("2026-12-19", "09:00", "12:30", null)).toEqual([{ date: "2026-12-19", debut: "09:00", fin: "12:30", minutes: 210, periode: "weekend" }]);
  });

  it("sans horaires, reporte la durée saisie pour ne rien perdre", () => {
    expect(segmentsAstreinte("2026-12-15", null, null, 75)).toEqual([{ date: "2026-12-15", debut: "", fin: "", minutes: 75, periode: "semaine_hors_horaires" }]);
    expect(segmentsAstreinte("2026-12-20", "", "", null)).toEqual([{ date: "2026-12-20", debut: "", fin: "", minutes: 0, periode: "weekend" }]);
  });

  const ligne = (id: string, techId: string, date: string, minutes: number, periode: "semaine_hors_horaires" | "weekend") => ({
    id, techId, technicien: "Julien Morel", interventionId: null, ferme: "GAEC du Pré", date, debut: "18:00", fin: "19:00", minutes, periode, motif: "Alarme", envoyee: false,
  });
  const lignes = [ligne("a", "t1", "2026-12-15", 90, "semaine_hors_horaires"), ligne("b", "t1", "2026-12-19", 210, "weekend"), ligne("c", "t1", "2026-12-16", 105, "semaine_hors_horaires"), ligne("d", "t2", "2026-12-16", 60, "semaine_hors_horaires"), ligne("e", "t1", "2026-12-22", 30, "semaine_hors_horaires")];

  it("donne la semaine du lundi au dimanche et les lignes du technicien sur la période", () => {
    expect(semaineDe("2026-12-17")).toEqual({ debut: "2026-12-14", fin: "2026-12-20" });
    expect(semaineDe("2026-12-20")).toEqual({ debut: "2026-12-14", fin: "2026-12-20" });
    expect(lignesAstreinte(lignes, "t1", "2026-12-14", "2026-12-20").map((l) => l.id)).toEqual(["a", "c", "b"]);
  });

  it("totalise semaine, week-end et général au format 6h45", () => {
    const t = totauxAstreinte(lignesAstreinte(lignes, "t1", "2026-12-14", "2026-12-20"));
    expect([formatDuree(t.semaine), formatDuree(t.weekend), formatDuree(t.total)]).toEqual(["3h15", "3h30", "6h45"]);
  });

  it("prépare le mail au secrétariat avec l'objet et les totaux", () => {
    const lien = lienMailAstreinte("secretariat@exemple.fr", { technicien: "Julien Morel", debut: "2026-12-14", fin: "2026-12-20", lignes: lignesAstreinte(lignes, "t1", "2026-12-14", "2026-12-20") });
    const url = new URL(lien);
    expect(url.pathname).toBe("secretariat@exemple.fr");
    expect(url.searchParams.get("subject")).toBe("Feuille d'astreinte Lait's Track - Julien Morel - 14/12/2026 au 20/12/2026");
    expect(url.searchParams.get("body")).toContain("Total général d'astreinte : 6h45");
  });

  it("la feuille PDF porte le technicien, la plage normale et les totaux, sans signature", async () => {
    const { octetsAstreintePdf } = await import("@/lib/astreinte-pdf");
    const pdf = textePdf(octetsAstreintePdf({ concession: "Concession Ouest", adresse: "", telephone: "", technicien: "Julien Morel", debut: "2026-12-14", fin: "2026-12-20", lignes: lignesAstreinte(lignes, "t1", "2026-12-14", "2026-12-20") }));
    expect(pdf).toContain("Julien Morel");
    expect(pdf).toContain("6h45");
    expect(pdf).not.toContain("Signature");
  });

  it.each([
    { date: "2026-12-15", trajet: 30, total: "1h30", semaine: 90, weekend: 0 },
    { date: "2026-12-19", trajet: 30, total: "1h30", semaine: 0, weekend: 90 },
    // Si le trajet est déjà inclus dans la saisie habituelle, ne rien ajouter.
    { date: "2026-12-15", trajet: 0, total: "1h00", semaine: 60, weekend: 0 },
  ])("le total du PDF inclut une seule fois le trajet séparé ($date, $trajet min)", async ({ date, trajet, total, semaine, weekend }) => {
    const { lignesFeuilleAstreinte } = await import("@/lib/traite");
    const { octetsAstreintePdf } = await import("@/lib/astreinte-pdf");
    const feuille = lignesFeuilleAstreinte(date, "19:00", "20:00", 60, trajet).map((s, index) => ({
      ...ligne(`trajet-${index}`, "t1", s.entry_date, s.duration_minutes, s.period_type),
      debut: s.start_time, fin: s.end_time,
      motif: s.start_time ? "Réparation" : "Temps de trajet (aller / retour)",
    }));
    expect(totauxAstreinte(feuille)).toEqual({ semaine, weekend, total: 60 + trajet });
    const pdf = textePdf(octetsAstreintePdf({ concession: "Concession Ouest", adresse: "", telephone: "", technicien: "Julien Morel", debut: date, fin: date, lignes: feuille }));
    expect(pdf).toContain(total);
    if (trajet > 0) expect(pdf).toContain("Temps de trajet");
  });
});

describe("chronologie, bilan annuel et stats", async () => {
  const { cumulerPieces, debutPeriode, donneesBilan, filtrerChronologie, statistiques } = await import("@/lib/traite");
  const NUIT: Intervention = { ...DEPANNAGE, id: "i3", date: "2026-06-10", dureeMinutes: 30, astreinte: true, heureDebut: "22:00", heureFin: "22:30", saisiCodial: true, pieces: [{ reference: "45 120078", designation: "Joint", quantite: 3, aRecommander: false }] };
  const ANCIEN: Intervention = { ...PREVENTIF, id: "i4", equipementId: "e2", date: "2025-03-01", numeroVisite: 2 };
  const toutes = [DEPANNAGE, PREVENTIF, NUIT, ANCIEN];
  const lignes = toutes.map((i) => ({ i, equipement: i.equipementId === "e1" ? "Robot 1" : "Robot 2", ferme: "GAEC des Trois Chenes", fermeId: "f1" }));
  const sans = { q: "", ferme: "", equipement: "", tech: "", type: "" as const, astreinte: false };

  it("filtre la chronologie par robot, type et astreinte, sans limite de date", () => {
    expect(filtrerChronologie(lignes, sans)).toHaveLength(4);
    expect(filtrerChronologie(lignes, { ...sans, equipement: "e2" }).map((l) => l.i.id)).toEqual(["i4"]);
    expect(filtrerChronologie(lignes, { ...sans, type: "preventif" }).map((l) => l.i.id)).toEqual(["i2", "i4"]);
    expect(filtrerChronologie(lignes, { ...sans, astreinte: true }).map((l) => l.i.id)).toEqual(["i3"]);
    expect(filtrerChronologie(lignes, { ...sans, astreinte: true, type: "preventif" })).toEqual([]);
  });

  const ferme = { id: "f1", nom: "GAEC des Trois Chenes", commune: "Plouigneau" };
  const equipements = [
    { id: "e1", fermeId: "f1", nom: "Robot 1", categorie: "Station de traite" as const, numeroSerie: "RT-1", modele: "VMS V300" as const, generation: null, notes: "NOTEPRIVEEEQUIPE" },
    { id: "e2", fermeId: "f1", nom: "Robot 2", categorie: "Station de traite" as const, numeroSerie: "", modele: null, generation: null, notes: "NOTEPRIVEEEQUIPE" },
    { id: "e9", fermeId: "f2", nom: "Ailleurs", categorie: "Autre" as const, numeroSerie: "", modele: null, generation: null, notes: "" },
  ];

  it("bilan annuel : interventions de l'année sur la ferme, chiffres et pièces, jamais les notes entre techs", async () => {
    const d = donneesBilan({ nom: "Concession Ouest", adresse: "", telephone: "" }, ferme, equipements, toutes, 2026);
    expect([d.preventifs, d.depannages, d.minutesDepannage]).toEqual([1, 2, 125]);
    expect(d.lignes.map((l) => l.date)).toEqual(["2026-06-10", "2026-12-02", "2026-12-02"]);
    expect(d.equipements.map((e) => e.nom)).toEqual(["Robot 1", "Robot 2"]);
    expect(d.pieces).toEqual([
      { reference: "45120078", designation: "Joint", quantite: 5 },
      { reference: "98765432", designation: "Capteur de position bras", quantite: 1 },
    ]);
    expect(JSON.stringify(d)).not.toContain("NOTEPRIVEEEQUIPE");
    const { octetsBilanPdf } = await import("@/lib/bilan-pdf");
    const pdf = textePdf(octetsBilanPdf(d));
    expect(pdf).toContain("Bilan annuel 2026");
    expect(pdf).not.toContain("NOTEPRIVEEEQUIPE");
  });

  it("cumule les quantités par référence, sans tenir compte des espaces", () => {
    expect(cumulerPieces([DEPANNAGE, NUIT]).map((p) => [p.reference, p.quantite])).toEqual([["45120078", 5], ["98765432", 1]]);
  });

  it("stats : périodes de 30 jours, 90 jours, 12 mois et année en cours", () => {
    expect(debutPeriode("30j", "2026-12-17")).toBe("2026-11-18");
    expect(debutPeriode("90j", "2026-12-17")).toBe("2026-09-19");
    expect(debutPeriode("12m", "2026-12-17")).toBe("2025-12-18");
    expect(debutPeriode("annee", "2026-12-17")).toBe("2026-01-01");
  });

  it("stats : indicateurs, tops et répartition par technicien sur la période", () => {
    const s = statistiques(toutes, equipements, [ferme], [{ date: "2026-06-10", minutes: 30 }, { date: "2025-01-01", minutes: 600 }], "2026-01-01", "2026-12-17");
    expect([s.total, s.depannages, s.preventifs, s.minutesDepannage, s.enAttenteCodial, s.minutesAstreinte]).toEqual([3, 2, 1, 125, 1, 30]);
    expect(s.topEquipements).toEqual([{ equipementId: "e1", equipement: "Robot 1", ferme: "GAEC des Trois Chenes", depannages: 2, minutes: 125 }]);
    expect(s.topPieces[0]).toEqual({ reference: "45120078", designation: "Joint", quantite: 5 });
    expect(s.parTechnicien).toEqual([{ technicien: "Julien Morel", nombre: 2 }, { technicien: "Sophie Lambert", nombre: 1 }]);
  });
});


describe("astreinte à la frontière du week-end", async () => {
  const { segmentsAstreinte, totauxAstreinte } = await import("@/lib/traite");
  it("vendredi 23h → samedi 1h : 1h semaine et 1h week-end", () => {
    const portions = segmentsAstreinte("2026-12-18", "23:00", "01:00", 120);
    expect(portions).toEqual([
      { date: "2026-12-18", debut: "23:00", fin: "00:00", minutes: 60, periode: "semaine_hors_horaires" },
      { date: "2026-12-19", debut: "00:00", fin: "01:00", minutes: 60, periode: "weekend" },
    ]);
    expect(totauxAstreinte(portions)).toEqual({ semaine: 60, weekend: 60, total: 120 });
  });
});

describe("messages d'erreur à l'ajout d'un membre", async () => {
  const { messageErreurCompte } = await import("@/lib/traite");
  it("traduit les refus connus", () => {
    expect(messageErreurCompte("A user with this email address has already been registered")).toBe("Un compte existe déjà avec cet e-mail.");
    expect(messageErreurCompte("Password should be at least 6 characters.")).toBe("Le mot de passe doit contenir au moins 6 caractères.");
  });
  it("montre tel quel un refus inconnu, jamais un texte vague", () => {
    expect(messageErreurCompte("Database error creating new user")).toBe("Création refusée par le serveur : Database error creating new user");
  });
});

describe("secrétariat : rapports saisis dans Codial", async () => {
  const { trierSaisisEnBas } = await import("@/lib/traite");
  it("garde les rapports à saisir en haut et descend les saisis, sans changer l'ordre de chaque groupe", () => {
    const l = (id: string, saisiCodial: boolean) => ({ id, i: { saisiCodial } });
    const tri = trierSaisisEnBas([l("a", true), l("b", false), l("c", true), l("d", false)]);
    expect(tri.map((x) => x.id)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("accès du compte : Super-Admin, visite d'une concession, suspension", async () => {
  const { lireEtatAcces } = await import("@/lib/traite");
  const base = { user_id: "u", nom_complet: "Jean", role: "admin", concession_id: "c1", concession_nom: "ALDS", concession_active: true, est_super_admin: false, concession_inspectee_id: null, concession_inspectee_nom: null, concession_effective_id: "c1" };
  it("un compte normal d'une concession suspendue est bloqué", () => {
    const etat = lireEtatAcces({ ...base, concession_active: false, concession_effective_id: null });
    expect(etat?.suspendue).toBe(true);
    expect(etat?.superAdmin).toBe(false);
  });
  it("le Super-Admin n'est jamais bloqué et voit la concession qu'il consulte", () => {
    const etat = lireEtatAcces({ ...base, concession_active: false, est_super_admin: true, concession_inspectee_id: "c2", concession_inspectee_nom: "Client", concession_effective_id: "c2" });
    expect(etat?.suspendue).toBe(false);
    expect(etat?.inspection).toEqual({ id: "c2", nom: "Client" });
    expect(etat?.concessionEffectiveId).toBe("c2");
  });
  it("un compte normal n'est jamais Super-Admin ni en visite, même si la base renvoie une concession consultée", () => {
    const etat = lireEtatAcces({ ...base, concession_inspectee_id: "c2", concession_inspectee_nom: "Client" });
    expect(etat?.superAdmin).toBe(false);
    expect(etat?.inspection).toBeNull();
  });
  it("un compte sans concession n'a pas d'accès", () => {
    expect(lireEtatAcces({ user_id: "u", error: "Profil introuvable." })).toBeNull();
  });
});

describe("Optitraite : contrôle annuel", async () => {
  const { compteursOptitraite, dernierControleRestant, echeanceOptitraite, echeancierOptitraite, filtrerOptitraite, remplaceDernierOptitraite } = await import("@/lib/traite");
  const jour = "2026-12-18";
  it("le prochain Optitraite est attendu 1 an après le dernier", () => {
    expect(echeanceOptitraite("2026-03-12", jour).prochain).toBe("2027-03-12");
  });
  it("donne le statut selon l'échéance : en retard, ce mois-ci, mois prochain, à venir, à planifier sans date", () => {
    expect(echeanceOptitraite("2025-12-17", jour).statut).toBe("retard");
    expect(echeanceOptitraite("2025-12-18", jour).statut).toBe("ce-mois");
    expect(echeanceOptitraite("2025-12-30", jour).statut).toBe("ce-mois");
    expect(echeanceOptitraite("2026-01-10", jour).statut).toBe("mois-prochain");
    expect(echeanceOptitraite("2026-09-01", jour).statut).toBe("a-venir");
    expect(echeanceOptitraite(null, jour)).toEqual({ dernier: null, prochain: null, statut: "a-planifier" });
  });
  const fermes = [{ id: "f1", nom: "GAEC du Pré", commune: "Vire" }, { id: "f2", nom: "EARL Été", commune: "Caen" }];
  const robot = (id: string, fermeId: string, dernierOptitraite: string | null, categorie: "Station de traite" | "Autre" = "Station de traite") => ({ id, nom: id, categorie, fermeId, numeroSerie: `SN-${id}`, dernierOptitraite });
  const parc = [robot("ok", "f1", "2026-09-01"), robot("jamais", "f1", null), robot("retard", "f2", "2025-03-25"), robot("prochain", "f2", "2026-01-10"), robot("mois", "f1", "2025-12-30"), robot("tank", "f1", null, "Autre")];
  const lignes = echeancierOptitraite(parc, fermes, jour);
  it("ne liste que les stations de traite, triées par priorité", () => {
    expect(lignes.map((l) => l.equipement.id)).toEqual(["retard", "mois", "prochain", "jamais", "ok"]);
  });
  it("compte les robots en retard, à faire ce mois-ci et à jour", () => {
    expect(compteursOptitraite(lignes)).toEqual({ retard: 1, ceMois: 1, aJour: 2 });
  });
  it("filtre par statut et recherche la ferme ou le numéro de série, sans tenir compte des accents", () => {
    expect(filtrerOptitraite(lignes, "retard", "").map((l) => l.equipement.id)).toEqual(["retard"]);
    expect(filtrerOptitraite(lignes, "tous", "ete").map((l) => l.equipement.id)).toEqual(["retard", "prochain"]);
    expect(filtrerOptitraite(lignes, "tous", "sn-jam").map((l) => l.equipement.id)).toEqual(["jamais"]);
  });
  it("une validation ne remplace la date de la fiche que si elle est plus récente ou si la fiche est vide", () => {
    expect(remplaceDernierOptitraite(null, "2026-12-18")).toBe(true);
    expect(remplaceDernierOptitraite("2026-03-12", "2026-12-18")).toBe(true);
    expect(remplaceDernierOptitraite("2026-12-18", "2025-06-01")).toBe(false);
  });
  it("après une suppression, la date revient au contrôle restant le plus récent", () => {
    expect(dernierControleRestant(["2024-05-02", "2025-06-01", "2023-01-09"])).toBe("2025-06-01");
    expect(dernierControleRestant([])).toBeNull();
  });
});

describe("préventifs par ferme : kits, échéances et vues par mois", async () => {
  const { entretienPlusRecent, kitPrecedent, kitSuivant, libelleMois, preventifEnRetard, suiviApresEntretien, vuePreventifs, vuePreventifsParDefaut } = await import("@/lib/traite");
  const jour = "2026-12-18";
  it("le kit suivant est + 1 et le 12 revient à 1 ; le précédent est - 1 et le 1 revient à 12", () => {
    expect(kitSuivant(4)).toBe(5);
    expect(kitSuivant(12)).toBe(1);
    expect(kitPrecedent(5)).toBe(4);
    expect(kitPrecedent(1)).toBe(12);
  });
  it("un entretien validé fixe le prochain à + 4 mois et, si le kit est précisé, le kit suivant", () => {
    expect(suiviApresEntretien("2026-12-18", 12)).toEqual({ dernierEntretien: "2026-12-18", prochainEntretien: "2027-04-18", dernierKit: 12, prochainKit: 1 });
    expect(suiviApresEntretien("2026-11-20", null)).toEqual({ dernierEntretien: "2026-11-20", prochainEntretien: "2027-03-20" });
  });
  it("une intervention préventive ne met la ferme à jour que si elle n'est pas plus ancienne que le dernier entretien", () => {
    expect(entretienPlusRecent(null, "2026-12-01")).toBe(true);
    expect(entretienPlusRecent("2026-12-01", "2026-12-01")).toBe(true);
    expect(entretienPlusRecent("2026-12-01", "2026-11-30")).toBe(false);
  });
  it("en retard : uniquement avant le 1er jour du mois en cours", () => {
    expect(preventifEnRetard("2026-11-30", jour)).toBe(true);
    expect(preventifEnRetard("2026-12-01", jour)).toBe(false);
    expect(preventifEnRetard("2026-12-05", jour)).toBe(false);
    expect(preventifEnRetard(null, jour)).toBe(false);
  });
  const f = (id: string, dernierEntretien: string | null, prochainEntretien: string | null) => ({ id, nom: id, dernierEntretien, prochainEntretien });
  const fermes = [f("retard", "2026-07-10", "2026-11-10"), f("decembre", "2026-08-05", "2026-12-05"), f("janvier", "2026-09-20", "2027-01-20"), f("faite", "2026-12-02", "2027-04-02"), f("sans", null, null)];
  it("filtre strictement par mois, avec les fermes déjà validées ce mois-là à part", () => {
    expect(vuePreventifs(fermes, "retard", jour).aFaire.map((x) => x.id)).toEqual(["retard"]);
    const decembre = vuePreventifs(fermes, "2026-12", jour);
    expect(decembre.aFaire.map((x) => x.id)).toEqual(["decembre"]);
    expect(decembre.validees.map((x) => x.id)).toEqual(["faite"]);
    expect(vuePreventifs(fermes, "2027-01", jour).aFaire.map((x) => x.id)).toEqual(["janvier"]);
    expect(vuePreventifs(fermes, "sans", jour).aFaire.map((x) => x.id)).toEqual(["sans"]);
    expect(vuePreventifs(fermes, "toutes", jour).aFaire.map((x) => x.id)).toEqual(["retard", "decembre", "janvier", "faite"]);
  });
  it("une ferme en retard validée sort aussitôt des retards", () => {
    const apres = fermes.map((x) => (x.id === "retard" ? { ...x, ...suiviApresEntretien("2026-12-18", 3) } : x));
    expect(vuePreventifs(apres, "retard", jour).aFaire).toEqual([]);
    expect(vuePreventifs(apres, "2026-12", jour).validees.map((x) => x.id)).toEqual(["retard", "faite"]);
  });
  it("ouvre sur les retards s'il y en a, sinon sur le mois en cours", () => {
    expect(vuePreventifsParDefaut(fermes, jour)).toBe("retard");
    expect(vuePreventifsParDefaut(fermes.slice(1), jour)).toBe("2026-12");
  });
  it("nomme les mois en clair", () => {
    expect(libelleMois("2026-12")).toBe("Décembre 2026");
    expect(libelleMois("2027-01-20", true)).toBe("Janv. 2027");
  });
});

describe("taille des documents techniques", () => {
  it("accepte un PDF jusqu'à la limite comprise", () => {
    expect(erreurTailleDoc(0)).toBeNull();
    expect(erreurTailleDoc(TAILLE_MAX_DOC)).toBeNull();
  });

  it("refuse un PDF plus gros que la limite en nommant cette limite", () => {
    expect(erreurTailleDoc(TAILLE_MAX_DOC + 1)).toBe(`Fichier trop volumineux (${LIMITE_DOC_MO} Mo au plus).`);
  });
});

describe("messagerie", () => {
  it("réserve le canal Techniciens aux techniciens et au Super-Admin, sans les admins", () => {
    expect(accesCanalTechniciens({ role: "tech", superAdmin: false })).toBe(true);
    expect(accesCanalTechniciens({ role: "admin", superAdmin: false })).toBe(false);
    expect(accesCanalTechniciens({ role: "admin", superAdmin: true })).toBe(true);
    expect(accesCanalTechniciens({ role: "secretaire", superAdmin: false })).toBe(false);
    expect(accesCanalTechniciens({ role: "secretaire", superAdmin: true })).toBe(true);
  });
  it("ne propose les notifications qu'une seule fois", () => {
    expect(doitProposerNotifications("default", false, false)).toBe(true);
    expect(doitProposerNotifications("default", true, false)).toBe(false);
    expect(doitProposerNotifications("default", false, true)).toBe(false);
    expect(doitProposerNotifications("granted", false, false)).toBe(false);
    expect(doitProposerNotifications("denied", false, false)).toBe(false);
    expect(doitProposerNotifications(null, false, false)).toBe(false);
  });
  it("redemande les notifications aux techniciens non activés, et à eux seuls", () => {
    const base = { role: "tech" as const, permission: "default", coupe: false, iphoneHorsEcran: false, faite: false };
    expect(relanceTechnicien(base)).toBe("activer");
    expect(relanceTechnicien({ ...base, permission: "granted", coupe: true })).toBe("activer");
    expect(relanceTechnicien({ ...base, permission: "denied" })).toBe("bloquees");
    expect(relanceTechnicien({ ...base, permission: null, iphoneHorsEcran: true })).toBe("iphone");
    expect(relanceTechnicien({ ...base, permission: "granted" })).toBeNull();
    expect(relanceTechnicien({ ...base, faite: true })).toBeNull();
    expect(relanceTechnicien({ ...base, role: "admin" })).toBeNull();
    expect(relanceTechnicien({ ...base, role: "secretaire" })).toBeNull();
  });
  it("compte les messages reçus après la dernière lecture, jamais les siens", () => {
    const messages = [
      { salonId: "a", auteurId: "paul", date: "2026-12-18T10:00:00.000000+00:00" },
      { salonId: "a", auteurId: "paul", date: "2026-12-18T11:00:00.000000+00:00" },
      { salonId: "a", auteurId: "moi", date: "2026-12-18T12:00:00.000000+00:00" },
      { salonId: "b", auteurId: "lea", date: "2026-12-18T09:00:00.000000+00:00" },
    ];
    expect(compterNonLus(messages, "moi", { a: "2026-12-18T10:00:00.000000+00:00" })).toEqual({ a: 1, b: 1 });
    expect(compterNonLus(messages, "moi", { a: "2026-12-18T11:00:00.000000+00:00", b: "2026-12-18T09:00:00.000000+00:00" })).toEqual({});
    expect(libelleNonLus(3)).toBe("3");
    expect(libelleNonLus(140)).toBe("99+");
  });
  it("notifie seulement si c'est autorisé et que le fil n'est pas déjà à l'écran", () => {
    const base = { permission: "granted", auteurId: "paul", moi: "moi", salonId: "a", filOuvert: null, pageVisible: true };
    expect(doitNotifier(base)).toBe(true);
    expect(doitNotifier({ ...base, filOuvert: "a" })).toBe(false);
    expect(doitNotifier({ ...base, filOuvert: "a", pageVisible: false })).toBe(true);
    expect(doitNotifier({ ...base, filOuvert: "b" })).toBe(true);
    expect(doitNotifier({ ...base, permission: "default" })).toBe(false);
    expect(doitNotifier({ ...base, permission: "denied" })).toBe(false);
    expect(doitNotifier({ ...base, auteurId: "moi" })).toBe(false);
  });
  it("relit les dates de lecture gardées sur l'appareil", () => {
    expect(lireLusChat('{"a":"2026-12-18T10:00:00Z","b":3}')).toEqual({ a: "2026-12-18T10:00:00Z" });
    expect(lireLusChat("pas du json")).toEqual({});
    expect(lireLusChat(null)).toEqual({});
  });
});

describe("rapport préventif depuis l'échéancier", () => {
  it("garde la mention du kit et ajoute les travaux saisis", () => {
    expect(travauxPreventif(4, "  Remplacement du flexible de lavage  ")).toBe("Entretien préventif Kit 4\nRemplacement du flexible de lavage");
    expect(travauxPreventif(4, "")).toBe("Entretien préventif Kit 4");
    expect(travauxPreventif(null, "Graissage")).toBe("Entretien préventif\nGraissage");
  });
  it("ne crée un rapport que pour les robots cochés, dans l'ordre de la ferme", () => {
    const robots = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(robotsDuRapportPreventif(robots, ["b"]).map((e) => e.id)).toEqual(["b"]);
    expect(robotsDuRapportPreventif(robots, ["c", "a"]).map((e) => e.id)).toEqual(["a", "c"]);
    expect(robotsDuRapportPreventif(robots, [])).toEqual([]);
    expect(robotsDuRapportPreventif(robots, ["hors de la ferme"])).toEqual([]);
  });
});

describe("secteurs et compresseurs", () => {
  const jour = "2026-12-18";
  it("regroupe par secteur, Sans secteur en dernier, sans changer la priorité", () => {
    const lignes = [
      { id: "retard-sud", secteur: "Sud" },
      { id: "retard-vide", secteur: "" },
      { id: "mois-nord", secteur: "Nord" },
      { id: "ok-sud", secteur: " Sud " },
      { id: "ok-indefini", secteur: undefined },
    ];
    expect(grouperParSecteur(lignes, (l) => l.secteur).map((g) => [g.secteur, g.lignes.map((l) => l.id)])).toEqual([
      ["Nord", ["mois-nord"]],
      ["Sud", ["retard-sud", "ok-sud"]],
      ["Sans secteur", ["retard-vide", "ok-indefini"]],
    ]);
  });
  it("calcule l'échéance du compresseur : dernier entretien + périodicité, 1 an par défaut", () => {
    expect(echeanceCompresseur("2023-06-10", 4, jour)).toEqual({ dernier: "2023-06-10", echeance: "2027-06-10", statut: "a-jour" });
    expect(echeanceCompresseur("2022-12-17", 4, jour)).toEqual({ dernier: "2022-12-17", echeance: "2026-12-17", statut: "retard" });
    expect(echeanceCompresseur("2022-12-18", 4, jour).statut).toBe("a-jour");
    expect(echeanceCompresseur("2025-01-01", 1, jour).statut).toBe("retard");
    expect(echeanceCompresseur("2026-06-10", null, jour)).toEqual({ dernier: "2026-06-10", echeance: "2027-06-10", statut: "a-jour" });
    expect(echeanceCompresseur("2025-06-10", 0, jour)).toEqual({ dernier: "2025-06-10", echeance: "2026-06-10", statut: "retard" });
    expect(libellePeriodicite(null)).toBe("tous les ans");
    expect(libellePeriodicite(1)).toBe("tous les ans");
    expect(libellePeriodicite(4)).toBe("tous les 4 ans");
    expect(echeanceCompresseur(null, 4, jour)).toEqual({ dernier: null, echeance: null, statut: "a-faire" });
    expect(ajouterAnnees("2024-02-29", 1)).toBe("2025-02-28");
  });
  it("liste toutes les fermes, même sans date : en retard, à faire, puis à jour", () => {
    const fermes = [
      { id: "ok", nom: "Ok", secteur: "", intervalleCompresseur: 4, dernierCompresseur: "2025-01-01" },
      { id: "jamais", nom: "Jamais", secteur: "", intervalleCompresseur: 4, dernierCompresseur: null },
      { id: "retard", nom: "Retard", secteur: "", intervalleCompresseur: 2, dernierCompresseur: "2024-01-01" },
    ];
    const lignes = listeCompresseurs(fermes, jour);
    expect(lignes.map((l) => l.ferme.id)).toEqual(["retard", "jamais", "ok"]);
    expect(compteursCompresseurs(lignes)).toEqual({ retard: 1, "a-faire": 1, "a-jour": 1 });
  });
  it("ne recule jamais la date du dernier entretien", () => {
    expect(remplaceDernierCompresseur(null, "2026-01-01")).toBe(true);
    expect(remplaceDernierCompresseur("2025-01-01", "2026-01-01")).toBe(true);
    expect(remplaceDernierCompresseur("2026-06-01", "2026-01-01")).toBe(false);
  });
});

describe("file d'attente locale", () => {
  it("affiche hors ligne, en attente, synchronisé ou en ligne", () => {
    expect(etatReseau(false, 0, false)).toBe("hors-ligne");
    expect(etatReseau(false, 2, false)).toBe("hors-ligne");
    expect(etatReseau(true, 2, true)).toBe("en-attente");
    expect(etatReseau(true, 0, true)).toBe("synchronise");
    expect(etatReseau(true, 0, false)).toBe("en-ligne");
  });
  it("relit la file gardée sur l'appareil en écartant ce qui est abîmé", () => {
    const bonne = { id: "1", creeLe: "2026-12-18T10:00:00Z", essais: 0, action: { type: "secteur", fermeId: "f", secteur: "Nord" } };
    expect(lireFileAttente(JSON.stringify([bonne, { id: "2" }, { ...bonne, action: { type: "inconnu", fermeId: "f" } }]))).toEqual([bonne]);
    expect(lireFileAttente("pas du json")).toEqual([]);
    expect(lireFileAttente(null)).toEqual([]);
  });
});

describe("statistiques enrichies", () => {
  const i = (date: string, probleme: string, plus: Partial<{ type: "depannage" | "preventif"; dureeMinutes: number | null; astreinte: boolean; saisiCodial: boolean }> = {}) => ({
    date,
    probleme,
    type: "depannage" as const,
    dureeMinutes: 60,
    astreinte: false,
    saisiCodial: false,
    ...plus,
  });
  const liste = [
    i("2026-12-01", "PB LAVAGE VMS1", { saisiCodial: true }),
    i("2026-12-02", "Pb de lavage V300", { astreinte: true, dureeMinutes: 30 }),
    i("2026-12-03", "PB LAVAGES"),
    i("2026-12-04", "FUITE EAU VMS2", { dureeMinutes: null }),
    i("2026-12-05", "", { type: "preventif" }),
    i("2026-10-01", "PB LAVAGE"),
  ];
  it("regroupe les variantes d'une même panne", () => {
    expect(normaliserPanne("PB LAVAGE VMS1")).toBe("Lavage");
    expect(normaliserPanne("Pb de lavage V300")).toBe("Lavage");
    expect(normaliserPanne("PB DE BRANCHEMENTS")).toBe("Branchement");
    expect(normaliserPanne("CHANGEMENT MOTEUR DE ROTATION")).toBe("Changement moteur rotation");
    expect(normaliserPanne("  ")).toBe("Non précisé");
  });
  it("garde la période et écarte l'archive Codial sur demande", () => {
    expect(interventionsPeriode(liste, "2026-12-01", "2026-12-31", true)).toHaveLength(5);
    expect(interventionsPeriode(liste, "2026-12-01", "2026-12-31", false)).toHaveLength(4);
  });
  it("compte les interventions, le temps et la part d'astreinte", () => {
    expect(compteursPeriode(interventionsPeriode(liste, "2026-12-01", "2026-12-31", true))).toEqual({ interventions: 5, minutes: 210, astreinte: 1, journee: 4, partAstreinte: 20 });
    expect(compteursPeriode([])).toEqual({ interventions: 0, minutes: 0, astreinte: 0, journee: 0, partAstreinte: 0 });
  });
  it("classe les pannes les plus fréquentes parmi les dépannages", () => {
    expect(topPannes(interventionsPeriode(liste, "2026-12-01", "2026-12-31", true))).toEqual([
      { panne: "Lavage", nombre: 3, minutes: 150, part: 75 },
      { panne: "Fuite eau", nombre: 1, minutes: 0, part: 25 },
    ]);
    expect(topPannes([])).toEqual([]);
  });
});

describe("suppressions protégées et doublons", () => {
  const compte = (role: "tech" | "secretaire" | "admin", superAdmin = false, visite = false) => ({ role, superAdmin, inspection: visite ? { id: "c2", nom: "Client" } : null });

  it("réserve la suppression d'un équipement ou d'une intervention à l'Admin et au Super-Admin", () => {
    expect(droitsSuppression(compte("tech"))).toEqual({ equipement: false, intervention: false, ferme: false });
    expect(droitsSuppression(compte("secretaire"))).toEqual({ equipement: false, intervention: false, ferme: false });
    expect(droitsSuppression(compte("admin"))).toEqual({ equipement: true, intervention: true, ferme: false });
    expect(droitsSuppression(compte("tech", true))).toMatchObject({ equipement: true, intervention: true });
  });

  it("réserve la suppression d'une ferme au Super-Admin uniquement", () => {
    expect(droitsSuppression(compte("admin")).ferme).toBe(false);
    expect(droitsSuppression(compte("admin", true)).ferme).toBe(true);
  });

  it("bloque toute suppression quand le Super-Admin consulte une concession cliente", () => {
    expect(droitsSuppression(compte("admin", true, true))).toEqual({ equipement: false, intervention: false, ferme: false });
  });

  it("débloque l'équipement avec son nom exact ou SUPPRIMER, la ferme avec son nom exact seulement", () => {
    expect(confirmationSuppression("Robot 1", "Robot 1", true)).toBe(true);
    expect(confirmationSuppression("SUPPRIMER", "Robot 1", true)).toBe(true);
    expect(confirmationSuppression("robot 1", "Robot 1", true)).toBe(false);
    expect(confirmationSuppression("supprimer", "Robot 1", true)).toBe(false);
    expect(confirmationSuppression("", "Robot 1", true)).toBe(false);
    expect(confirmationSuppression("GAEC des Trois Chenes", "GAEC des Trois Chenes")).toBe(true);
    expect(confirmationSuppression("SUPPRIMER", "GAEC des Trois Chenes")).toBe(false);
  });

  it("alerte si un équipement de la ferme porte déjà le même nom ou numéro de série", () => {
    const eqs = [
      { id: "a", nom: "Robot 1", numeroSerie: "SN-100" },
      { id: "b", nom: "Robot 2", numeroSerie: "" },
    ];
    expect(doublonsEquipement(eqs, { nom: " robot 1 ", numeroSerie: "" })).toEqual({ nom: true, serie: false });
    expect(doublonsEquipement(eqs, { nom: "Robot 3", numeroSerie: "sn-100" })).toEqual({ nom: false, serie: true });
    expect(doublonsEquipement(eqs, { nom: "Robot 3", numeroSerie: "" })).toEqual({ nom: false, serie: false });
    // Modifier un équipement ne le signale pas comme doublon de lui-même.
    expect(doublonsEquipement(eqs, { nom: "Robot 1", numeroSerie: "SN-100" }, "a")).toEqual({ nom: false, serie: false });
  });
});

describe("droits d'administration, historique récent et récapitulatif commandes", async () => {
  const { debutHistoriqueRecent, estAdminConcession, fusionnerInterventions, lienPlans, recapCommandes, texteRecapCommandes, voitSecretariat } = await import("@/lib/traite");

  it("le Super-Admin accède aux écrans d'administration même avec un rôle de base technicien", () => {
    expect(estAdminConcession({ role: "tech", superAdmin: true })).toBe(true);
    expect(estAdminConcession({ role: "admin", superAdmin: false })).toBe(true);
    expect(estAdminConcession({ role: "tech", superAdmin: false })).toBe(false);
    expect(estAdminConcession({ role: "secretaire", superAdmin: false })).toBe(false);
  });

  it("le Secrétariat est masqué pour le technicien standard seulement", () => {
    expect(voitSecretariat({ role: "tech", superAdmin: false })).toBe(false);
    expect(voitSecretariat({ role: "tech", superAdmin: true })).toBe(true);
    expect(voitSecretariat({ role: "secretaire", superAdmin: false })).toBe(true);
    expect(voitSecretariat({ role: "admin", superAdmin: false })).toBe(true);
  });

  it("charge par défaut les 12 derniers mois", () => {
    expect(debutHistoriqueRecent("2026-12-20")).toBe("2025-12-20");
    expect(debutHistoriqueRecent("2024-02-29")).toBe("2023-02-28");
  });

  it("réunit l'historique récent et ancien sans doublon", () => {
    expect(fusionnerInterventions([{ id: "a" }, { id: "b" }], [{ id: "b" }, { id: "c" }]).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("lance l'itinéraire dans Plans", () => {
    expect(lienPlans({ nom: "GAEC du Pré", commune: "Vitré", adresse: "" })).toBe("https://maps.apple.com/?daddr=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9");
  });

  it("cumule par référence les pièces à recommander des rapports non saisis, avec les fermes", () => {
    const piece = (reference: string, quantite: number, aRecommander: boolean, designation = "") => ({ reference, designation, quantite, aRecommander });
    const recap = recapCommandes([
      { ferme: "GAEC B", i: { saisiCodial: false, pieces: [piece("ab 12", 2, true, "Joint"), piece("ZZ-9", 1, false)] } },
      { ferme: "GAEC A", i: { saisiCodial: false, pieces: [piece("AB12", 3, true), piece("", 1, true, "Tuyau lait")] } },
      { ferme: "GAEC C", i: { saisiCodial: true, pieces: [piece("AB12", 10, true)] } },
    ]);
    expect(recap).toEqual([
      { reference: "ab 12", designation: "Joint", quantite: 5, fermes: ["GAEC A", "GAEC B"] },
      { reference: "", designation: "Tuyau lait", quantite: 1, fermes: ["GAEC A"] },
    ]);
    expect(texteRecapCommandes(recap)).toBe("ab 12 x 5 - Joint (GAEC A, GAEC B)\n(sans référence) x 1 - Tuyau lait (GAEC A)");
  });
});

describe("recherche de fermes, secteur, brouillons en attente et validation Codial groupée", async () => {
  const { aValiderCodial, brouillonEnAttente, confirmationGroupee, dansSecteur, fermeCorrespond, suiviBilan, SANS_SECTEUR } = await import("@/lib/traite");
  const ferme = { nom: "GAEC du Pré", commune: "Châteaubriant", secteur: "Nord" };
  const robots = [{ nom: "Robot 1", numeroSerie: "RT-4521" }];

  it("retrouve une ferme par son nom, sa commune, son secteur, un robot ou un numéro de série", () => {
    expect(fermeCorrespond(ferme, robots, "")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "pre")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "chateaubriant")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "nord")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "robot 1")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "4521")).toBe(true);
    expect(fermeCorrespond(ferme, robots, "pré vitré")).toBe(false);
    expect(fermeCorrespond(ferme, [], "4521")).toBe(false);
  });

  it("filtre par secteur, « Sans secteur » pour les fermes sans secteur", () => {
    expect(dansSecteur({ secteur: "Nord" }, "")).toBe(true);
    expect(dansSecteur({ secteur: " Nord " }, "Nord")).toBe(true);
    expect(dansSecteur({ secteur: "Sud" }, "Nord")).toBe(false);
    expect(dansSecteur({ secteur: "" }, SANS_SECTEUR)).toBe(true);
    expect(dansSecteur({ secteur: "Nord" }, SANS_SECTEUR)).toBe(false);
  });

  it("un brouillon compte comme rapport en attente seulement s'il contient une saisie ou si l'envoi a échoué", () => {
    const vide = { type: "depannage", date: "2026-12-20", technicien: "Paul", probleme: "", travaux: "", remarques: "", pieces: [], aPrevoir: "" };
    expect(brouillonEnAttente("e1", vide)).toBeNull();
    expect(brouillonEnAttente("e1", null)).toBeNull();
    expect(brouillonEnAttente("e1", { ...vide, pieces: [{ reference: " ", quantite: 1 }] })).toBeNull();
    expect(brouillonEnAttente("e1", { ...vide, travaux: "Changé le joint" })).toEqual({ equipementId: "e1", date: "2026-12-20", type: "depannage", nonEnvoye: false });
    expect(brouillonEnAttente("e1", { ...vide, type: "preventif", pieces: [{ reference: "AB12", quantite: 1 }] })?.type).toBe("preventif");
    expect(brouillonEnAttente("e1", { ...vide, nonEnvoye: true })?.nonEnvoye).toBe(true);
  });

  it("validation groupée : seuls les rapports cochés, affichés et pas encore saisis sont validés", () => {
    const lignes = [{ i: { id: "a", saisiCodial: false } }, { i: { id: "b", saisiCodial: true } }, { i: { id: "c", saisiCodial: false } }];
    expect(aValiderCodial(["c", "b", "a", "absent"], lignes).map((l) => l.i.id)).toEqual(["a", "c"]);
    expect(aValiderCodial([], lignes)).toEqual([]);
  });

  it("validation groupée : il faut retaper exactement le nombre de rapports", () => {
    expect(confirmationGroupee("7", 7)).toBe(true);
    expect(confirmationGroupee(" 7 ", 7)).toBe(true);
    expect(confirmationGroupee("", 7)).toBe(false);
    expect(confirmationGroupee("6", 7)).toBe(false);
    expect(confirmationGroupee("0", 0)).toBe(false);
  });

  it("bilan annuel : suivi préventif, Optitraite par robot (dernier + 1 an) et compresseur (dernier + périodicité)", () => {
    const suivi = suiviBilan(
      { dernierEntretien: "2026-09-10", dernierKit: 3, prochainEntretien: "2027-01-10", prochainKit: 4, dernierCompresseur: "2024-05-02", intervalleCompresseur: 4 },
      [{ nom: "Robot 1", dernierOptitraite: "2026-03-15" }, { nom: "Robot 2", dernierOptitraite: null }],
      "2026-12-20",
    );
    expect(suivi).toEqual([
      { libelle: "Maintenance préventive", dernier: "10/09/2026 (kit 3)", prochain: "10/01/2027 (kit 4)" },
      { libelle: "Contrôle Optitraite - Robot 1", dernier: "15/03/2026", prochain: "15/03/2027" },
      { libelle: "Contrôle Optitraite - Robot 2", dernier: "Non renseigné", prochain: "À planifier" },
      { libelle: "Entretien compresseur", dernier: "02/05/2024", prochain: "02/05/2028" },
    ]);
  });
});

describe("compte-rendu unique", () => {
  it("affiche le compte-rendu principal, et les anciens travaux seulement s'ils disent autre chose", () => {
    expect(compteRendu({ probleme: "Fuite réparée, joint changé", travaux: "" })).toEqual({ principal: "Fuite réparée, joint changé", complement: "" });
    expect(compteRendu({ probleme: "Fuite", travaux: "Joint changé" })).toEqual({ principal: "Fuite", complement: "Joint changé" });
    expect(compteRendu({ probleme: "Fuite", travaux: " Fuite " })).toEqual({ principal: "Fuite", complement: "" });
    expect(compteRendu({ probleme: "PB LAVAGE", travaux: MENTION_ARCHIVE_EXCEL })).toEqual({ principal: "PB LAVAGE", complement: "" });
  });
  it("un ancien rapport sans problème montre ses travaux comme compte-rendu, jamais la mention d'archive", () => {
    expect(compteRendu({ probleme: "", travaux: "Entretien préventif Kit 4" })).toEqual({ principal: "Entretien préventif Kit 4", complement: "" });
    expect(compteRendu({ probleme: "", travaux: MENTION_ARCHIVE_EXCEL })).toEqual({ principal: "", complement: "" });
    expect(texteCompteRendu({ probleme: "Fuite", travaux: "Joint changé" })).toBe("Fuite\n\nJoint changé");
  });
});

describe("modification d'une intervention", () => {
  it("est réservée à son auteur, jamais en consultation d'une concession cliente", () => {
    expect(peutModifierIntervention({ id: "u1", inspection: null }, { techId: "u1" })).toBe(true);
    expect(peutModifierIntervention({ id: "admin", inspection: null }, { techId: "u1" })).toBe(false);
    expect(peutModifierIntervention({ id: "u1", inspection: null }, { techId: null })).toBe(false);
    expect(peutModifierIntervention({ id: "u1", inspection: null }, {})).toBe(false);
    expect(peutModifierIntervention({ id: "u1", inspection: { id: "c2", nom: "Cliente" } }, { techId: "u1" })).toBe(false);
  });
});

describe("pièces à commander d'un rapport", () => {
  it("ne copie que les pièces à commander, avec la mention garantie", () => {
    const pieces = [
      { reference: "A1", designation: "Joint", quantite: 2, aRecommander: true },
      { reference: "B2", designation: "", quantite: 1, aRecommander: false },
      { reference: "C3", designation: "Capteur", quantite: 1, aRecommander: true, sousGarantie: true },
    ];
    expect(textePiecesACommander({ pieces })).toBe("A1 x 2 - Joint\nC3 x 1 - Capteur [GARANTIE - À CONSERVER]");
    expect(textePiecesACommander({ pieces: [pieces[1]!] })).toBe("");
  });
});

describe("intervention « Autre (hors robot) », quantités et champs obligatoires", async () => {
  const { AUTRE_EQUIPEMENT, champsManquants, donneesBilan, estDeLaFerme, fermeIdDe, nomEquipementDe, quantiteAjustee, situerIntervention } = await import("@/lib/traite");
  const HORS_ROBOT: Intervention = { ...DEPANNAGE, id: "h1", equipementId: null, fermeId: "f1", autreLibelle: "" };

  it("retrouve la ferme par l'intervention, sinon par l'équipement", () => {
    expect(fermeIdDe({ fermeId: "f1" }, { fermeId: "f2" })).toBe("f1");
    expect(fermeIdDe({ fermeId: null }, { fermeId: "f2" })).toBe("f2");
    expect(fermeIdDe({}, undefined)).toBeNull();
  });

  it("affiche la précision saisie, sinon « Autre (hors robot) », quand il n'y a pas d'équipement", () => {
    expect(nomEquipementDe(HORS_ROBOT)).toBe("Autre (hors robot)");
    expect(nomEquipementDe({ ...HORS_ROBOT, autreLibelle: "  Tank à lait " })).toBe("Tank à lait");
    expect(nomEquipementDe(DEPANNAGE, { nom: "Robot 1" })).toBe("Robot 1");
    expect(AUTRE_EQUIPEMENT).toBe("Autre (hors robot)");
  });

  it("fait remonter une intervention hors robot sur sa ferme, sans équipement", () => {
    const ids = new Set(["e1"]);
    expect(estDeLaFerme(HORS_ROBOT, "f1", ids)).toBe(true);
    expect(estDeLaFerme(HORS_ROBOT, "f2", ids)).toBe(false);
    expect(estDeLaFerme(DEPANNAGE, "f1", ids)).toBe(true);
    const lieu = situerIntervention(HORS_ROBOT, new Map([["e1", { id: "e1", nom: "Robot 1", fermeId: "f1" }]]), new Map([["f1", { id: "f1", nom: "GAEC des Trois Chenes" }]]));
    expect(lieu).toMatchObject({ eq: undefined, equipement: "Autre (hors robot)", fermeNom: "GAEC des Trois Chenes", fermeId: "f1" });
  });

  it("porte « Autre (hors robot) » dans le rapport et le bilan annuel", () => {
    expect(donneesRapport("Concession", { ...HORS_ROBOT, autreLibelle: "Compresseur" }, undefined, { nom: "GAEC", commune: "Vire" })).toMatchObject({ ferme: "GAEC", equipement: "Compresseur", numeroSerie: "" });
    const bilan = donneesBilan({ nom: "C", adresse: "", telephone: "" }, { id: "f1", nom: "GAEC", commune: "Vire" }, [], [HORS_ROBOT, { ...HORS_ROBOT, id: "h2", fermeId: "f2" }], 2026);
    expect(bilan.lignes.map((l) => l.equipement)).toEqual(["Autre (hors robot)"]);
  });

  it("boutons − / + : + ajoute 1, − s'arrête à 1", () => {
    expect(quantiteAjustee(1, 1)).toBe(2);
    expect(quantiteAjustee(3, -1)).toBe(2);
    expect(quantiteAjustee(1, -1)).toBe(1);
    expect(quantiteAjustee(0, -1)).toBe(1);
    expect(quantiteAjustee(Number.NaN, 1)).toBe(2);
  });

  it("n'exige que les champs obligatoires, dans l'ordre du formulaire", () => {
    const complet = { type: "depannage" as const, technicien: "Julien Morel", date: "2026-12-21", ferme: true, equipement: true, dureeMinutes: 45, heureDebut: null, heureFin: null, compteRendu: "Joint changé", clientPresent: true };
    expect(champsManquants(complet)).toEqual([]);
    // Les horaires remplacent la durée ; un seul horaire ne suffit pas.
    expect(champsManquants({ ...complet, dureeMinutes: 0, heureDebut: "08:00", heureFin: "09:30" })).toEqual([]);
    expect(champsManquants({ ...complet, dureeMinutes: 0, heureDebut: "08:00" })).toEqual(["temps"]);
    expect(champsManquants({ type: "depannage", technicien: " ", date: "", ferme: false, equipement: false, dureeMinutes: 0, heureDebut: null, heureFin: null, compteRendu: "  ", clientPresent: null })).toEqual(["ferme", "equipement", "date", "technicien", "temps", "compteRendu", "clientPresent"]);
  });

  it("ne demande jamais de temps passé pour un préventif (on y reste la journée)", () => {
    const preventif = { type: "preventif" as const, technicien: "Julien Morel", date: "2026-12-21", ferme: true, equipement: true, dureeMinutes: 0, heureDebut: null, heureFin: null, compteRendu: "Kit 3 posé", clientPresent: false };
    expect(champsManquants(preventif)).toEqual([]);
    expect(champsManquants({ ...preventif, type: "depannage" })).toEqual(["temps"]);
  });

  it("exige la réponse « Client présent » : Oui comme Non conviennent, pas l'absence de réponse", async () => {
    const { avecPresenceClient, mentionPresenceClient, separerPresenceClient } = await import("@/lib/traite");
    const base = { type: "preventif" as const, technicien: "T", date: "2026-12-21", ferme: true, equipement: true, dureeMinutes: 0, heureDebut: null, heureFin: null, compteRendu: "RAS" };
    expect(champsManquants({ ...base, clientPresent: null })).toEqual(["clientPresent"]);
    expect(champsManquants({ ...base, clientPresent: false })).toEqual([]);
    // Mention du PDF et du mail.
    expect(mentionPresenceClient(true)).toBe("Le client était présent durant l'intervention.");
    expect(mentionPresenceClient(false)).toBe("Le client n'était pas présent durant l'intervention.");
    expect(mentionPresenceClient(null)).toBe("");
    expect(donneesRapport("C", { ...DEPANNAGE, clientPresent: false }, undefined, undefined).clientPresent).toBe(false);
    expect("clientPresent" in donneesRapport("C", DEPANNAGE, undefined, undefined)).toBe(false);
    // La réponse est rangée en dernière ligne du compte-rendu enregistré, et retirée à la lecture.
    const range = avecPresenceClient("Joint changé\nTest OK", false);
    expect(range).toBe("Joint changé\nTest OK\n\nClient présent durant l'intervention : Non");
    expect(separerPresenceClient(range)).toEqual({ texte: "Joint changé\nTest OK", clientPresent: false });
    expect(separerPresenceClient("Joint changé")).toEqual({ texte: "Joint changé", clientPresent: null });
    // Changer la réponse remplace la ligne, sans la doubler ; null la retire.
    expect(avecPresenceClient(range, true)).toBe("Joint changé\nTest OK\n\nClient présent durant l'intervention : Oui");
    expect(avecPresenceClient(range, null)).toBe("Joint changé\nTest OK");
  });
});

describe("recherche de pièces et import Codial", () => {
  const piece = (reference: string, designation: string, codeBarres = reference) => ({ id: reference, codeBarres, reference, designation });
  const catalogue = [piece("927-123 45", "Joint de vanne à lait"), piece("90914402", "Gripper VMS"), piece("ABC1", "Vanne pilote"), piece("555", "Électrovanne eau")];

  it("trouve une pièce par tous les mots tapés, dans n'importe quel ordre, sans accents ni majuscules", () => {
    expect(classerPieces(catalogue, "vanne joint").map((p) => p.reference)).toEqual(["927-123 45"]);
    expect(classerPieces(catalogue, "GRIPPER").map((p) => p.reference)).toEqual(["90914402"]);
    expect(classerPieces(catalogue, "electrovanne").map((p) => p.reference)).toEqual(["555"]);
    expect(classerPieces(catalogue, "joint pilote")).toEqual([]);
  });

  it("trouve une référence par une partie de ses chiffres, en ignorant espaces et tirets", () => {
    expect(classerPieces(catalogue, "92712").map((p) => p.reference)).toEqual(["927-123 45"]);
    expect(classerPieces(catalogue, "914").map((p) => p.reference)).toEqual(["90914402"]);
  });

  it("classe d'abord les références qui commencent par le texte tapé et limite à 25 résultats", () => {
    const beaucoup = Array.from({ length: 40 }, (_, n) => piece(`X${n}`, "Vanne 927"));
    const trouvees = classerPieces([...beaucoup, ...catalogue], "927");
    expect(trouvees).toHaveLength(25);
    expect(trouvees[0]?.reference).toBe("927-123 45");
  });

  it("prépare un motif de base insensible aux accents et aux séparateurs", () => {
    expect(motsRecherche("  Joint, VANNE é ")).toEqual(["joint", "vanne", "e"]);
    expect(new RegExp(motifRecherche("ele"), "i").test("Électrovanne")).toBe(true);
    expect(new RegExp(motifRecherche("92712")).test("927-123 45")).toBe(true);
  });

  it("met en évidence les mots trouvés", () => {
    expect(surlignerRecherche("Électrovanne eau", ["elec"])).toEqual([{ texte: "Élec", trouve: true }, { texte: "trovanne eau", trouve: false }]);
  });

  it("range le texte tapé en référence s'il est surtout fait de chiffres, sinon en nom", () => {
    expect(preRemplissagePiece("927-1234")).toEqual({ reference: "927-1234", designation: "" });
    expect(preRemplissagePiece("joint torique")).toEqual({ reference: "", designation: "joint torique" });
  });

  it("devine les colonnes d'un export Codial", () => {
    expect(devinerColonnesCodial(["Famille", "Code", "Désignation", "Prix"])).toEqual({ reference: 1, designation: 2 });
    expect(devinerColonnesCodial(["Libellé", "Ref fournisseur"])).toEqual({ reference: 1, designation: 0 });
    expect(devinerColonnesCodial(["A", "B"])).toEqual({ reference: -1, designation: -1 });
  });

  it("lit un CSV séparé par des points-virgules ou des virgules", () => {
    expect(tableauCsv("Code;Désignation\n1;Joint\n\n")).toEqual([["Code", "Désignation"], ["1", "Joint"]]);
    expect(tableauCsv('Code,Désignation\n1,"Joint, gros"')).toEqual([["Code", "Désignation"], ["1", "Joint, gros"]]);
  });
});

describe("liste de dépannage « À faire »", () => {
  it("place les non cochés en haut dans l'ordre d'ajout, les cochés en dessous (dernier coché en premier)", () => {
    const l = (id: string, fait: boolean, creeLe: string, faitLe: string | null = null) => ({ id, fait, creeLe, faitLe });
    const { aFaire, faites } = partagerAFaire([l("b", false, "2026-12-21T10:00:00Z"), l("c", true, "2026-12-20T08:00:00Z", "2026-12-21T09:00:00Z"), l("a", false, "2026-12-21T08:00:00Z"), l("d", true, "2026-12-19T08:00:00Z", "2026-12-21T11:00:00Z")]);
    expect(aFaire.map((x) => x.id)).toEqual(["a", "b"]);
    expect(faites.map((x) => x.id)).toEqual(["d", "c"]);
  });
});

describe("barre de navigation basse personnalisée", () => {
  const tech = { role: "tech", superAdmin: false } as const;
  const secretaire = { role: "secretaire", superAdmin: false } as const;
  const admin = { role: "admin", superAdmin: false } as const;

  it("remet la disposition d'origine : Fermes, Préventifs, +, Chronologie, Messages", () => {
    expect(barreParDefaut(tech)).toEqual({ onglets: ["fermes", "preventifs", "chronologie", "messages"], plus: true });
    expect(reglageBarre(null, tech)).toEqual(barreParDefaut(tech));
    expect(positionPlus(4)).toBe(2);
    expect(barreParDefaut(secretaire).onglets).toEqual(["fermes", "secretariat", "chronologie", "messages"]);
  });
  it("ne propose Secrétariat et Stats qu'aux rôles qui y ont droit", () => {
    expect(ongletsAutorises(tech)).not.toContain("secretariat");
    expect(ongletsAutorises(tech)).not.toContain("stats");
    expect(ongletsAutorises(secretaire)).toContain("secretariat");
    expect(ongletsAutorises(secretaire)).not.toContain("stats");
    expect(ongletsAutorises(admin)).toEqual(expect.arrayContaining(["secretariat", "stats", "a-faire", "pieces"]));
    expect(ongletsAutorises({ role: "tech", superAdmin: true })).toContain("stats");
  });
  it("filtre toujours le réglage gardé sur l'appareil selon les droits réels", () => {
    const garde = { onglets: ["stats", "a-faire", "secretariat", "fermes", "inconnu", "fermes", "messages"], plus: false };
    expect(reglageBarre(garde, tech)).toEqual({ onglets: ["a-faire", "fermes", "messages"], plus: false });
    expect(reglageBarre(garde, admin).onglets).toEqual(["stats", "a-faire", "secretariat", "fermes", "messages"]);
  });
  it("garde entre 3 et 6 onglets", () => {
    expect(reglageBarre({ onglets: ["stats"] }, tech).onglets).toEqual(["fermes", "preventifs", "chronologie"]);
    expect(reglageBarre({ onglets: ["a-faire"] }, tech).onglets).toEqual(["a-faire", "fermes", "preventifs"]);
    const sept = ["fermes", "preventifs", "a-faire", "chronologie", "messages", "astreinte", "optitraite"];
    expect(reglageBarre({ onglets: sept }, tech).onglets).toHaveLength(6);
    const trois = ["fermes", "a-faire", "messages"] as const;
    expect(basculerOngletBarre([...trois], "fermes")).toEqual(trois);
    expect(basculerOngletBarre([...trois], "pieces")).toEqual(["fermes", "a-faire", "messages", "pieces"]);
    const six = reglageBarre({ onglets: sept }, tech).onglets;
    expect(basculerOngletBarre(six, "pieces")).toEqual(six);
    expect(basculerOngletBarre(six, "fermes")).toHaveLength(5);
  });
  it("déplace un onglet d'un cran, sans sortir de la barre", () => {
    expect(deplacerOngletBarre(["fermes", "a-faire", "messages"], "a-faire", -1)).toEqual(["a-faire", "fermes", "messages"]);
    expect(deplacerOngletBarre(["fermes", "a-faire", "messages"], "a-faire", 1)).toEqual(["fermes", "messages", "a-faire"]);
    expect(deplacerOngletBarre(["fermes", "a-faire", "messages"], "fermes", -1)).toEqual(["fermes", "a-faire", "messages"]);
  });
});

describe("Liste dépannage : reconnaissance des fermes et tournée GPS", () => {
  const fermes = [
    { id: "breton", nom: "GAEC LE BRETON", commune: "Vire", adresse: "1 rue du Lait, 14500 Vire" },
    { id: "vesquerie", nom: "DE LA VESQUERIE", commune: "Sartilly", adresse: "La Vesquerie, 50530 Sartilly" },
    { id: "haut", nom: "LE HAUT MANOIR", commune: "Montaigu", adresse: "7 route du Chêne, 50450 Montaigu" },
    { id: "bas", nom: "DU BAS MANOIR", commune: "Le Mesnil", adresse: "" },
    { id: "morel", nom: "MOREL SIMON", commune: "St Nicolas", adresse: "3 la Basse Cour, 50370 St Nicolas" },
    { id: "morelp", nom: "EARL MOREL PIERRE", commune: "Percy", adresse: "8 la Roche, 50410 Percy" },
    { id: "etranger", nom: "DE L'ETRANGER", commune: "St Quentin", adresse: "19 route de la Sélune" },
  ];
  const cles = clesFermes(fermes);
  const ids = (texte: string) => detecterFermes(texte, cles).map((d) => d.id);

  it("reconnaît une ferme sans majuscules, accents ni mots génériques", () => {
    expect(ids("Le Breton bras bloqué")).toEqual(["breton"]);
    expect(ids("Lebreton vapeur")).toEqual(["breton"]);
    expect(ids("Robot 1 pb camera vesquerie")).toEqual(["vesquerie"]);
    expect(ids("vanne lait chez l'étranger")).toEqual(["etranger"]);
    expect(fermeReconnue(detecterFermes("GAEC de la Vesquerie fuite", cles))?.id).toBe("vesquerie");
  });
  it("le nom entier l'emporte sur un mot partagé, et un mot courant ne désigne aucune ferme", () => {
    expect(ids("Haut manoir pas d'alarmes")).toEqual(["haut"]);
    expect(ids("porte du manoir bloquée")).toEqual([]);
    expect(ids("bras bloqué robot 2")).toEqual([]);
    expect(ids("")).toEqual([]);
  });
  it("plusieurs fermes possibles : proposées, mais aucune liée d'office", () => {
    const d = detecterFermes("Vanne lait chez Morel", cles);
    expect(d.map((x) => x.id).sort()).toEqual(["morel", "morelp"]);
    expect(fermeReconnue(d)).toBeNull();
    expect(fermeReconnue(detecterFermes("Morel Simon vanne lait", cles))?.id).toBe("morel");
  });

  const ligne = (fermeId: string | null, extra: Partial<{ fait: boolean; prisParId: string | null; creeLe: string }> = {}) => ({ fait: false, prisParId: "moi", creeLe: "2026-12-22T08:00", fermeId, ...extra });
  it("tournée : mes dépannages en cours, une étape par ferme, les autres signalés", () => {
    const t = tourneeDe(
      [ligne("vesquerie", { creeLe: "2026-12-22T09:00" }), ligne("breton"), ligne("breton", { creeLe: "2026-12-22T10:00" }), ligne(null), ligne("bas"), ligne("inconnue"), ligne("haut", { fait: true }), ligne("morel", { prisParId: "collegue" })],
      "moi",
      fermes,
    );
    expect(t.etapes.map((e) => [e.ferme.id, e.depannages])).toEqual([["breton", 2], ["vesquerie", 1]]);
    expect(t.sansFerme).toBe(2);
    expect(t.sansAdresse.map((f) => f.id)).toEqual(["bas"]);
    expect(ordonnerTournee(t.etapes, ["vesquerie"]).map((e) => e.ferme.id)).toEqual(["vesquerie", "breton"]);
  });
  it("lien Google Maps : dernière ferme en destination, les autres en étapes, 10 arrêts au plus", () => {
    expect(lienTournee([])).toBeNull();
    expect(lienTournee(["A"])).toBe("https://www.google.com/maps/dir/?api=1&destination=A&travelmode=driving");
    expect(lienTournee(["1 rue A", "B", "C d"])).toBe("https://www.google.com/maps/dir/?api=1&destination=C%20d&waypoints=1%20rue%20A%7CB&travelmode=driving");
    const long = new URL(lienTournee(Array.from({ length: 14 }, (_, n) => `F${n}`)) ?? "");
    expect(long.searchParams.get("destination")).toBe("F9");
    expect(long.searchParams.get("waypoints")?.split("|")).toHaveLength(ARRETS_MAX_TOURNEE - 1);
  });
});

describe("plusieurs robots par intervention, robot par pièce, pièce de moins d'un an", () => {
  const piece = (reference: string, plus: Partial<Piece> = {}): Piece => ({ reference, designation: "", quantite: 1, aRecommander: false, ...plus });
  const pose = (id: string, date: string, equipementId: string | null, pieces: Piece[], plus: { equipementIds?: string[]; autreLibelle?: string } = {}) => ({ id, date, equipementId, pieces, ...plus });
  const vms = [
    { id: "vms1", nom: "VMS 1", miseEnRoute: null },
    { id: "vms2", nom: "VMS 2", miseEnRoute: null },
  ];

  it("nomme tous les robots cochés, puis « Autre » s'il est coché en plus", () => {
    const nomDe = (id: string) => vms.find((r) => r.id === id)?.nom;
    expect(nomEquipementDe({ equipementId: "vms1", equipementIds: ["vms1", "vms2"] }, null, nomDe)).toBe("VMS 1, VMS 2");
    expect(nomEquipementDe({ equipementId: "vms1", equipementIds: ["vms1"], autreLibelle: "compresseur" }, null, nomDe)).toBe("VMS 1, compresseur");
    expect(nomEquipementDe({ equipementId: null, equipementIds: [] })).toBe("Autre (hors robot)");
    // Anciennes fiches : seul `equipementId` est connu.
    expect(robotsDe({ equipementId: "vms1" })).toEqual(["vms1"]);
    expect(concerneRobot({ equipementId: "vms1", equipementIds: ["vms1", "vms2"] }, "vms2")).toBe(true);
    expect(concerneRobot({ equipementId: "vms1", equipementIds: ["vms1"] }, "vms2")).toBe(false);
  });

  it("détecte la même pièce posée sur le même robot strictement moins de 365 jours avant", () => {
    const historique = [pose("a", "2026-04-12", "vms1", [piece("AB 12")])];
    expect(posePrecedente(historique, "ab12", "vms1", "2026-12-22")).toBe("2026-04-12");
    // 364 jours : sous garantie ; 365 jours : plus de garantie.
    expect(posePrecedente(historique, "AB12", "vms1", "2027-04-11")).toBe("2026-04-12");
    expect(posePrecedente(historique, "AB12", "vms1", "2027-04-12")).toBeNull();
    // Autre robot, autre référence, pose postérieure, intervention en cours de modification : rien.
    expect(posePrecedente(historique, "AB12", "vms2", "2026-12-22")).toBeNull();
    expect(posePrecedente(historique, "ZZ99", "vms1", "2026-12-22")).toBeNull();
    expect(posePrecedente(historique, "AB12", "vms1", "2026-01-01")).toBeNull();
    expect(posePrecedente(historique, "AB12", "vms1", "2026-12-22", "a")).toBeNull();
  });

  it("suit le robot de la pièce, et en secours le robot unique des anciennes fiches", () => {
    const historique = [
      pose("multi", "2026-06-01", "vms1", [piece("P1", { equipementId: "vms2" }), piece("P2")], { equipementIds: ["vms1", "vms2"] }),
      pose("ancienne", "2026-05-01", "vms1", [piece("P3")]),
    ];
    expect(posePrecedente(historique, "P1", "vms2", "2026-12-01")).toBe("2026-06-01");
    expect(posePrecedente(historique, "P1", "vms1", "2026-12-01")).toBeNull();
    // Robot non précisé sur une fiche à plusieurs robots : aucune garantie automatique.
    expect(posePrecedente(historique, "P2", "vms1", "2026-12-01")).toBeNull();
    expect(posePrecedente(historique, "P3", "vms1", "2026-12-01")).toBe("2026-05-01");
  });

  it("passe la pièce en garantie automatique, recalculée quand son robot change, et laisse la main au technicien", () => {
    const c = { robots: vms, autre: false, date: "2026-12-22", historique: [pose("a", "2026-04-12", "vms1", [piece("AB12")])] };
    expect(etatPiece(piece("AB12"), c)).toMatchObject({ equipementId: "vms1", robot: "VMS 1", posePrecedente: "2026-04-12", sousGarantie: true });
    expect(etatPiece(piece("AB12", { equipementId: "vms2" }), c)).toMatchObject({ equipementId: "vms2", posePrecedente: null, sousGarantie: false });
    expect(piecesAEnregistrer([piece(" AB12 "), piece("AB12", { equipementId: "vms2" }), piece("AB12", { sousGarantie: false })], c)).toEqual([
      { reference: "AB12", designation: "", quantite: 1, aRecommander: false, equipementId: "vms1", sousGarantie: true, garantieAuto: true, posePrecedente: "2026-04-12" },
      { reference: "AB12", designation: "", quantite: 1, aRecommander: false, equipementId: "vms2", sousGarantie: false, garantieAuto: false, posePrecedente: null },
      // Garantie décochée à la main : ni garantie, ni mention automatique.
      { reference: "AB12", designation: "", quantite: 1, aRecommander: false, equipementId: "vms1", sousGarantie: false, garantieAuto: false, posePrecedente: null },
    ]);
  });

  it("rattache la pièce au robot coché : un robot décoché cède sa pièce au premier, « Autre » reste possible", () => {
    expect(ciblePiece({ equipementId: "vms2" }, { robots: vms, autre: false })).toBe("vms2");
    expect(ciblePiece({ equipementId: "vms2" }, { robots: [vms[0]!], autre: false })).toBe("vms1");
    expect(ciblePiece({ equipementId: null }, { robots: vms, autre: true })).toBeNull();
    expect(ciblePiece({ equipementId: null }, { robots: vms, autre: false })).toBe("vms1");
    expect(ciblePiece({}, { robots: [], autre: true })).toBeNull();
  });

  it("avec plusieurs robots cochés, une référence déjà présente va sur le robot qui ne l'a pas encore, puis +1", () => {
    const cibles = { robots: vms, autre: false };
    const un = ajouterPieceScannee([], { reference: "AB12", designation: "Joint" }, false, undefined, cibles);
    expect(un.pieces).toEqual([{ reference: "AB12", designation: "Joint", quantite: 1, aRecommander: false, equipementId: "vms1" }]);
    const deux = ajouterPieceScannee(un.pieces, { reference: "ab 12", designation: "Joint" }, false, undefined, cibles);
    expect(deux.pieces.map((p) => p.equipementId)).toEqual(["vms1", "vms2"]);
    expect(deux.cible).toBe("vms2");
    const trois = ajouterPieceScannee(deux.pieces, { reference: "AB12", designation: "Joint" }, false, undefined, cibles);
    expect(trois.pieces.map((p) => p.quantite)).toEqual([2, 1]);
    // Un seul robot : comportement inchangé (+1 sur la ligne existante).
    expect(ajouterPieceScannee(un.pieces, { reference: "AB12", designation: "" }, false, undefined, { robots: [vms[0]!], autre: false }).quantite).toBe(2);
  });

  it("ne compte dans les pannes d'un robot que les pièces posées sur lui", () => {
    const liste = [pose("m", "2026-06-01", "vms1", [piece("P1", { equipementId: "vms2" }), piece("P2", { equipementId: "vms1" })], { equipementIds: ["vms1", "vms2"] }), pose("s", "2026-06-02", "vms2", [piece("P9")])];
    expect(interventionsDuRobot(liste, "vms1").map((i) => i.pieces.map((p) => p.reference))).toEqual([["P2"]]);
    expect(interventionsDuRobot(liste, "vms2").map((i) => i.pieces.map((p) => p.reference))).toEqual([["P1"], ["P9"]]);
  });

  it("porte sur le rapport tous les robots, le robot de chaque pièce et la pose précédente", () => {
    const i = { ...pose("id", "2026-12-22", "vms1", [piece("AB12", { equipementId: "vms2", sousGarantie: true, garantieAuto: true, posePrecedente: "2026-04-12" })], { equipementIds: ["vms1", "vms2"] }), type: "depannage", technicien: "Victor", dureeMinutes: 60, probleme: "x", travaux: "", remarques: "", saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null } as Intervention;
    const tous = [
      { id: "vms1", nom: "VMS 1", numeroSerie: "111" },
      { id: "vms2", nom: "VMS 2", numeroSerie: "222" },
    ];
    const d = donneesRapport("Concession", i, tous[0], { nom: "Ferme", commune: "Vire" }, tous);
    expect(d.equipement).toBe("VMS 1, VMS 2");
    expect(d.numeroSerie).toBe("VMS 1 : 111 · VMS 2 : 222");
    expect(d.pieces[0]).toMatchObject({ robot: "VMS 2", garantieAuto: true, posePrecedente: "2026-04-12" });
    expect(textePieces(i)).toContain("[PIÈCE < 1 AN - GARANTIE - déjà posée le 12/04/2026]");
  });
});

describe("Pièces regroupées par référence", () => {
  it("réunit les lignes d'une même référence, et garde à part la pièce dont la référence est en cours de saisie", () => {
    const pieces = [{ reference: "AB12" }, { reference: "" }, { reference: "ab 12" }, { reference: "" }, { reference: "CD3" }];
    expect(grouperPieces(pieces)).toEqual([[0, 2], [1], [3], [4]]);
    expect(grouperPieces(pieces, [2])).toEqual([[0], [1], [2], [3], [4]]);
  });
});

describe("Fenêtre « Dernière mise à jour »", () => {
  it("s'affiche une fois par version, et ne montre que la dernière même si plusieurs ont été manquées", async () => {
    const { MISE_A_JOUR, nouveautesAVoir } = await import("@/lib/nouveautes");
    expect(nouveautesAVoir(null)).toBe(true);
    expect(nouveautesAVoir("2.8.1")).toBe(true);
    expect(nouveautesAVoir(MISE_A_JOUR.version)).toBe(false);
    expect(MISE_A_JOUR.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(MISE_A_JOUR.points.length).toBeGreaterThan(0);
  });
});

describe("enregistrement en un envoi, recherche fusionnée et application GPS", async () => {
  const { appliGps, argumentsCreation, classerPieces, fusionnerRecherche, lienGps } = await import("@/lib/traite");
  const saisie = {
    equipementId: null,
    fermeId: "f1",
    date: "2026-12-22",
    type: "depannage" as const,
    technicien: "Victor",
    dureeMinutes: 45,
    probleme: "Pompe à vide bruyante",
    travaux: "",
    remarques: "",
    pieces: [{ reference: "AB12", designation: "Joint", quantite: 2, aRecommander: true }],
    numeroVisite: null,
    photos: [],
    aPrevoir: "À revoir",
    astreinte: false,
    heureDebut: null,
    heureFin: null,
    motifAstreinte: "",
    demande: "d1",
    clientPresent: true,
  };

  it("prépare la création d'une intervention hors robot : ni équipement, ni rappel, ni cycle de visites", () => {
    const a = argumentsCreation(saisie);
    expect(a.p_equipement_id).toBeNull();
    expect(a.p_visit_number).toBeNull();
    expect(a.p_followup).toBe("");
    expect(a.p_request_id).toBe("d1");
    expect(a.p_parts).toEqual([{ part_ref: "AB12", part_name: "Joint", quantity: 2, to_reorder: true }]);
    expect(a.p_problem_description.startsWith("Pompe à vide bruyante")).toBe(true);
    expect(a.p_problem_description).not.toBe("Pompe à vide bruyante");
  });

  it("fait voyager le compte-rendu d'un préventif dans les travaux, et garde le rappel sur un robot", () => {
    const a = argumentsCreation({ ...saisie, equipementId: "e1", type: "preventif", numeroVisite: 4 });
    expect(a.p_work_done).toBe(a.p_problem_description);
    expect(a.p_visit_number).toBe(4);
    expect(a.p_followup).toBe("À revoir");
  });

  it("ne fait jamais disparaître une pièce trouvée sur l'appareil quand la base répond", () => {
    const piece = (reference: string, designation: string) => ({ codeBarres: "", reference, designation, anciennesRefs: "" });
    const catalogue = [piece("927-123/45", "Joint de vanne"), piece("555", "Vanne pilote")];
    const local = classerPieces(catalogue, "vanne");
    // La base n'a renvoyé qu'une des deux, plus une pièce que l'appareil ne connaissait pas encore.
    const serveur = [piece("555", "Vanne pilote"), piece("777", "Vanne trois voies")];
    expect(fusionnerRecherche(local, serveur, "vanne").map((p) => p.reference)).toEqual(["555", "777", "927-123/45"]);
    expect(fusionnerRecherche(local, [], "vanne")).toEqual(local);
  });

  it("ouvre l'itinéraire dans l'application choisie, et ignore un choix illisible", () => {
    const ferme = { nom: "GAEC du Pré", commune: "Vitré", adresse: "" };
    expect(lienGps("waze", ferme)).toBe("https://waze.com/ul?q=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9&navigate=yes");
    expect(lienGps("plans", ferme)).toBe("https://maps.apple.com/?daddr=GAEC%20du%20Pr%C3%A9%20Vitr%C3%A9");
    expect(lienGps("google", ferme)).toContain("https://www.google.com/maps/dir/");
    expect(appliGps("waze")).toBe("waze");
    expect(appliGps("tomtom")).toBeNull();
    expect(appliGps(undefined)).toBeNull();
  });
});

describe("corrections de l'audit", () => {
  it("convertit les horaires d'astreinte en lignes de feuille, une par portion", async () => {
    const { lignesFeuilleAstreinte: lignesAstreinte } = await import("@/lib/traite");
    // Mardi 06:00 -> 18:30 : seules les portions hors 08:00–17:00 comptent, matin et soir.
    expect(lignesAstreinte("2026-12-22", "06:00", "18:30", 750).map((l) => [l.entry_date, l.start_time, l.end_time, l.duration_minutes])).toEqual([
      ["2026-12-22", "06:00", "08:00", 120],
      ["2026-12-22", "17:00", "18:30", 90],
    ]);
  });

  it("reprend la note du dernier contrôle saisi quand deux Optitraite ont la même date", async () => {
    const { noteDuControle } = await import("@/lib/traite");
    const controles = [
      { check_date: "2026-05-01", created_at: "2026-05-01T08:00:00Z", notes: "premier" },
      { check_date: "2026-05-01", created_at: "2026-05-01T15:00:00Z", notes: "second" },
      { check_date: "2025-05-01", created_at: "2025-05-01T08:00:00Z", notes: "ancien" },
    ];
    expect(noteDuControle(controles, "2026-05-01")).toBe("second");
    expect(noteDuControle([...controles].reverse(), "2026-05-01")).toBe("second");
    expect(noteDuControle(controles, null)).toBeNull();
  });
});


it("création avec trajet : garde le temps sur place et enregistre le trajet une fois avec la présence client", async () => {
  const { argumentsCreation, separerPresenceClient, separerTrajet } = await import("@/lib/traite");
  const creation = argumentsCreation({ ...DEPANNAGE, astreinte: true, heureDebut: "19:00", heureFin: "20:00", dureeMinutes: 60, trajetMinutes: 30, clientPresent: true, demande: "test", aPrevoir: "", motifAstreinte: "Réparation" });
  expect(creation.p_duration_minutes).toBe(60);
  expect(creation.p_on_call_entries.reduce((n, l) => n + l.duration_minutes, 0)).toBe(90);
  const presence = separerPresenceClient(creation.p_problem_description);
  expect(presence.clientPresent).toBe(true);
  expect(separerTrajet(presence.texte)).toEqual({ texte: DEPANNAGE.probleme, trajetMinutes: 30 });
  expect(creation.p_on_call_reason).toContain("Trajet : 30 min");
});

describe("génération du robot d'après la mise en route", () => {
  const de = async () => (await import("@/lib/traite")).generationDepuisDate;

  it("chaque tranche et ses bornes exactes", async () => {
    const generationDepuisDate = await de();
    const lire = (date: string) => generationDepuisDate(null, date)?.libelle;
    expect(lire("2016-05-10")).toBe("Classic · 2016");
    expect(lire("2017-12-31")).toBe("Classic · 2017");
    expect(lire("2018-01-01")).toBe("V300 · avant 2021");
    expect(lire("2020-12-31")).toBe("V300 · avant 2021");
    expect(lire("2021-01-01")).toBe("V300 · 2021–2022");
    expect(lire("2022-12-31")).toBe("V300 · 2021–2022");
    expect(lire("2023-01-01")).toBe("V300 · 2023–juin 2025");
    expect(lire("2025-06-30")).toBe("V300 · 2023–juin 2025");
    expect(lire("2025-07-01")).toBe("V300 · après juin 2025");
  });

  it("date absente ou illisible : rien n'est inventé", async () => {
    const generationDepuisDate = await de();
    for (const date of ["", null, undefined, "pas une date", "2021-02-30", "0002-01-01"]) expect(generationDepuisDate("VMS V300", date)).toBeNull();
  });

  it("2018 : un Classic reste Classic, sinon V300 à confirmer", async () => {
    const generationDepuisDate = await de();
    expect(generationDepuisDate("VMS Classic", "2018-06-01")).toMatchObject({ libelle: "Classic · 2018", aConfirmer: null });
    expect(generationDepuisDate(null, "2018-06-01")).toMatchObject({ libelle: "V300 · avant 2021", aConfirmer: "À confirmer (transition 2018)" });
  });

  it("le modèle renseigné l'emporte sur la date, sans année inventée", async () => {
    const generationDepuisDate = await de();
    expect(generationDepuisDate("VMS Classic", "2026-01-20")).toMatchObject({ libelle: "Classic", generation: null, aConfirmer: "À vérifier (mise en route en 2026)" });
    expect(generationDepuisDate("VMS V300", "2016-01-01")).toMatchObject({ libelle: "V300", generation: null, aConfirmer: "À vérifier (mise en route en 2016)" });
  });

  it("la valeur choisie à la main l'emporte ; une ancienne valeur incompatible reste visible", async () => {
    const { generationDuRobot } = await import("@/lib/traite");
    expect(generationDuRobot({ modele: "VMS V300", generation: "2018-2020 (Avant 2021)", miseEnRoute: "2024-12-11" })).toMatchObject({ libelle: "V300 · avant 2021", origine: "manuelle" });
    expect(generationDuRobot({ modele: "VMS V300", generation: "2014-2015", miseEnRoute: "2026-07-08" })).toMatchObject({ libelle: "V300 · après juin 2025", autreValeurFiche: "2014-2015" });
    expect(generationDuRobot({ modele: "VMS V300", generation: null, miseEnRoute: null })).toBeNull();
  });
});

describe("options de l'exploitation d'après les robots", () => {
  const robot = (nom: string, options: ("HN" | "OCC" | "MCA" | "FRM")[]) => ({ nom, categorie: "Station de traite" as const, options });
  const calculer = async (ferme: ("HN" | "OCC" | "MCA" | "FRM")[], robots: ReturnType<typeof robot>[]) => (await import("@/lib/traite")).optionsExploitation({ options: ferme }, robots);

  it("sans robot ni ancienne option : liste vide", async () => {
    expect(await calculer([], [])).toEqual([]);
  });

  it("un robot : ses options, dans l'ordre habituel", async () => {
    expect((await calculer([], [robot("Robot 1", ["MCA", "HN"])])).map((o) => [o.option, o.partielle])).toEqual([["HN", false], ["MCA", false]]);
  });

  it("plusieurs robots : options communes, spécifiques, sans doublon ; robot supprimé et « Autre » ignorés", async () => {
    const options = await calculer(["OCC"], [
      robot("Robot 2", ["OCC", "HN"]),
      robot("Robot 1", ["OCC"]),
      robot("Robot 3 (supprimé)", ["FRM"]),
      { nom: "Tank", categorie: "Autre" as never, options: ["MCA"] },
    ]);
    expect(options).toEqual([
      { option: "HN", robots: ["Robot 2"], total: 2, partielle: true },
      { option: "OCC", robots: ["Robot 1", "Robot 2"], total: 2, partielle: false },
    ]);
  });

  it("garde les anciennes options de la ferme qu'aucun robot ne porte", async () => {
    expect(await calculer(["FRM"], [robot("Robot 1", ["HN"])])).toContainEqual({ option: "FRM", robots: [], total: 1, partielle: false });
  });
});
