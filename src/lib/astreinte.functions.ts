import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Le secrétariat peut seulement marquer comme envoyées les lignes qu'il est autorisé à lire. */
export const marquerFeuilleEnvoyee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(5000) }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.ids.length === 0) return;
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "secretaire" });
    if (role.error || role.data !== true) throw new Error("Action réservée au secrétariat.");
    const profil = await context.supabase.from("profiles").select("concession_id").eq("id", context.userId).single();
    if (profil.error) throw new Error("Concession introuvable.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const resultat = await supabaseAdmin.from("on_call_entries").update({ sent_to_secretary: true }).in("id", data.ids).eq("concession_id", profil.data.concession_id).select("id");
    if (resultat.error || resultat.data.length !== new Set(data.ids).size) throw new Error("Certaines lignes sont introuvables.");
  });

/** Correction atomique des horaires, autorisée seulement au créateur de l'intervention ou à l'admin. */
export const corrigerHoraires = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    id: z.string().uuid(), astreinte: z.boolean(),
    debut: z.string().regex(/^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/),
    fin: z.string().regex(/^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/),
    motif: z.string().max(500),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const intervention = await context.supabase.from("interventions").select("id,tech_id,date,duration_minutes").eq("id",data.id).single();
    if (intervention.error) throw new Error("Intervention introuvable.");
    const admin = await context.supabase.rpc("has_role",{ _user_id:context.userId, _role:"admin" });
    if (intervention.data.tech_id !== context.userId && (admin.error || admin.data !== true)) throw new Error("Modification non autorisée.");
    const { segmentsAstreinte } = await import("./traite");
    const entries = data.astreinte ? segmentsAstreinte(intervention.data.date,data.debut,data.fin,intervention.data.duration_minutes).map(s=>({entry_date:s.date,start_time:s.debut,end_time:s.fin,duration_minutes:s.minutes,period_type:s.periode})) : [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const resultat = await supabaseAdmin.rpc("corriger_horaires_intervention", {p_actor:context.userId,p_id:data.id,p_is_on_call:data.astreinte,p_start_time:data.debut,p_end_time:data.fin,p_reason:data.motif,p_entries:entries});
    if (resultat.error) throw new Error("Correction des horaires impossible.");
  });
