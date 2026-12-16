export const CATEGORIES = [
  "Robot de traite",
  "Système de désinfection",
  "Groupe de vide",
  "Tank",
  "Compresseur",
  "Autre",
] as const;
export type Categorie = (typeof CATEGORIES)[number];

export type TypeIntervention = "depannage" | "preventif";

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
  notes: string;
};

export type Role = "admin" | "tech" | "secretaire";

export const LIBELLE_ROLE: Record<Role, string> = {
  admin: "Admin",
  tech: "Technicien",
  secretaire: "Secrétaire",
};

export type Profil = {
  id: string;
  nomComplet: string;
  role: Role;
  concessionId: string;
  concessionNom: string;
};

export type Membre = { id: string; nomComplet: string; role: Role };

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
  preventif: "Maintenance préventive",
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
  if (i.type === "preventif") return "Préventif";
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

/** Date du jour au format AAAA-MM-JJ, dans le fuseau de l'appareil. */
export function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Référence comparable : majuscules, sans espaces ("ab 12-c" et "AB12-C" désignent la même pièce). */
export function normaliserReference(reference: string): string {
  return reference.replace(/\s+/g, "").toUpperCase();
}

export type Recurrence = {
  reference: string;
  nombre: number;
  remplacements: { date: string; technicien: string }[];
};

/**
 * Pannes récurrentes d'un équipement : une même référence de pièce (normalisée) posée lors d'au
 * moins 2 interventions sur les 90 derniers jours. Liste vide s'il n'y a aucune récurrence.
 * `interventions` : celles de CET équipement uniquement.
 */
export function pannesRecurrentes(
  interventions: Pick<Intervention, "date" | "technicien" | "pieces">[],
  jour: string,
): Recurrence[] {
  const limite = new Date(`${jour}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() - 90);
  const debut = limite.toISOString().slice(0, 10);
  const parRef = new Map<string, { date: string; technicien: string }[]>();
  for (const i of interventions) {
    if (i.date < debut || i.date > jour) continue;
    const refs = new Set(i.pieces.map((p) => normaliserReference(p.reference)).filter(Boolean));
    for (const ref of refs) {
      const liste = parRef.get(ref) ?? [];
      liste.push({ date: i.date, technicien: i.technicien });
      parRef.set(ref, liste);
    }
  }
  return [...parRef]
    .filter(([, liste]) => liste.length >= 2)
    .map(([reference, liste]) => ({
      reference,
      nombre: liste.length,
      remplacements: trierParDateDesc(liste),
    }))
    .sort((a, b) => b.nombre - a.nombre || a.reference.localeCompare(b.reference));
}

/** Adresse encodée dans le QR code d'un équipement. */
export function urlEquipement(origine: string, equipementId: string): string {
  return `${origine}/equipements/${equipementId}`;
}

/** Identifiant d'équipement lu dans un QR code TraiteTrack, ou null si ce n'en est pas un. */
export function idEquipementDepuisScan(texte: string): string | null {
  const m = /\/equipements\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(texte.trim());
  return m?.[1]?.toLowerCase() ?? null;
}
