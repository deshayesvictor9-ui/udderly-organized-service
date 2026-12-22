import { describe, expect, it } from "vitest";
import { bornesPeriode, categorieDe, classementFermes, comparaisonParc, csvPieces, estArchiveExcel, evolution, indicateurs, moyennesParc, periodePrecedente, piecesPosees, poseRecurrente, presenceClient, selectionner, serieMensuelle, suiviPreventifs, versCsv } from "@/lib/stats";
import { actionPrise, couleurListeValide, couleursEquipe, MENTION_ARCHIVE_EXCEL, ONGLETS_BARRE, preneursListe, vueListe, type Intervention } from "@/lib/traite";

const inter = (p: Partial<Intervention> & { id: string; date: string }): Intervention => ({
  techId: "t1", equipementId: "e1", type: "depannage", technicien: "Victor", dureeMinutes: 60, probleme: "", travaux: "", remarques: "", pieces: [], saisiCodial: false, numeroVisite: null, photos: [], astreinte: false, heureDebut: null, heureFin: null, ...p,
});
const piece = (reference: string, quantite = 1, sousGarantie = false) => ({ reference, designation: "Joint", quantite, aRecommander: false, sousGarantie });
const jour = "2026-12-21";

describe("statistiques : périodes", () => {
  it("calcule les bornes de chaque période", () => {
    expect(bornesPeriode("12m", jour)).toEqual({ debut: "2025-12-22", fin: jour });
    expect(bornesPeriode("annee", jour)).toEqual({ debut: "2026-01-01", fin: jour });
    expect(bornesPeriode("n-1", jour)).toEqual({ debut: "2025-01-01", fin: "2025-12-31" });
    expect(bornesPeriode("36m", jour).debut).toBe("2023-12-22");
    expect(bornesPeriode("tout", jour, {}, "2020-12-19").debut).toBe("2020-12-19");
    expect(bornesPeriode("perso", jour, { du: "2026-03-01", au: "2026-05-31" })).toEqual({ debut: "2026-03-01", fin: "2026-05-31" });
    expect(bornesPeriode("perso", jour, { du: "2026-06-01", au: "2026-05-31" })).toEqual(bornesPeriode("12m", jour));
  });
  it("compare à N-1 ou à la même durée juste avant, jamais sur tout l'historique", () => {
    expect(periodePrecedente("annee", { debut: "2026-01-01", fin: jour })).toEqual({ debut: "2025-01-01", fin: "2025-12-21" });
    expect(periodePrecedente("24m", bornesPeriode("24m", jour))).toEqual({ debut: "2022-12-22", fin: "2024-12-21" });
    expect(periodePrecedente("perso", { debut: "2026-03-01", fin: "2026-03-31" })).toEqual({ debut: "2026-01-29", fin: "2026-02-28" });
    expect(periodePrecedente("tout", { debut: "2020-01-01", fin: jour })).toBeNull();
  });
});

describe("statistiques : sélection et indicateurs", () => {
  const equipements = [{ id: "e1", fermeId: "f1", categorie: "Station de traite" as const }, { id: "e2", fermeId: "f1", categorie: "Station de traite" as const }, { id: "e3", fermeId: "f2", categorie: "Station de traite" as const }];
  const b = { debut: "2026-01-01", fin: "2026-12-31" };
  const liste = [
    inter({ id: "a", date: "2026-02-10", pieces: [piece("AB 1", 2, true)] }),
    inter({ id: "b", date: "2026-03-10", type: "preventif", dureeMinutes: null, numeroVisite: 3 }),
    inter({ id: "c", date: "2026-03-14", equipementId: null, fermeId: "f1", astreinte: true, dureeMinutes: 120 }),
    inter({ id: "d", date: "2026-04-01", techId: null, travaux: MENTION_ARCHIVE_EXCEL, equipementId: "e3" }),
    inter({ id: "e", date: "2025-04-01" }),
  ];
  it("retrouve la ferme par ferme_id sinon par l'équipement, hors robot compris", () => {
    const s = selectionner(liste, equipements, b, true);
    expect(s.map((x) => [x.i.id, x.fermeId])).toEqual([["a", "f1"], ["b", "f1"], ["c", "f1"], ["d", "f2"]]);
  });
  it("écarte les archives Excel sur demande", () => {
    expect(estArchiveExcel(liste[3] as Intervention)).toBe(true);
    expect(selectionner(liste, equipements, b, false).map((x) => x.i.id)).toEqual(["a", "b", "c"]);
  });
  it("compte types, astreinte, temps, pièces, garantie et ratios par robot et par an", () => {
    const k = indicateurs(liste.slice(0, 3), b, 2);
    expect([k.total, k.depannages, k.preventifs, k.autres, k.astreintes, k.partAstreinte]).toEqual([3, 1, 1, 1, 1, 33]);
    expect([k.minutes, k.dureeMoyenne, k.pieces, k.references, k.piecesGarantie, k.interventionsGarantie]).toEqual([180, 90, 2, 1, 2, 1]);
    expect(k.heuresRobotAn).toBeCloseTo(1.5, 1);
    expect(k.depannagesRobotAn).toBeCloseTo(1, 1);
    expect(indicateurs(liste.slice(0, 3), b, 0).heuresRobotAn).toBeNull();
    expect(categorieDe(liste[2] as Intervention)).toBe("astreinte");
  });
  it("donne l'évolution et la comparaison au parc", () => {
    expect(evolution(12, 10)).toBe(20);
    expect(evolution(5, 0)).toBeNull();
    expect(comparaisonParc(10.5, 10)?.libelle).toBe("Dans la moyenne");
    expect(comparaisonParc(15, 10)?.libelle).toBe("+50 % vs moyenne parc");
    expect(comparaisonParc(null, 10)).toBeNull();
  });
  it("classe toutes les fermes et calcule la moyenne du parc", () => {
    const s = selectionner(liste, equipements, b, true);
    const c = classementFermes(s, [{ id: "f1", nom: "A" }, { id: "f2", nom: "B" }, { id: "f3", nom: "C" }], equipements, b);
    expect(c.map((l) => [l.nom, l.robots, l.interventions, l.minutes])).toEqual([["A", 2, 3, 180], ["B", 1, 1, 60], ["C", 0, 0, 0]]);
    expect(c[2]?.heuresRobotAn).toBeNull();
    expect(moyennesParc(c, b).heuresRobotAn).toBeCloseTo(4 / 3, 1);
  });
  it("répartit par mois sur toute la période", () => {
    const m = serieMensuelle(liste.slice(0, 3), { debut: "2026-02-01", fin: "2026-04-30" });
    expect(m.map((p) => [p.mois, p.total, p.astreinte, p.minutes])).toEqual([["2026-02", 1, 0, 60], ["2026-03", 2, 1, 120], ["2026-04", 0, 0, 0]]);
  });
});

describe("statistiques : pièces, suivi, exports", () => {
  it("signale une pièce posée 3 fois sur 12 mois glissants chez un même client", () => {
    expect(poseRecurrente(["2025-01-10", "2025-06-10", "2026-01-10"])).toBe(true);
    expect(poseRecurrente(["2025-01-10", "2025-06-10", "2026-01-11"])).toBe(false);
    const poses = (fermes: string[]) => piecesPosees(fermes.map((fermeId, n) => ({ fermeId, i: inter({ id: String(n), date: `2026-0${n + 1}-01`, pieces: [piece("x1", 2, n === 0), piece("X 1")] }) })));
    const [p] = poses(["f1", "f1", "f1"]);
    expect([p?.reference, p?.quantite, p?.interventions, p?.dernierePose, p?.garanties, p?.fermes, p?.recurrente]).toEqual(["X1", 9, 3, "2026-03-01", 1, 1, true]);
    expect(poses(["f1", "f2", "f3"])[0]?.recurrente).toBe(false);
  });
  it("compte les journées de préventif et l'écart moyen face à la cible de 4 mois", () => {
    const s = suiviPreventifs([{ date: "2026-01-01", type: "preventif", numeroVisite: 1 }, { date: "2026-01-01", type: "preventif", numeroVisite: 1 }, { date: "2026-05-03", type: "preventif", numeroVisite: 2 }, { date: "2026-03-01", type: "depannage", numeroVisite: null }]);
    expect(s).toEqual({ journees: 2, kits: [1, 2], ecartMoyenMois: 4, cibleMois: 4 });
  });
  it("n'affiche la présence client que si elle est renseignée", () => {
    expect(presenceClient([{}, { clientPresent: null }])).toBeNull();
    expect(presenceClient([{ clientPresent: true }, { clientPresent: false }, {}])).toEqual({ renseignees: 2, presents: 1, taux: 50 });
  });
  it("exporte un CSV pour Excel : BOM, point-virgule, guillemets, pas de formule", () => {
    expect(versCsv([["a;b", 'c"d', "=1+1", 3]])).toBe('\uFEFF"a;b";"c""d";\'=1+1;3\r\n');
    expect(csvPieces([]).startsWith("\uFEFFRéférence;Désignation;Quantité totale")).toBe(true);
  });
});

describe("liste dépannage : attribution et couleurs", () => {
  const l = (id: string, prisParId: string | null, fait = false) => ({ id, fait, faitLe: fait ? "2026-12-21T10:00:00Z" : null, creeLe: `2026-12-2${id}T08:00:00Z`, prisParId, prisPar: prisParId === "moi" ? "Victor Deshayes" : prisParId ? "Paul Martin" : "" });
  const lignes = [l("1", null), l("2", "paul"), l("3", "moi"), l("4", "paul", true), l("5", null)];
  it("s'appelle « Liste dépannage », « Dépannage » en version courte", () => {
    expect(ONGLETS_BARRE.find((o) => o.id === "a-faire")).toEqual({ id: "a-faire", label: "Liste dépannage", court: "Dépannage" });
  });
  it("prend un dépannage libre, libère le sien, demande confirmation pour celui d'un collègue", () => {
    expect(actionPrise({ prisParId: null }, "moi")).toBe("prendre");
    expect(actionPrise({ prisParId: "moi" }, "moi")).toBe("liberer");
    expect(actionPrise({ prisParId: "paul" }, "moi")).toBe("reprendre");
  });
  it("compte les techniciens ayant un dépannage pris et pas encore fait", () => {
    expect(preneursListe(lignes)).toEqual([{ id: "paul", nom: "Paul", nombre: 1 }, { id: "moi", nom: "Victor", nombre: 1 }]);
  });
  it("affiche en vue Tout les libres, puis les pris par technicien, puis les faits", () => {
    const v = vueListe(lignes, "tout", "moi");
    expect(v.libres.map((x) => x.id)).toEqual(["1", "5"]);
    expect(v.groupes.map((g) => [g.id, g.lignes.map((x) => x.id)])).toEqual([["moi", ["3"]], ["paul", ["2"]]]);
    expect(v.faites.map((x) => x.id)).toEqual(["4"]);
  });
  it("filtre « À prendre », « Mes dépannages » et par technicien", () => {
    expect(vueListe(lignes, "libres", "moi")).toMatchObject({ groupes: [], faites: [] });
    expect(vueListe(lignes, "libres", "moi").libres).toHaveLength(2);
    const miens = vueListe(lignes, "miens", "moi");
    expect([miens.libres.length, miens.groupes.map((g) => g.id), miens.faites.length]).toEqual([0, ["moi"], 0]);
    expect(vueListe(lignes, "t:paul", "moi").groupes.map((g) => g.id)).toEqual(["paul"]);
  });
  it("donne la couleur choisie en priorité, sinon une couleur libre de la palette", () => {
    expect(couleurListeValide("#059669")).toBe("#059669");
    expect(couleurListeValide("red")).toBeNull();
    expect(couleursEquipe([{ id: "a", couleur: null }, { id: "b", couleur: "#004b93" }, { id: "c", couleur: "javascript:1" }])).toEqual({ a: "#059669", b: "#004B93", c: "#D97706" });
  });
});
