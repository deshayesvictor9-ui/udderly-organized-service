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
    const photos = await photosDesEquipements(supabaseAdmin, [data.id], cible.data.concession_id);
    await nettoyerControles(supabaseAdmin, { equipementId: data.id }, cible.data.concession_id);
    const suppression = await supabaseAdmin.from("equipements").delete().eq("id", data.id).eq("concession_id", cible.data.concession_id);
    if (suppression.error) {
      console.error("supprimerEquipement:", suppression.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    await retirerPhotos(supabaseAdmin, photos, cible.data.concession_id);
    return { ok: true };
  });
