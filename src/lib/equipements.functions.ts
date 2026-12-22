import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { droitsDe, nettoyerControles, photosDesEquipements, retirerPhotos } from "./suppressions.server";
import { confirmationSuppression } from "./traite";

export type ResultatSuppression = { ok: true } | { ok: false; erreur: string };

/**
 * Supprime un équipement et, en cascade dans la base, ses interventions, rappels et contrôles : réservé à l'Admin
 * et au Super-Admin, et la confirmation saisie (nom exact ou « SUPPRIMER ») est revérifiée ici.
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
    if (!confirmationSuppression(data.confirmation, cible.data.name, true)) return { ok: false, erreur: "La confirmation saisie ne correspond pas." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Interventions sur plusieurs robots : elles restent, rattachées aux robots qui ne sont pas supprimés
    // (la base supprimerait sinon en cascade celles dont ce robot est le premier).
    const partagees = await supabaseAdmin.from("interventions").select("id, equipement_id, equipement_ids").eq("concession_id", cible.data.concession_id).overlaps("equipement_ids", [data.id]).limit(10000);
    if (partagees.error) {
      console.error("supprimerEquipement (interventions partagées):", partagees.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    for (const i of partagees.data) {
      const restants = (i.equipement_ids ?? []).filter((id) => id !== data.id);
      const premier = i.equipement_id === data.id ? restants[0] : i.equipement_id;
      if (!premier) continue;
      const detache = await supabaseAdmin.from("interventions").update({ equipement_id: premier, equipement_ids: restants.includes(premier) ? restants : [premier, ...restants] }).eq("id", i.id).eq("concession_id", cible.data.concession_id);
      if (detache.error) {
        console.error("supprimerEquipement (interventions partagées):", detache.error.message);
        return { ok: false, erreur: "La suppression a échoué. Réessayez." };
      }
    }
    const photos = await photosDesEquipements(supabaseAdmin, [data.id], cible.data.concession_id);
    const suppression = await supabaseAdmin.from("equipements").delete().eq("id", data.id).eq("concession_id", cible.data.concession_id);
    if (suppression.error) {
      console.error("supprimerEquipement:", suppression.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    await nettoyerControles(supabaseAdmin, { equipementId: data.id }, cible.data.concession_id);
    await retirerPhotos(supabaseAdmin, photos, cible.data.concession_id);
    return { ok: true };
  });
