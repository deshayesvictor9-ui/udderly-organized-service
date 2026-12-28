// Réglages de concession réservés au Super-Admin (`concession_options`) : e-mails aux clients et quota de l'IA.
// Les comptes ne peuvent que les lire ; les écrire passe par le serveur après vérification du Super-Admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { QUOTA_DEFAUT } from "./assistant-regles";

export type OptionsConcession = { envoiMail: boolean; quotaIa: number; /** Table créée par le script SQL. */ disponible: boolean };

const ABSENTE = ["42P01", "PGRST205"];
const table = () => (supabaseAdmin as unknown as SupabaseClient).from("concession_options");

/** Sans ligne : réglages d'origine. Une lecture en échec est une erreur, pour ne pas réactiver un envoi coupé. */
export async function optionsDe(concessionId: string): Promise<OptionsConcession> {
  const lu = await table().select("envoi_mail_client, quota_ia_jour").eq("concession_id", concessionId).maybeSingle();
  if (lu.error) {
    if (ABSENTE.includes(lu.error.code)) return { envoiMail: true, quotaIa: QUOTA_DEFAUT, disponible: false };
    console.error("options de concession:", lu.error.message);
    throw new Error("options_indisponibles");
  }
  const ligne = lu.data as { envoi_mail_client: boolean; quota_ia_jour: number } | null;
  return { envoiMail: ligne?.envoi_mail_client ?? true, quotaIa: ligne?.quota_ia_jour ?? QUOTA_DEFAUT, disponible: true };
}

export async function enregistrerOptions(concessionId: string, options: { envoiMail: boolean; quotaIa: number }): Promise<boolean> {
  const ecrit = await table().upsert({ concession_id: concessionId, envoi_mail_client: options.envoiMail, quota_ia_jour: options.quotaIa, updated_at: new Date().toISOString() }, { onConflict: "concession_id" });
  if (ecrit.error) console.error("options de concession (écriture):", ecrit.error.message);
  return !ecrit.error;
}
