// Suivi préventif d'une ferme : écriture sur la ferme et ses stations, et recalcul après correction ou suppression
// d'un rapport. Tout passe par le client de l'appelant : une autre concession reste invisible.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { recalculPreventif, robotsDe, type EtatRapportPreventif, type SaisieSuivi } from "./traite";

type Client = SupabaseClient<Database>;
export type ResultatSuivi = { ok: true } | { ok: false; erreur: string };

const STATIONS = ["Station de traite", "Robot de traite"];

/** Colonnes à écrire sur la ferme et ses stations : une clé absente n'est pas touchée. */
export function colonnesSuivi(suivi: SaisieSuivi & { notesEntretien?: string | undefined }) {
  return {
    ...(suivi.dernierEntretien !== undefined ? { last_maintenance_date: suivi.dernierEntretien } : {}),
    ...(suivi.prochainEntretien !== undefined ? { next_maintenance_date: suivi.prochainEntretien } : {}),
    ...(suivi.dernierKit !== undefined ? { last_kit_number: suivi.dernierKit } : {}),
    ...(suivi.prochainKit !== undefined ? { next_kit_number: suivi.prochainKit } : {}),
    ...(suivi.notesEntretien !== undefined ? { maintenance_notes: suivi.notesEntretien || null } : {}),
  };
}

/** Une clé absente n'est pas touchée. L'entretien est fait pour toute la ferme : ses stations suivent. */
export async function ecrireSuiviFerme(supabase: Client, fermeId: string, suivi: SaisieSuivi & { notesEntretien?: string | undefined }): Promise<ResultatSuivi> {
  const valeurs = colonnesSuivi(suivi);
  if (Object.keys(valeurs).length === 0) return { ok: true };

  const ferme = await supabase.from("fermes").update(valeurs).eq("id", fermeId).select("id").maybeSingle();
  if (ferme.error || !ferme.data) {
    if (ferme.error) console.error("ecrireSuiviFerme:", ferme.error.message);
    return { ok: false, erreur: ferme.error ? "L'échéance de la ferme n'a pas pu être enregistrée. Réessayez." : "Ferme introuvable dans votre concession." };
  }
  const robots = await supabase.from("equipements").update(valeurs).eq("ferme_id", fermeId).in("category", STATIONS).select("id");
  if (robots.error) {
    console.error("ecrireSuiviFerme:", robots.error.message);
    return { ok: false, erreur: "La ferme est à jour, mais pas la fiche de ses robots. Réessayez." };
  }
  return { ok: true };
}

export type Recalcul = { fermeId: string; /** Robots du rapport, avant et après correction. */ robots: string[]; avant: EtatRapportPreventif; apres: EtatRapportPreventif | null };
export type SuiviCalcule = { suivi: SaisieSuivi | null; /** Valeurs de la ferme sur lesquelles le calcul repose. */ ferme: { last_maintenance_date: string | null; last_kit_number: number | null } | null };

/**
 * Calcule, sans rien écrire, l'échéance de la ferme après la correction (`apres`) ou la suppression (`apres` null)
 * d'un rapport. `corrige` : la correction n'est pas encore en base, le rapport est pris avec ses nouvelles valeurs.
 * null : la base n'a pas pu être lue.
 */
export async function calculerSuiviPreventif(supabase: Client, { fermeId, robots, avant, apres }: Recalcul, corrige?: { id: string; robots: string[] }): Promise<SuiviCalcule | null> {
  const rien: SuiviCalcule = { suivi: null, ferme: null };
  if (avant.type !== "preventif" && apres?.type !== "preventif") return rien;
  const [ferme, parc] = await Promise.all([
    supabase.from("fermes").select("last_maintenance_date, last_kit_number").eq("id", fermeId).maybeSingle(),
    supabase.from("equipements").select("id").eq("ferme_id", fermeId).in("category", STATIONS),
  ]);
  if (ferme.error || !ferme.data || parc.error) return null;
  const stations = parc.data.map((e) => e.id);
  // Comme à la saisie : seul un préventif fait sur une station de traite pilote l'échéance de la ferme.
  if (!robots.some((id) => stations.includes(id))) return rien;
  const liste = stations.join(",");
  const restants = await supabase
    .from("interventions")
    .select("id, date, preventive_visit_number, equipement_id, equipement_ids")
    .eq("type", "preventif")
    .or(`equipement_id.in.(${liste}),equipement_ids.ov.{${liste}}`)
    .order("date", { ascending: false })
    .limit(100);
  if (restants.error) return null;
  const surStation = (ids: string[]) => ids.some((id) => stations.includes(id));
  const autres = restants.data
    .filter((i) => i.id !== corrige?.id && surStation(robotsDe({ equipementId: i.equipement_id, equipementIds: i.equipement_ids ?? [] })))
    .map((i) => ({ date: i.date, kit: i.preventive_visit_number }));
  if (corrige && apres?.type === "preventif" && surStation(corrige.robots)) autres.push({ date: apres.date, kit: apres.kit });
  return { suivi: recalculPreventif({ dernierEntretien: ferme.data.last_maintenance_date, dernierKit: ferme.data.last_kit_number }, avant, apres, autres), ferme: ferme.data };
}

/**
 * Recalcule et écrit l'échéance de la ferme à partir des préventifs encore en base, après la correction ou la
 * suppression d'un rapport déjà enregistrée. Faux : le recalcul n'a pas pu être fait.
 */
export async function recalculerPreventifFerme(supabase: Client, recalcul: Recalcul): Promise<boolean> {
  const calcul = await calculerSuiviPreventif(supabase, recalcul);
  if (!calcul) return false;
  return calcul.suivi === null || (await ecrireSuiviFerme(supabase, recalcul.fermeId, calcul.suivi)).ok;
}
