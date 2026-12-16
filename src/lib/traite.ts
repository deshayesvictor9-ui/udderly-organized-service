export const CATEGORIES = [
  "Robot de traite",
  "Système de désinfection",
  "Groupe de vide",
  "Tank",
  "Compresseur",
  "Autre",
] as const;
export type Categorie = (typeof CATEGORIES)[number];

export type TypeIntervention = "depannage" | "preventive";

export type Ferme = {
  id: string;
  nom: string;
  commune: string;
  telephone: string;
  noteAcces: string;
};

export type Equipement = {
  id: string;
  fermeId: string;
  nom: string;
  categorie: Categorie;
  numeroSerie: string;
  alerte: string;
};

export type Piece = {
  reference: string;
  designation: string;
  quantite: number;
  aRecommander: boolean;
};

export type Intervention = {
  id: string;
  equipementId: string;
  date: string; // AAAA-MM-JJ
  type: TypeIntervention;
  technicien: string;
  dureeMinutes: number | null;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  saisiCodial: boolean;
};

export const LIBELLE_TYPE: Record<TypeIntervention, string> = {
  depannage: "Dépannage",
  preventive: "Maintenance préventive",
};

const MOIS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

/** "2026-12-02" -> "2 déc. 2026" (sans dépendre du fuseau ni de la langue du navigateur). */
export function formatDate(iso: string): string {
  const [a, m, j] = iso.split("-");
  const mois = MOIS[Number(m) - 1];
  if (!a || !j || !mois) return iso;
  return `${Number(j)} ${mois} ${a}`;
}

/** Temps affiché au secrétariat : la durée pour un dépannage, "Préventif" pour une maintenance. */
export function formatTemps(i: Pick<Intervention, "type" | "dureeMinutes">): string {
  if (i.type === "preventive") return "Préventif";
  const total = i.dureeMinutes ?? 0;
  if (total <= 0) return "—";
  const h = Math.floor(total / 60);
  const min = total % 60;
  if (h === 0) return `${min} min`;
  return `${h} h ${String(min).padStart(2, "0")}`;
}

export function aRecommander(i: Pick<Intervention, "pieces">): boolean {
  return i.pieces.some((p) => p.aRecommander);
}

export function nombrePieces(i: Pick<Intervention, "pieces">): number {
  return i.pieces.reduce((n, p) => n + p.quantite, 0);
}

export function trierParDateDesc<T extends { date: string }>(liste: T[]): T[] {
  return [...liste].sort((a, b) => b.date.localeCompare(a.date));
}

export function lienTelephone(tel: string): string {
  return `tel:${tel.replace(/[^\d+]/g, "")}`;
}
