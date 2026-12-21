// Aides serveur des interventions (jamais importées par un composant).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Client = SupabaseClient<Database>;

/**
 * Intervention hors robot passée en astreinte : la base retrouve le nom de la ferme par l'équipement, absent ici.
 * Les lignes de la feuille d'astreinte restées sans nom reçoivent donc celui de la ferme de l'intervention.
 */
export async function nommerFermeAstreinte(admin: Client, interventionId: string, concessionId: string, fermeId: string): Promise<void> {
  const ferme = await admin.from("fermes").select("name").eq("id", fermeId).eq("concession_id", concessionId).maybeSingle();
  if (ferme.error || !ferme.data) return;
  const maj = await admin.from("on_call_entries").update({ ferme_name: ferme.data.name }).eq("intervention_id", interventionId).eq("concession_id", concessionId).eq("ferme_name", "");
  if (maj.error) console.error("nommerFermeAstreinte:", maj.error.message);
}
