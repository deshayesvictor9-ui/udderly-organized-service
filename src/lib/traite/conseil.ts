// « Conseil de performance » : droits, exclusions métier et classement de l'onglet dédié.

import type { Intervention, Role } from "./commun";
import type { ChampsDictes } from "./interventions";
import { fermeIdDe, robotsDe, sansAccents, type Equipement, type Ferme } from "./commun";

export const TYPE_CONSEIL = "conseil_performance" as const;
export const BADGE_CONSEIL = "Conseil perf.";

export const estConseil = (i: { type: string }): boolean => i.type === TYPE_CONSEIL;

/** Tout sauf les conseils : file Codial, statistiques techniques et dépannages n'en tiennent jamais compte. */
export const horsConseil = <T extends { type: string }>(liste: readonly T[]): T[] => liste.filter((i) => !estConseil(i));

export type DroitsConseil = { onglet: boolean; creer: boolean };

/** Dictée dans un conseil : seuls le texte et le temps passé sont repris (jamais de pièces, d'horaires ni de changement de type). */
export function dicteePourConseil(c: ChampsDictes): ChampsDictes {
  const { heureDebut: _debut, heureFin: _fin, ...reste } = c;
  return { ...reste, sansType: true, probleme: [c.probleme, c.remarques].filter((t) => t.trim()).join("\n"), remarques: "", pieces: [] };
}

/**
 * Onglet et case « Conseil de performance ». Sans choix du Super-Admin (null), le rôle décide : le conseiller a les
 * deux, le secrétariat et le Super-Admin ont l'onglet, le technicien et l'admin n'ont rien.
 */
export function droitsConseil(p: { role: Role; superAdmin: boolean; onglet?: boolean | null | undefined; creer?: boolean | null | undefined }): DroitsConseil {
  const conseiller = p.role === "conseiller_performance";
  return {
    creer: p.creer ?? conseiller,
    onglet: p.onglet ?? (conseiller || p.role === "secretaire" || p.superAdmin),
  };
}

/** Ce que le Super-Admin fait enregistrer : null quand son choix vaut la valeur par défaut, qui suivra alors le rôle. */
export const choixConseil = (voulu: boolean, defaut: boolean): boolean | null => (voulu === defaut ? null : voulu);

export type FiltresConseils = { ferme: string; robot: string; q: string; du: string; au: string };

export type GroupeConseils = { fermeId: string; fermeNom: string; conseils: Intervention[] };

/** Conseils filtrés (ferme, robot, texte, période), classés par ferme puis du plus récent au plus ancien. */
export function conseilsParFerme(
  interventions: readonly Intervention[],
  equipements: readonly Pick<Equipement, "id" | "nom" | "fermeId">[],
  fermes: readonly Pick<Ferme, "id" | "nom" | "commune">[],
  f: FiltresConseils,
): GroupeConseils[] {
  const eqs = new Map(equipements.map((e) => [e.id, e]));
  const noms = new Map(fermes.map((x) => [x.id, x]));
  const mots = sansAccents(f.q).split(/\s+/).filter(Boolean);
  const groupes = new Map<string, GroupeConseils>();
  for (const i of interventions) {
    if (!estConseil(i)) continue;
    const fermeId = fermeIdDe(i, i.equipementId ? eqs.get(i.equipementId) : null) ?? "";
    if (f.ferme && fermeId !== f.ferme) continue;
    if (f.robot && !robotsDe(i).includes(f.robot)) continue;
    if ((f.du && i.date < f.du) || (f.au && i.date > f.au)) continue;
    const ferme = noms.get(fermeId);
    if (mots.length > 0) {
      const texte = sansAccents([ferme?.nom, ferme?.commune, i.technicien, i.probleme, i.travaux, i.autreLibelle, ...robotsDe(i).map((id) => eqs.get(id)?.nom)].filter(Boolean).join(" "));
      if (!mots.every((m) => texte.includes(m))) continue;
    }
    const groupe = groupes.get(fermeId) ?? { fermeId, fermeNom: ferme?.nom ?? "Ferme inconnue", conseils: [] };
    groupe.conseils.push(i);
    groupes.set(fermeId, groupe);
  }
  return [...groupes.values()]
    .map((g) => ({ ...g, conseils: [...g.conseils].sort((a, b) => b.date.localeCompare(a.date)) }))
    .sort((a, b) => a.fermeNom.localeCompare(b.fermeNom, "fr"));
}
