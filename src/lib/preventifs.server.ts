// Suivi préventif d'une ferme : écriture sur la ferme et ses stations, et recalcul après correction ou suppression
// d'un rapport. Tout passe par le client de l'appelant : une autre concession reste invisible.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { recalculPreventif, robotsDe, type EtatRapportPreventif, type SaisieSuivi } from "./traite";

type Client = SupabaseClient<Database>;
export type ResultatSuivi = { ok: true } | { ok: false; erreur: string };

const STATIONS = ["Station de traite", "Robot de traite"];

/** Une clé absente n'est pas touchée. L'entretien est fait pour toute la ferme : ses stations suivent. */
export async function ecrireSuiviFerme(supabase: Client, fermeId: string, suivi: SaisieSuivi & { notesEntretien?: string | undefined }): Promise<ResultatSuivi> {
  const valeurs = {
    ...(suivi.dernierEntretien !== undefined ? { last_maintenance_date: suivi.dernierEntretien } : {}),
    ...(suivi.prochainEntretien !== undefined ? { next_maintenance_date: suivi.prochainEntretien } : {}),
    ...(suivi.dernierKit !== undefined ? { last_kit_number: suivi.dernierKit } : {}),
    ...(suivi.prochainKit !== undefined ? { next_kit_number: suivi.prochainKit } : {}),
    ...(suivi.notesEntretien !== undefined ? { maintenance_notes: suivi.notesEntretien || null } : {}),
  };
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

/**
 * Recalcule l'échéance de la ferme à partir des préventifs encore en base, après la correction (`apres`) ou la
 * suppression (`apres` null) d'un rapport. Faux : le recalcul n'a pas pu être fait.
 */
export async function recalculerPreventifFerme(
  supabase: Client,
  { fermeId, robots, avant, apres }: { fermeId: string; /** Robots du rapport, avant et après correction. */ robots: string[]; avant: EtatRapportPreventif; apres: EtatRapportPreventif | null },
): Promise<boolean> {
  if (avant.type !== "preventif" && apres?.type !== "preventif") return true;
  const [ferme, parc] = await Promise.all([
    supabase.from("fermes").select("last_maintenance_date, last_kit_number").eq("id", fermeId).maybeSingle(),
    supabase.from("equipements").select("id").eq("ferme_id", fermeId).in("category", STATIONS),
  ]);
  if (ferme.error || !ferme.data || parc.error) return false;
  const stations = parc.data.map((e) => e.id);
  // Comme à la saisie : seul un préventif fait sur une station de traite pilote l'échéance de la ferme.
  if (!robots.some((id) => stations.includes(id))) return true;
  const liste = stations.join(",");
  const restants = await supabase
    .from("interventions")
    .select("date, preventive_visit_number, equipement_id, equipement_ids")
    .eq("type", "preventif")
    .or(`equipement_id.in.(${liste}),equipement_ids.ov.{${liste}}`)
    .order("date", { ascending: false })
    .limit(100);
  if (restants.error) return false;
  const suivi = recalculPreventif(
    { dernierEntretien: ferme.data.last_maintenance_date, dernierKit: ferme.data.last_kit_number },
    avant,
    apres,
    restants.data.filter((i) => robotsDe({ equipementId: i.equipement_id, equipementIds: i.equipement_ids ?? [] }).some((id) => stations.includes(id))).map((i) => ({ date: i.date, kit: i.preventive_visit_number })),
  );
  return suivi === null || (await ecrireSuiviFerme(supabase, fermeId, suivi)).ok;
}
