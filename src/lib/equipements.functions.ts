import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { droitsDe, restaurer, type ResultatRestauration } from "./suppressions.server";
import { confirmationSuppression, estSupprime, SUFFIXE_SUPPRIME } from "./traite";

export type ResultatSuppression = { ok: true } | { ok: false; erreur: string };

/**
 * Retire un équipement du service : réservé à l'Admin et au Super-Admin, confirmation saisie (nom exact ou
 * « SUPPRIMER ») revérifiée ici. La fiche est gardée sous « Nom (supprimé) » et rien n'est effacé ni déplacé :
 * interventions, pièces et garanties restent sur ce robot, jamais sur un voisin.
 */
export const supprimerEquipement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), confirmation: z.string().max(300) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatSuppression> => {
    const droits = await droitsDe(context.supabase, context.userId);
    if (!droits.equipement) return { ok: false, erreur: "Seuls les admins peuvent supprimer un équipement." };
    // Lecture avec les droits de l'appelant : un équipement d'une autre concession est invisible.
    const cible = await context.supabase.from("equipements").select("id, concession_id, name").eq("id", data.id).maybeSingle();
    if (cible.error || !cible.data) return { ok: false, erreur: "Équipement introuvable dans votre concession." };
    if (estSupprime({ nom: cible.data.name })) return { ok: true };
    if (!confirmationSuppression(data.confirmation, cible.data.name, true)) return { ok: false, erreur: "La confirmation saisie ne correspond pas." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const retrait = await supabaseAdmin.from("equipements").update({ name: `${cible.data.name}${SUFFIXE_SUPPRIME}` }).eq("id", data.id).eq("concession_id", cible.data.concession_id);
    if (retrait.error) {
      console.error("supprimerEquipement:", retrait.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    return { ok: true };
  });

/** « Restaurer » un équipement supprimé par erreur (Admin / Super-Admin). */
export const restaurerEquipement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatRestauration> => restaurer(context.supabase, context.userId, data.id));
