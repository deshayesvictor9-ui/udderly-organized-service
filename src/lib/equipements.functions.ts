import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ResultatSuppression = { ok: true } | { ok: false; erreur: string };

/**
 * Supprime un équipement sans historique. La base efface en cascade les interventions d'un équipement supprimé :
 * la suppression est donc refusée dès qu'il porte une intervention, un rappel ou un contrôle, pour ne jamais perdre d'historique.
 */
export const supprimerEquipement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatSuppression> => {
    const [tech, admin] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "tech" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
    ]);
    if (tech.data !== true && admin.data !== true) return { ok: false, erreur: "Seuls les techniciens et les admins peuvent supprimer un équipement." };
    // Lecture avec les droits de l'appelant : un équipement d'une autre concession est invisible.
    const cible = await context.supabase.from("equipements").select("id,concession_id").eq("id", data.id).maybeSingle();
    if (cible.error || !cible.data) return { ok: false, erreur: "Équipement introuvable dans votre concession." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const compter = (table: "interventions" | "equipment_followups" | "optitraite_checks") =>
      supabaseAdmin.from(table).select("id", { count: "exact", head: true }).eq("equipement_id", data.id);
    const [interventions, rappels, controles] = await Promise.all([compter("interventions"), compter("equipment_followups"), compter("optitraite_checks")]);
    if (interventions.error || rappels.error || controles.error) return { ok: false, erreur: "L'historique de cet équipement n'a pas pu être vérifié. Réessayez." };
    const n = interventions.count ?? 0;
    if (n > 0) return { ok: false, erreur: `Cet équipement a ${n} intervention${n > 1 ? "s" : ""} dans son historique : il ne peut pas être supprimé.` };
    if ((rappels.count ?? 0) > 0 || (controles.count ?? 0) > 0) return { ok: false, erreur: "Cet équipement a des rappels ou des contrôles enregistrés : il ne peut pas être supprimé." };

    const suppression = await supabaseAdmin.from("equipements").delete().eq("id", data.id).eq("concession_id", cible.data.concession_id);
    if (suppression.error) {
      console.error("supprimerEquipement:", suppression.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    return { ok: true };
  });
