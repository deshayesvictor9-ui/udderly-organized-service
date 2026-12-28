import { describe, expect, it } from "vitest";
import { changementsFerme, lireLignesFermes, nomFermeNormalise, rapprocherFermes, reconnaitreColonnesFermes, resumeFermes, valeursCreation, type FermeConnue, type ValeursFerme } from "@/lib/fermes-import-regles";

const vide: ValeursFerme = { code_client: "", nom: "", contact: "", telephone: "", telephone_2: "", email: "", adresse: "", code_postal: "", ville: "", categorie: "" };
const ferme = (id: string, v: Partial<ValeursFerme>): FermeConnue => ({ id, ...vide, ...v });
const ligne = (n: number, v: Partial<ValeursFerme>) => ({ ligne: n, valeurs: { ...vide, ...v } });
const TOUTES = ["code_client", "email", "contact", "code_postal", "categorie"] as const;

describe("import des fermes", () => {
  it("reconnaît les colonnes sans casse ni accents et nettoie les espaces", () => {
    const entete = ["Code Client", "NOM", "Contact", "Téléphone", "Téléphone 2", "E-mail", "Adresse", "Code postal", "Ville", "Catégorie"];
    const c = reconnaitreColonnesFermes(entete);
    expect(c).toEqual({ code_client: 0, nom: 1, contact: 2, telephone: 3, telephone_2: 4, email: 5, adresse: 6, code_postal: 7, ville: 8, categorie: 9 });
    expect(reconnaitreColonnesFermes(["code_client", "nom", "contact", "telephone", "telephone_2", "email", "adresse", "code_postal", "ville", "categorie"])).toEqual(c);
    expect(lireLignesFermes([["C1", "  GAEC   du  Pré ", "", "", "", " a@b.fr "]], c)[0]?.valeurs).toMatchObject({ nom: "GAEC du Pré", email: "a@b.fr" });
  });

  it("ignore la forme juridique, la casse, les accents et la ponctuation dans le nom", () => {
    expect(nomFermeNormalise("G.A.E.C. de la Vallée")).toBe(nomFermeNormalise("gaec DE LA VALLEE"));
    expect(nomFermeNormalise("EARL Dupont")).toBe(nomFermeNormalise("Mr DUPONT"));
    expect(nomFermeNormalise("Ferme du Moulin")).not.toBe(nomFermeNormalise("Ferme du Mont"));
  });

  it("rapproche par code client d'abord, puis par nom, départagé par la ville, sans jamais relier deux lignes à la même ferme", () => {
    const fermes = [ferme("a", { nom: "GAEC du Pré", code_client: "C001" }), ferme("b", { nom: "EARL Martin", ville: "Laval" }), ferme("c", { nom: "SCEA Martin", ville: "Mayenne" })];
    const r = rapprocherFermes(
      [ligne(2, { code_client: "c001", nom: "Autre nom" }), ligne(3, { nom: "Martin", ville: "MAYENNE" }), ligne(4, { nom: "Martin" }), ligne(5, { nom: "Inconnue" }), ligne(6, { nom: "gaec du pre" }), ligne(7, {})],
      fermes,
    );
    expect(r.reconnues.map((x) => [x.ligne.ligne, x.ferme.id, x.par])).toEqual([[2, "a", "code"], [3, "c", "nom"]]);
    expect(r.inconnues.map((x) => [x.ligne.ligne, x.raison])).toEqual([[4, "Commune obligatoire pour rapprocher sans code client"], [5, "Commune obligatoire pour rapprocher sans code client"], [6, "Commune obligatoire pour rapprocher sans code client"]]);
    expect(r.sansNom.map((x) => x.ligne)).toEqual([7]);
  });

  it("mode recommandé : remplace par la valeur du fichier, sans jamais effacer avec une cellule vide ni renommer", () => {
    const f = ferme("a", { nom: "GAEC du Pré", email: "ancien@orange.fr", telephone: "02 43 00 00 00", ville: "Laval" });
    const v = { ...vide, nom: "Nouveau nom", email: "jerome@orange.fr", telephone: "0243000000", ville: "", contact: "Jérôme" };
    expect(changementsFerme(f, v, "recommande", TOUTES)).toEqual([{ champ: "contact", avant: "", apres: "Jérôme" }, { champ: "email", avant: "ancien@orange.fr", apres: "jerome@orange.fr" }]);
  });

  it("mode prudent : ne remplit que les champs vides", () => {
    const f = ferme("a", { email: "ancien@orange.fr", telephone: "" });
    const v = { ...vide, email: "jerome@orange.fr", telephone: "06 00 00 00 00" };
    expect(changementsFerme(f, v, "prudent", TOUTES)).toEqual([{ champ: "telephone", avant: "", apres: "06 00 00 00 00" }]);
  });

  it("laisse de côté les colonnes absentes de la table", () => {
    const v = { ...vide, nom: "GAEC Neuf", email: "a@b.fr", telephone: "0600000000", code_client: "C9" };
    expect(changementsFerme(ferme("a", {}), v, "recommande", [])).toEqual([{ champ: "telephone", avant: "", apres: "0600000000" }]);
    expect(valeursCreation(v, [])).toEqual({ nom: "GAEC Neuf", telephone: "0600000000" });
    expect(valeursCreation(v, TOUTES)).toEqual({ code_client: "C9", nom: "GAEC Neuf", telephone: "0600000000", email: "a@b.fr" });
  });

  it("résume le bilan", () => {
    expect(resumeFermes({ misesAJour: 52, creees: 1, ignorees: 14, dejaAJour: 0 })).toBe("52 fermes mises à jour, 1 créée, 14 ignorées");
  });
});

describe("anti-doublon à la création", () => {
  it("garde une clé même pour un nom réduit à une forme juridique", async () => {
    const { cleDoublonFerme } = await import("@/lib/fermes-import-regles");
    expect(cleDoublonFerme("GAEC")).not.toBe("");
    expect(cleDoublonFerme(" gaec ")).toBe(cleDoublonFerme("GAEC"));
    expect(cleDoublonFerme("GAEC")).not.toBe(cleDoublonFerme("FERME"));
    expect(cleDoublonFerme("G.A.E.C. de la Vallée")).toBe(cleDoublonFerme("VALLEE (DE LA) EARL"));
  });
});
