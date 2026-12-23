import { decoderCsv, tableauCsv } from "./traite";

/** Lit un fichier .xlsx, .xls ou .csv en tableau de cellules (texte), lignes vides retirées. */
export async function lireTableau(fichier: File): Promise<string[][]> {
  const octets = await fichier.arrayBuffer();
  if (/\.csv$/i.test(fichier.name) || fichier.type === "text/csv") return tableauCsv(decoderCsv(octets));
  // Le lecteur Excel n'est chargé qu'au moment d'un import.
  const XLSX = await import("xlsx");
  const classeur = XLSX.read(octets, { type: "array" });
  const feuille = classeur.Sheets[classeur.SheetNames[0] ?? ""];
  if (!feuille) return [];
  // Valeurs brutes : une référence numérique reste « 90914402 », jamais « 9,09E+07 ».
  const lignes = XLSX.utils.sheet_to_json<unknown[]>(feuille, { header: 1, raw: true, defval: "", blankrows: false });
  return lignes.map((l) => l.map((c) => (c === null || c === undefined ? "" : String(c).trim()))).filter((l) => l.some((c) => c !== ""));
}
