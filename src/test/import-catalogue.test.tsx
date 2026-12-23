import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({
  importer: vi.fn(),
  presentes: [] as string[],
  existantes: [] as { barcode: string; part_ref: string; part_name: string }[],
  upserts: [] as Record<string, unknown>[][],
  refuser: (_: Record<string, unknown>) => false as boolean,
}));
vi.mock("@/lib/store", () => ({ useStore: () => ({ importerArticles: etat.importer }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => () => Promise.resolve({ ok: true, presentes: etat.presentes }) }));
vi.mock("@/lib/catalogue.functions", () => ({ colonnesCatalogue: {} }));
vi.mock("@/lib/a-faire.server", () => ({ accesAFaire: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({
      select: () => ({ eq: () => ({ in: (_: string, codes: string[]) => Promise.resolve({ data: etat.existantes.filter((e) => codes.includes(e.barcode)), error: null }) }) }),
      upsert: (lignes: Record<string, unknown>[]) => ({
        select: () => {
          if (lignes.some(etat.refuser)) return Promise.resolve({ data: null, error: { code: "22P02", message: "invalid input syntax" } });
          etat.upserts.push(lignes);
          return Promise.resolve({ data: lignes.map(() => ({ id: "x" })), error: null });
        },
      }),
    }),
  },
}));

import { ImportCodial } from "@/components/parametres/import-codial";
import { nombreArticle, peutImporterCatalogue, preparerArticles, progressionArticles, reconnaitreColonnes, resumeArticles } from "@/lib/catalogue-regles";
import { ecrireLot } from "@/lib/catalogue.server";

const CSV = ["reference", "designation", "fournisseur", "marque", "prix_ht", "prix_ttc", "stock", "famille", "sous_famille"];
const CODIAL = ["N.", "Référence", "Désignation", "Fournisseur", "Marque", "Prix V. HT", "Prix V. TTC", "Stock", "Famille", "Sous Fam."];

beforeEach(() => {
  etat.importer.mockReset();
  etat.presentes = [];
  etat.existantes = [];
  etat.upserts = [];
  etat.refuser = () => false;
});
afterEach(cleanup);

describe("import du catalogue d'articles : lecture du fichier", () => {
  it("reconnaît les colonnes d'un CSV propre comme celles d'un export Codial, sans la colonne « N. »", () => {
    expect(reconnaitreColonnes(CSV)).toEqual({ reference: 0, designation: 1, fournisseur: 2, marque: 3, prix_ht: 4, prix_ttc: 5, stock: 6, famille: 7, sous_famille: 8 });
    expect(reconnaitreColonnes(CODIAL)).toEqual({ reference: 1, designation: 2, fournisseur: 3, marque: 4, prix_ht: 5, prix_ttc: 6, stock: 7, famille: 8, sous_famille: 9 });
    expect(reconnaitreColonnes(["RÉFÉRENCE", "designation"])).toMatchObject({ reference: 0, designation: 1, stock: -1, prix_ht: -1 });
  });

  it("convertit prix et stock en nombres décimaux, négatifs compris", () => {
    expect(nombreArticle(" 12,50 € ")).toBe(12.5);
    expect(nombreArticle("1 234,56")).toBe(1234.56);
    expect(nombreArticle("1.234,56")).toBe(1234.56);
    expect(nombreArticle("-3")).toBe(-3);
    expect(nombreArticle("2.75")).toBe(2.75);
    expect(nombreArticle("")).toBeNull();
    expect(nombreArticle("sur devis")).toBeNull();
  });

  it("réserve l'import aux admins, au secrétariat et au Super-Admin hors consultation", () => {
    const p = (role: "tech" | "admin" | "secretaire", superAdmin = false, inspection: { id: string; nom: string } | null = null) => peutImporterCatalogue({ role, superAdmin, inspection });
    expect([p("admin"), p("secretaire"), p("tech", true)]).toEqual([true, true, true]);
    expect(p("tech")).toBe(false);
    expect(p("tech", true, { id: "c", nom: "Client" })).toBe(false);
  });
});

describe("import du catalogue d'articles : préparation sans doublon", () => {
  const colonnes = reconnaitreColonnes(CODIAL);
  const existant = [{ codeBarres: "3700001", reference: "ABC1", designation: "Vanne pilote", anciennesRefs: "OLD1" }];
  const ligne = (ref: string, nom: string, prix = "", stock = "") => ["", ref, `  ${nom} `, "DeLaval", "", prix, "", stock, "Traite", ""];

  it("crée les nouvelles références, met à jour la fiche existante et explique chaque ligne ignorée", () => {
    const plan = preparerArticles([ligne("abc 1", "Vanne  pilote V2", "12,5", "-2"), ligne("NEW9", "Tuyau lait", "3.20", "14,5"), ligne("", "Sans référence"), ligne("new9", "Doublon"), ligne("BAD", "Prix faux", "sur devis")], colonnes, ["prix_ht", "stock", "fournisseur"], existant);
    expect(plan.aEcrire).toEqual([
      { ligne: 2, codeBarres: "3700001", reference: "ABC1", designation: "Vanne pilote V2", fournisseur: "DeLaval", prix_ht: 12.5, stock: -2 },
      { ligne: 3, codeBarres: "NEW9", reference: "NEW9", designation: "Tuyau lait", fournisseur: "DeLaval", prix_ht: 3.2, stock: 14.5 },
    ]);
    expect([plan.nouvelles, plan.existantes, plan.dejaAJour]).toEqual([1, 1, 0]);
    expect(plan.ignorees).toEqual([
      { ligne: 4, reference: "Sans référence", raison: "Référence manquante" },
      { ligne: 5, reference: "new9", raison: "Référence en double dans le fichier" },
      { ligne: 6, reference: "BAD", raison: "Prix HT illisible (« sur devis »)" },
    ]);
  });

  it("n'écrit que les colonnes présentes en base, et ne renvoie pas une pièce déjà à jour", () => {
    const plan = preparerArticles([ligne("ABC1", "Vanne pilote", "12"), ligne("ABC1X", "")], colonnes, [], existant);
    expect(plan.aEcrire).toEqual([{ ligne: 3, codeBarres: "ABC1X", reference: "ABC1X", designation: "" }]);
    expect(plan.dejaAJour).toBe(1);
  });

  it("annonce la progression et le bilan", () => {
    expect(progressionArticles(600, 1580)).toBe("Import en cours : 600 / 1 580 articles…");
    expect(resumeArticles({ crees: 1200, misAJour: 380, dejaAJour: 0, ignorees: [{ ligne: 4, reference: "", raison: "Référence manquante" }] })).toBe("1 200 articles créés, 380 mis à jour, 1 ligne ignorée");
  });
});

describe("import du catalogue d'articles : écriture par le serveur", () => {
  const article = (n: number, plus: Record<string, unknown> = {}) => ({ ligne: n + 2, codeBarres: `R${n}`, reference: `R${n}`, designation: `Pièce ${n}`, stock: n, ...plus });

  it("met à jour la fiche existante sans la doubler et crée les autres, dans la concession du compte", async () => {
    etat.existantes = [{ barcode: "R1", part_ref: "R-1", part_name: "Ancien nom" }];
    const bilan = await ecrireLot("conc-1", [article(1, { designation: "" }), article(2)], ["stock"]);
    expect(bilan).toEqual({ crees: 1, misAJour: 1, erreurs: [] });
    expect(etat.upserts).toEqual([
      [
        { concession_id: "conc-1", barcode: "R1", part_ref: "R-1", part_name: "Ancien nom", stock: 1 },
        { concession_id: "conc-1", barcode: "R2", part_ref: "R2", part_name: "Pièce 2", stock: 2 },
      ],
    ]);
  });

  it("isole la ligne refusée par la base et importe les autres", async () => {
    etat.refuser = (l) => l["barcode"] === "R3";
    const bilan = await ecrireLot("conc-1", [1, 2, 3, 4, 5].map((n) => article(n)), ["stock"]);
    expect([bilan.crees, bilan.misAJour]).toEqual([4, 0]);
    expect(bilan.erreurs).toEqual([{ ligne: 5, reference: "R3", raison: "Nombre refusé par la base (la colonne attend peut-être un nombre entier)" }]);
    expect(etat.upserts.flat().map((l) => l["barcode"])).toEqual(["R1", "R2", "R4", "R5"]);
  });
});

describe("fenêtre d'import du catalogue", () => {
  const TEXTE = "\uFEFFRéférence;Désignation;Prix V. HT;Stock;N.\n92745101;Électrovanne;12,50;-2\n99543701;Ressort;3,2;4,5\n;Sans réf;1;1\n";
  // L'environnement d'essai ne sait pas lire le contenu d'un fichier : la lecture est fournie ici.
  const fichier = () => Object.assign(new File([TEXTE], "codial.csv", { type: "text/csv" }), { arrayBuffer: () => Promise.resolve(new TextEncoder().encode(TEXTE).buffer) });
  const ouvrir = async () => {
    render(<ImportCodial />);
    fireEvent.change(screen.getByLabelText("Fichier Excel ou CSV du catalogue d'articles"), { target: { files: [fichier()] } });
    return screen.findByText("3 lignes détectées");
  };

  it("montre l'aperçu, les colonnes reconnues et le script SQL quand les colonnes manquent, puis le bilan détaillé", async () => {
    etat.importer.mockResolvedValue({ crees: 2, misAJour: 0, dejaAJour: 0, ignorees: [{ ligne: 4, reference: "Sans réf", raison: "Référence manquante" }] });
    await ouvrir();
    const reconnues = screen.getByRole("list", { name: "Colonnes reconnues" });
    expect(within(reconnues).getByText(/Prix HT ← « Prix V. HT » · non enregistrée/)).toBeTruthy();
    expect(screen.getByText(/ADD COLUMN IF NOT EXISTS prix_ht numeric/)).toBeTruthy();
    expect(screen.getByText(/Colonnes laissées de côté : « N. »/)).toBeTruthy();
    expect(screen.getByText("12,5")).toBeTruthy();
    expect(screen.getByText("-2")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Importer 3 lignes" }));
    expect(await screen.findByText("2 articles créés, 0 mis à jour, 1 ligne ignorée.")).toBeTruthy();
    expect(etat.importer.mock.calls[0]?.[2]).toEqual([]);
    expect(within(screen.getByRole("list", { name: "Lignes ignorées" })).getByText("Référence manquante")).toBeTruthy();
  });

  it("enregistre prix et stock quand les colonnes existent, sans proposer de script", async () => {
    etat.presentes = ["prix_ht", "stock"];
    etat.importer.mockResolvedValue({ crees: 0, misAJour: 2, dejaAJour: 0, ignorees: [] });
    await ouvrir();
    expect(screen.queryByText(/ADD COLUMN IF NOT EXISTS/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Importer 3 lignes" }));
    await screen.findByText("0 article créé, 2 mis à jour, 0 ligne ignorée.");
    expect(etat.importer.mock.calls[0]?.[2]).toEqual(["prix_ht", "stock"]);
  });
});

import { compteArticles, estDeLaval, filtrerArticles, prixFr, stockFr, type InfosArticle } from "@/lib/catalogue-regles";

describe("onglet Pièces : prix, stock concession et recherche", () => {
  const piece = (id: string, reference: string, designation: string) => ({ id, codeBarres: reference, reference, designation });
  const catalogue = [piece("a", "92746080", "KIT ENTRETIEN 3 V300"), piece("b", "85012345", "Manchon trayeur"), piece("c", "999-001", "Kit entretien 3 Classic")];
  const info = (fournisseur: string, stock: number | null): InfosArticle => ({ fournisseur, marque: "", prixHt: null, prixTtc: null, stock });
  const infos = new Map([["a", info("DELAVAL SNC", 4)], ["b", info("De Laval", -2)], ["c", info("Autre fournisseur", 0)]]);
  const tout = { recherche: "", fournisseur: "tous", enStock: false } as const;

  it("formate le prix HT et le stock, avec un tiret si absent ou nul", () => {
    expect(prixFr(235.77, "HT")).toBe("235,77 € HT");
    expect(prixFr(1234.5, "TTC")).toBe("1 234,50 € TTC");
    expect(prixFr(0, "HT")).toBe("—");
    expect(prixFr(null, "HT")).toBe("—");
    expect(stockFr(12.5)).toBe("12,5");
    expect(stockFr(-3)).toBe("-3");
    expect(stockFr(null)).toBe("—");
    expect(compteArticles(1580)).toBe("1 580 articles");
  });

  it("trouve par mots dans n'importe quel ordre et par fin de référence", () => {
    expect(filtrerArticles(catalogue, null, { ...tout, recherche: "kit 3 v300" }).map((p) => p.id)).toEqual(["a"]);
    expect(filtrerArticles(catalogue, null, { ...tout, recherche: "V300 Kït" }).map((p) => p.id)).toEqual(["a"]);
    expect(filtrerArticles(catalogue, null, { ...tout, recherche: "6080" }).map((p) => p.id)).toEqual(["a"]);
    expect(filtrerArticles(catalogue, null, { ...tout, recherche: "999001" }).map((p) => p.id)).toEqual(["c"]);
    expect(filtrerArticles(catalogue, null, tout)).toHaveLength(3);
  });

  it("filtre par fournisseur et par stock concession strictement positif", () => {
    expect(estDeLaval(info("de laval", 0))).toBe(true);
    expect(filtrerArticles(catalogue, infos, { ...tout, fournisseur: "delaval" }).map((p) => p.id)).toEqual(["a", "b"]);
    expect(filtrerArticles(catalogue, infos, { ...tout, fournisseur: "autres" }).map((p) => p.id)).toEqual(["c"]);
    expect(filtrerArticles(catalogue, infos, { ...tout, enStock: true }).map((p) => p.id)).toEqual(["a"]);
  });
});
