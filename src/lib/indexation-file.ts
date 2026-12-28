import type { FichierDocument } from "./documents-regles";
export type StatutFile = "en_attente" | "en_cours" | "indexe" | "erreur" | "ignore";
export type DocumentFile = {
  id: string;
  r2_key: string;
  nom_fichier: string;
  etag_r2: string;
  taille_octets: number;
  statut: StatutFile;
  hash_contenu: string | null;
  pages_totales: number;
  pages_indexees: number;
  derniere_page_traitee: number;
  nb_tentatives: number;
  erreur_message: string | null;
};
export type PreparationPdf = {
  fichier: FichierDocument;
  famille: string;
  annee: number | null;
  selectionne: boolean;
  motif: string;
};
export function famillePdf(chemin: string) {
  const annees = [...chemin.matchAll(/(?<!\d)(20[12]\d|2030)(?!\d)/g)]
    .map((m) => Number(m[0]))
    .filter((n) => n >= 2010 && n <= 2030);
  const famille = chemin
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(?<!\d)(20[12]\d|2030)(?!\d)/g, "")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return { famille, annee: annees.length ? Math.max(...annees) : null };
}
export function inchangé(f: FichierDocument, connu: DocumentFile | undefined) {
  return Boolean(
    connu?.statut === "indexe" &&
    f.etag &&
    connu.etag_r2 === f.etag &&
    Number(connu.taille_octets) === f.taille,
  );
}
export function preparerPdfs(
  fichiers: FichierDocument[],
  connus: DocumentFile[],
): PreparationPdf[] {
  const index = new Map(connus.map((f) => [f.r2_key, f]));
  const liste = fichiers
    .filter((f) => /\.pdf$/i.test(f.nom))
    .map((fichier) => ({ fichier, ...famillePdf(fichier.chemin) }));
  const recentes = new Map<string, number>();
  for (const f of liste)
    if (f.annee !== null) recentes.set(f.famille, Math.max(recentes.get(f.famille) ?? 0, f.annee));
  return liste.map((f) => {
    const deja = inchangé(f.fichier, index.get(f.fichier.cle));
    const ancien = f.annee !== null && f.annee < (recentes.get(f.famille) ?? 0);
    return {
      ...f,
      selectionne: !deja && !ancien,
      motif: deja
        ? "Déjà indexé"
        : ancien
          ? "Version antérieure (ignorée par défaut)"
          : "À indexer",
    };
  });
}
export function compteFile(fichiers: DocumentFile[]) {
  const compte = { en_attente: 0, en_cours: 0, indexe: 0, erreur: 0, ignore: 0 };
  for (const f of fichiers) compte[f.statut]++;
  const termines = compte.indexe + compte.ignore + compte.erreur;
  return {
    ...compte,
    total: fichiers.length,
    terminees: termines,
    pourcent: fichiers.length ? Math.round((100 * termines) / fichiers.length) : 0,
  };
}
