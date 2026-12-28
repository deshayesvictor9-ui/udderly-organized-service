import { describe, expect, it } from "vitest";
import {
  famillePdf,
  preparerPdfs,
  inchangé,
  compteFile,
  type DocumentFile,
} from "@/lib/indexation-file";
import type { FichierDocument } from "@/lib/documents-regles";
const fichier = (chemin: string, etag = "v1"): FichierDocument => ({
  cle: `a/${chemin}`,
  chemin,
  nom: chemin.split("/").at(-1)!,
  taille: 100,
  date: null,
  etag,
});
const connu = (f: FichierDocument): DocumentFile => ({
  id: "a",
  r2_key: f.cle,
  nom_fichier: f.nom,
  etag_r2: "v1",
  taille_octets: 100,
  statut: "indexe",
  hash_contenu: "hash",
  pages_totales: 3,
  pages_indexees: 3,
  derniere_page_traitee: 3,
  nb_tentatives: 0,
  erreur_message: null,
});
describe("Préparation des PDF", () => {
  it("détecte seulement les années 2010 à 2030", () => {
    expect(famillePdf("V300/Manuel 2009.pdf").annee).toBeNull();
    expect(famillePdf("2020/Mémo 2025.pdf")).toEqual({ famille: "memo", annee: 2025 });
    expect(famillePdf("Mémo 2031.pdf").annee).toBeNull();
  });
  it("présélectionne uniquement la dernière année de la même famille", () => {
    const p = preparerPdfs(
      [
        fichier("2020/Mémo.pdf"),
        fichier("2021/Mémo.pdf"),
        fichier("2025/Mémo.pdf"),
        fichier("Classic/Lavage.pdf"),
      ],
      [],
    );
    expect(p.map((f) => f.selectionne)).toEqual([false, false, true, true]);
    expect(p[0]?.motif).toBe("Version antérieure (ignorée par défaut)");
  });
  it("ne confond pas les modèles de robots", () => {
    const p = preparerPdfs(
      [fichier("Classic/Manuel 2020.pdf"), fichier("V300/Manuel 2025.pdf")],
      [],
    );
    expect(p.every((f) => f.selectionne)).toBe(true);
  });
  it("refuse un doublon seulement si ETag et taille correspondent", () => {
    const f = fichier("Manuel.pdf");
    expect(inchangé(f, connu(f))).toBe(true);
    expect(inchangé({ ...f, etag: "v2" }, connu(f))).toBe(false);
    expect(inchangé({ ...f, taille: 101 }, connu(f))).toBe(false);
    expect(inchangé({ ...f, etag: "" }, connu(f))).toBe(false);
    expect(preparerPdfs([f], [connu(f)])[0]?.selectionne).toBe(false);
  });
  it("compte séparément ignorés et erreurs dans la progression", () => {
    const f = connu(fichier("a.pdf"));
    const c = compteFile([
      f,
      { ...f, id: "b", statut: "erreur" },
      { ...f, id: "c", statut: "ignore" },
      { ...f, id: "d", statut: "en_attente" },
    ]);
    expect(c).toMatchObject({
      indexe: 1,
      ignore: 1,
      erreur: 1,
      en_attente: 1,
      terminees: 3,
      pourcent: 75,
    });
  });
});
