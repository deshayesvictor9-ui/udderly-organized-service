import { describe, expect, it } from "vitest";
import type { FichierDocument } from "@/lib/documents-regles";
import { cibleDocument, documentsDuRobot } from "@/lib/documents-robots";
import { docsPourEquipement } from "@/lib/traite";

const fichier = (chemin: string): FichierDocument => ({ cle: "d/" + chemin, chemin, nom: chemin.slice(chemin.lastIndexOf("/") + 1), taille: 1, date: null });
const FICHIERS = [
  "Classic/Schémas électriques 2012-2013.pdf",
  "Classic/Schémas électriques 2016-2017.pdf",
  "Classic/Mémo lavage.pdf",
  "V300/2018 à 2020/Schéma bras.pdf",
  "V300/2021-2022/Schéma bras.pdf",
  "V300/Après juin 2025/Schéma bras.pdf",
  "V300/Manuel utilisateur.pdf",
  "Compresseur.pdf",
].map(fichier);

const chemins = (l: FichierDocument[]) => l.map((f) => f.chemin);

describe("documents de chaque robot", () => {
  it("donne à un V300 les schémas de son année de mise en route et les documents sans année, jamais ceux du Classic", () => {
    const d = documentsDuRobot(FICHIERS, { modele: "VMS V300", generation: null, miseEnRoute: "2021-05-10" });
    expect(chemins(d.selonAnnee)).toEqual(["V300/2021-2022/Schéma bras.pdf"]);
    expect(chemins(d.communs)).toEqual(["Compresseur.pdf", "V300/Manuel utilisateur.pdf"]);
  });

  it("garde les Classic sur les documents Classic", () => {
    const d = documentsDuRobot(FICHIERS, { modele: "VMS Classic", generation: null, miseEnRoute: "2013-02-01" });
    expect(chemins(d.selonAnnee)).toEqual(["Classic/Schémas électriques 2012-2013.pdf"]);
    expect(chemins(d.communs)).toEqual(["Classic/Mémo lavage.pdf", "Compresseur.pdf"]);
  });

  it("distingue avant et après juin 2025", () => {
    const juillet = documentsDuRobot(FICHIERS, { modele: "VMS V300", generation: null, miseEnRoute: "2025-07-01" });
    const juin = documentsDuRobot(FICHIERS, { modele: "VMS V300", generation: null, miseEnRoute: "2025-06-30" });
    expect(chemins(juillet.selonAnnee)).toEqual(["V300/Après juin 2025/Schéma bras.pdf"]);
    expect(chemins(juin.selonAnnee)).toEqual([]);
  });

  it("sans année exploitable, montre tous les schémas de son modèle", () => {
    // Un Classic « mis en route » en 2025 : la date ne dit rien de l'année du robot.
    const d = documentsDuRobot(FICHIERS, { modele: "VMS Classic", generation: null, miseEnRoute: "2025-01-01" });
    expect(d.annee).toBeNull();
    expect(chemins(d.selonAnnee)).toEqual(["Classic/Schémas électriques 2012-2013.pdf", "Classic/Schémas électriques 2016-2017.pdf"]);
  });

  it("à défaut de date, suit la tranche d'années choisie sur la fiche", () => {
    const d = documentsDuRobot(FICHIERS, { modele: "VMS Classic", generation: "2016-2017", miseEnRoute: null });
    expect(chemins(d.selonAnnee)).toEqual(["Classic/Schémas électriques 2016-2017.pdf"]);
  });

  it("classe aussi les PDF ajoutés dans Paramètres d'après la mise en route", () => {
    const doc = { categorieCible: "Toutes" as const, modeleCible: "VMS V300" as const, generations: ["2021-2022" as const], optionRequise: null };
    const robot = { categorie: "Station de traite" as const, modele: "VMS V300" as const, generation: null, options: [] };
    expect(docsPourEquipement([doc], { ...robot, miseEnRoute: "2022-03-01" }, undefined)).toHaveLength(1);
    expect(docsPourEquipement([doc], { ...robot, miseEnRoute: "2024-03-01" }, undefined)).toHaveLength(0);
  });

  it("lit les façons courantes d'écrire les années", () => {
    const annees = (chemin: string) => {
      const p = cibleDocument(chemin).periode;
      return p && [Math.floor(p.debut / 12), Math.floor(p.fin / 12)];
    };
    expect(annees("Schema_2012_a_2013.pdf")).toEqual([2012, 2013]);
    expect(annees("Schema_2012-13.pdf")).toEqual([2012, 2013]);
    expect(annees("VMS V300 2019.pdf")).toEqual([2019, 2019]);
    expect(annees("Avant 2012/Plan.pdf")).toEqual([-Infinity, 2011]);
    expect(annees("V300/Depuis 2023/Plan.pdf")).toEqual([2023, Infinity]);
    // Ni une référence, ni une date de révision.
    expect(annees("Notice 92702015.pdf")).toBeNull();
    expect(annees("Manuel rev 2019.pdf")).toBeNull();
    expect(annees("Manuel 12-03-2024.pdf")).toBeNull();
  });
});
