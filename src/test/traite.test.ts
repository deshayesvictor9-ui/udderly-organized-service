import { describe, expect, it } from "vitest";
import { octetsRapportPdf } from "@/lib/rapport-pdf";
import { ajouterPieceScannee, analyserCsvCatalogue, completerDesignations, decoderCsv, exporterCsvCatalogue, filtrerCatalogue, lienMailSecretariat, suggererPieces, trouverParCodeBarres, aRecommander, champsDepuisDictee, donneesRapport, filtrerLignes, textePieces, type Intervention, type LigneSecretariat, formatDate, formatTemps, idEquipementDepuisScan, pannesRecurrentes, urlEquipement } from "@/lib/traite";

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

describe("QR code d'équipement", () => {
  const id = "3f2b8c1e-9a4d-4e7b-8c2f-1a2b3c4d5e6f";

  it("le scan retrouve l'équipement encodé dans l'étiquette", () => {
    expect(idEquipementDepuisScan(urlEquipement("https://exemple.app", id))).toBe(id);
  });

  it("refuse un code qui n'est pas une étiquette d'équipement", () => {
    expect(idEquipementDepuisScan("https://exemple.app/fermes/" + id)).toBeNull();
    expect(idEquipementDepuisScan("3017620422003")).toBeNull();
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

  it("tient sur une seule page A4 même avec beaucoup de texte et de pièces", () => {
    const long = { ...DEPANNAGE, probleme: "Alarme bras de traite. ".repeat(40), travaux: "Remplacement et essai. ".repeat(60),
      pieces: Array.from({ length: 14 }, (_, n) => ({ reference: `REF${n}`, designation: "Piece", quantite: 1, aRecommander: n % 2 === 0 })) };
    const pdf = textePdf(octetsRapportPdf(donneesRapport("Concession Ouest", long, equipement, ferme)));
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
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
      probleme: "Fuite sur le bras.",
      travaux: "Remplacement du flexible.",
      remarques: "",
      pieces: [
        { reference: "98765432", designation: "Flexible", quantite: 2, aRecommander: true },
        { reference: "A1", designation: "", quantite: 1, aRecommander: false },
      ],
    });
  });

  it("ne garde jamais de temps passé pour une maintenance préventive", () => {
    const c = champsDepuisDictee({
      type: "preventif",
      duration_minutes: 60,
      problem_description: "x",
      work_done: "Entretien annuel.",
      maintenance_remarks: "Manchons à prévoir.",
      parts: [],
    });
    expect(c).toMatchObject({ type: "preventif", heures: "", minutes: "", probleme: "", remarques: "Manchons à prévoir.", pieces: [] });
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
      { codeBarres: "123", reference: "AB-1", designation: 'Joint ; "bleu"' },
      { codeBarres: "456", reference: "CD-2", designation: "" },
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
    expect(parametres.get("subject")).toBe(`Rapport Lait's Fix - GAEC des Trois Chenes - Robot 1 - ${formatDate(DEPANNAGE.date)}`);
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
    expect([...OPTIONS_EQUIPEMENT]).toEqual(["HN", "RePro", "OCC", "MCA", "SBF Vapeur", "FRM", "Antenne ID Multi"]);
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
  it("réduit à 1200 px de large au plus, sans déformer ni agrandir", async () => {
    const { dimensionsPhoto, PHOTOS_MAX, PHOTO_QUALITE } = await import("@/lib/traite");
    expect(dimensionsPhoto(4000, 3000)).toEqual({ largeur: 1200, hauteur: 900 });
    expect(dimensionsPhoto(3000, 4000)).toEqual({ largeur: 1200, hauteur: 1600 });
    expect(dimensionsPhoto(800, 600)).toEqual({ largeur: 800, hauteur: 600 });
    expect(PHOTOS_MAX).toBe(3);
    expect(PHOTO_QUALITE).toBe(0.75);
  });
});
