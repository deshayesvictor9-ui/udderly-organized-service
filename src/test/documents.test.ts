// @vitest-environment node
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adresseLien, cleAutorisee, contenuDossier, docTechniqueObsolete, normaliserPrefixe, rechercherDocuments, type FichierDocument } from "@/lib/documents-regles";
import { reglageMenu, reglageBarre } from "@/lib/traite";
import { listerR2, signerR2, type ConfigurationR2 } from "@/lib/r2.server";

const PREFIXE = "duval-services/";
const CONFIG: ConfigurationR2 = { endpoint: "https://compte.r2.cloudflarestorage.com", bucket: "manuels", accessKeyId: "essai", secretAccessKey: "essai-secret" };
const fichier = (chemin: string): FichierDocument => ({ cle: PREFIXE + chemin, chemin, nom: chemin.slice(chemin.lastIndexOf("/") + 1), taille: 1, date: null });

afterEach(() => vi.restoreAllMocks());

it("retire les mémos obsolètes et conserve la fiche lavage Classic", () => {
  for (const titre of ["MEMO CLASSIC", "MEMO V300", "V300 mémo", "Classic"]) expect(docTechniqueObsolete(titre)).toBe(true);
  expect(docTechniqueObsolete("Recherche de pannes Lavage Classic")).toBe(false);
});

describe("cloisonnement des documents par concession", () => {
  const INTERDITES = [
    "autre-concession/plan.pdf",
    "duval-services-bis/plan.pdf",
    "duval-services/../autre-concession/plan.pdf",
    "duval-services/V300/../../autre-concession/plan.pdf",
    "../duval-services/plan.pdf",
    "duval-services/%2e%2e/autre-concession/plan.pdf",
    "duval-services/..\\autre-concession\\plan.pdf",
    "duval-services//plan.pdf",
    "duval-services/./plan.pdf",
    "/duval-services/plan.pdf",
    "duval-services/",
    "plan.pdf",
  ];

  it("refuse toute clé qui sort du dossier de la concession", async () => {
    for (const cle of INTERDITES) {
      expect(cleAutorisee(cle, PREFIXE), cle).toBe(false);
      expect(await signerR2(CONFIG, PREFIXE, cle, false), cle).toBeNull();
    }
  });

  it("sans dossier attribué, rien n'est accessible et le stockage n'est pas listé", async () => {
    const envoi = vi.spyOn(S3Client.prototype, "send");
    for (const prefixe of ["", "/", "../", "a/../"]) {
      expect(normaliserPrefixe(prefixe)).toBeNull();
      expect(cleAutorisee("duval-services/plan.pdf", prefixe)).toBe(false);
      await expect(listerR2(CONFIG, prefixe)).rejects.toThrow("dossier_invalide");
    }
    expect(envoi).not.toHaveBeenCalled();
  });

  it("signe pour 5 minutes un fichier du dossier", async () => {
    const url = new URL((await signerR2(CONFIG, PREFIXE, "duval-services/V300/Schéma bras.pdf", false)) ?? "");
    expect(url.origin).toBe("https://compte.r2.cloudflarestorage.com");
    expect(decodeURIComponent(url.pathname)).toBe("/manuels/duval-services/V300/Schéma bras.pdf");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.href).not.toContain("essai-secret");
  });

  it("liste toutes les pages du dossier, et lui seul", async () => {
    const pages = [
      { Contents: [{ Key: "duval-services/V300/a.pdf", Size: 3 }, { Key: "autre/b.pdf" }], IsTruncated: true, NextContinuationToken: "suite" },
      { Contents: [{ Key: "duval-services/Classic/" }, { Key: "duval-services/c.pdf" }], IsTruncated: false },
    ];
    const demandes: unknown[] = [];
    vi.spyOn(S3Client.prototype, "send").mockImplementation((commande: unknown) => {
      demandes.push((commande as ListObjectsV2Command).input);
      return Promise.resolve(pages[demandes.length - 1]) as never;
    });
    const liste = await listerR2(CONFIG, PREFIXE);
    expect(liste.fichiers.map((f) => f.chemin)).toEqual(["V300/a.pdf", "c.pdf"]);
    expect(liste.dossiersVides).toEqual(["Classic"]);
    expect(demandes).toEqual([
      { Bucket: "manuels", Prefix: PREFIXE },
      { Bucket: "manuels", Prefix: PREFIXE, ContinuationToken: "suite" },
    ]);
  });
});

describe("recherche et dossiers", () => {
  const tous = [fichier("V300/Schémas électriques/Bras de traite.pdf"), fichier("V300/Manuel.pdf"), fichier("Classic/schema-bras.png")];

  it("cherche dans tous les sous-dossiers sans tenir compte des accents ni de la casse", () => {
    expect(rechercherDocuments(tous, "v300").map((f) => f.nom)).toEqual(["Manuel.pdf", "Bras de traite.pdf"]);
    expect(rechercherDocuments(tous, "SCHEMA bras").map((f) => f.nom)).toEqual(["schema-bras.png", "Bras de traite.pdf"]);
  });

  it("reconstruit l'arborescence", () => {
    expect(contenuDossier(tous, [], "").dossiers.map((d) => [d.nom, d.fichiers])).toEqual([["Classic", 1], ["V300", 2]]);
    const v300 = contenuDossier(tous, [], "V300");
    expect(v300.dossiers.map((d) => d.chemin)).toEqual(["V300/Schémas électriques"]);
    expect(v300.fichiers.map((f) => f.nom)).toEqual(["Manuel.pdf"]);
  });

  it("n'accepte que des raccourcis https", () => {
    expect(adresseLien("delaval.sharepoint.com/sites/x")).toBe("https://delaval.sharepoint.com/sites/x");
    expect(adresseLien("javascript:alert(1)")).toBeNull();
    expect(adresseLien("http://delaval.sharepoint.com")).toBeNull();
  });
});

it("retire Documents des anciens réglages du menu et de la barre sans changer les autres onglets", () => {
  const compte = { role: "tech", superAdmin: false } as const;
  const menu = reglageMenu({ ordre: ["documents", "messages", "fermes"], masques: [], actifs: [] }, compte);
  expect(menu.map((l) => l.id)).not.toContain("documents");
  // Les autres onglets manquants sont complétés par la règle existante ; l'ordre choisi reste conservé.
  expect(menu.map((l) => l.id).filter((id) => id === "messages" || id === "fermes")).toEqual(["messages", "fermes"]);
  expect(reglageBarre({ onglets: ["documents", "messages", "fermes", "preventifs"], plus: true }, compte).onglets).toEqual(["messages", "fermes", "preventifs"]);
});
