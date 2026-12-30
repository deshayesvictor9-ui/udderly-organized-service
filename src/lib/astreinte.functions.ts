import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { lignesFeuilleAstreinte, lireEtatAcces, separerTrajet, separerPresenceClient, motifAvecTrajet } from "./traite";

/** Comme les autres écritures : jamais depuis une concession suspendue, ni par le Super-Admin qui consulte une concession cliente. */
async function exigerEcriture(supabase: SupabaseClient<Database>): Promise<void> {
  const acces = await supabase.rpc("etat_acces");
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (!etat || etat.suspendue) throw new Error("Accès impossible pour ce compte.");
  if (etat.inspection) throw new Error("Mode Super-Admin : l'astreinte se modifie depuis un compte de la concession.");
}

/** Le secrétariat peut seulement marquer comme envoyées les lignes qu'il est autorisé à lire. */
export const marquerFeuilleEnvoyee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(5000) }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.ids.length === 0) return;
    await exigerEcriture(context.supabase);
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
    motif: z.string().transform((texte) => texte.slice(0, 500)),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await exigerEcriture(context.supabase);
    const intervention = await context.supabase.from("interventions").select("id,tech_id,concession_id,equipement_id,ferme_id,date,duration_minutes,processed_erp,is_on_call,start_time,end_time,problem_description,work_done").eq("id",data.id).single();
    if (intervention.error) throw new Error("Intervention introuvable.");
    const admin = await context.supabase.rpc("has_role",{ _user_id:context.userId, _role:"admin" });
    if (intervention.data.tech_id !== context.userId && (admin.error || admin.data !== true)) throw new Error("Modification non autorisée.");
    const { invaliderBrouillon } = await import("./interventions.server");
    await invaliderBrouillon(context.supabase, data.id);
    const trajet = data.astreinte ? separerTrajet(separerPresenceClient(intervention.data.problem_description).texte).trajetMinutes || separerTrajet(separerPresenceClient(intervention.data.work_done).texte).trajetMinutes : 0;
    const entries = data.astreinte ? lignesFeuilleAstreinte(intervention.data.date, data.debut, data.fin, intervention.data.duration_minutes, trajet) : [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const resultat = await supabaseAdmin.rpc("corriger_horaires_intervention", {p_actor:context.userId,p_id:data.id,p_is_on_call:data.astreinte,p_start_time:data.debut,p_end_time:data.fin,p_reason:motifAvecTrajet(data.motif, trajet),p_entries:entries});
    if (resultat.error) throw new Error("Correction des horaires impossible.");
    // Hors robot : la base ne retrouve pas la ferme par l'équipement, les nouvelles lignes reçoivent son nom ici aussi.
    const { equipement_id, ferme_id, concession_id } = intervention.data;
    // Déjà saisie dans Codial : un changement d'astreinte ou d'horaires la renvoie au secrétariat.
    const heure = (h: string | null) => (h ?? "").slice(0, 5);
    const aResaisir = intervention.data.processed_erp && (intervention.data.is_on_call !== data.astreinte || heure(intervention.data.start_time) !== data.debut || heure(intervention.data.end_time) !== data.fin);
    if (aResaisir) {
      const { remettreASaisir } = await import("./interventions.server");
      await remettreASaisir(supabaseAdmin, data.id, concession_id);
    }
    if (data.astreinte && !equipement_id && ferme_id) {
      const { nommerFermeAstreinte } = await import("./interventions.server");
      await nommerFermeAstreinte(supabaseAdmin, data.id, concession_id, ferme_id);
    }
    return { aResaisir };
  });
