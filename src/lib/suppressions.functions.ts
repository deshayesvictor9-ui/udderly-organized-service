import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { recalculerPreventifFerme } from "./preventifs.server";
import { droitsDe, nettoyerControles, photosDesEquipements, retirerPhotos } from "./suppressions.server";
import { robotsDe } from "./traite";

export type ResultatSuppression = { ok: true; /** L'échéance préventive de la ferme n'a pas pu être recalculée. */ echeanceNonRecalculee?: boolean } | { ok: false; erreur: string };
const ECHEC = "La suppression a échoué. Réessayez.";

/** Suppression d'une intervention (pièces comprises), réservée à l'Admin et au Super-Admin. */
export const supprimerIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatSuppression> => {
    const droits = await droitsDe(context.supabase, context.userId);
    if (!droits.intervention) return { ok: false, erreur: "Seuls les admins peuvent supprimer une intervention." };
    // Lecture avec les droits de l'appelant : une intervention d'une autre concession est invisible.
    const cible = await context.supabase.from("interventions").select("id, concession_id, photo_urls, date, type, preventive_visit_number, equipement_id, equipement_ids, ferme_id").eq("id", data.id).maybeSingle();
    if (cible.error || !cible.data) return { ok: false, erreur: "Intervention introuvable dans votre concession." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const suppression = await supabaseAdmin.from("interventions").delete().eq("id", data.id).eq("concession_id", cible.data.concession_id);
    if (suppression.error) {
      console.error("supprimerIntervention:", suppression.error.message);
      return { ok: false, erreur: ECHEC };
    }
    await retirerPhotos(supabaseAdmin, cible.data.photo_urls ?? [], cible.data.concession_id);

    // Préventif supprimé : l'échéance de la ferme repart du dernier préventif encore en base.
    const avant = cible.data;
    if (avant.type !== "preventif") return { ok: true };
    const fermeId = avant.ferme_id ?? (avant.equipement_id ? ((await context.supabase.from("equipements").select("ferme_id").eq("id", avant.equipement_id).maybeSingle()).data?.ferme_id ?? null) : null);
    if (!fermeId) return { ok: true };
    const recalcule = await recalculerPreventifFerme(context.supabase, {
      fermeId,
      robots: robotsDe({ equipementId: avant.equipement_id, equipementIds: avant.equipement_ids ?? [] }),
      avant: { type: "preventif", date: avant.date, kit: avant.preventive_visit_number },
      apres: null,
    }).catch(() => false);
    return recalcule ? { ok: true } : { ok: true, echeanceNonRecalculee: true };
  });

/**
 * Suppression définitive d'une ferme, de ses équipements et de tout leur historique : Super-Admin uniquement,
 * et le nom exact de la ferme doit être retapé (revérifié ici).
 */
export const supprimerFerme = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), nom: z.string().max(300) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatSuppression> => {
    const droits = await droitsDe(context.supabase, context.userId);
    if (!droits.ferme) return { ok: false, erreur: "Seul le Super-Admin peut supprimer une ferme." };
    const cible = await context.supabase.from("fermes").select("id, concession_id, name").eq("id", data.id).maybeSingle();
    if (cible.error || !cible.data) return { ok: false, erreur: "Ferme introuvable dans votre concession." };
    if (data.nom.trim() !== cible.data.name.trim()) return { ok: false, erreur: "Le nom saisi ne correspond pas à celui de la ferme." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const concessionId = cible.data.concession_id;
    const eqs = await supabaseAdmin.from("equipements").select("id").eq("ferme_id", data.id).eq("concession_id", concessionId);
    if (eqs.error) return { ok: false, erreur: ECHEC };
    const photos = await photosDesEquipements(supabaseAdmin, eqs.data.map((e) => e.id), concessionId, data.id);

    const suppression = await supabaseAdmin.from("fermes").delete().eq("id", data.id).eq("concession_id", concessionId);
    if (suppression.error) {
      console.error("supprimerFerme:", suppression.error.message);
      return { ok: false, erreur: ECHEC };
    }
    await nettoyerControles(supabaseAdmin, { fermeId: data.id }, concessionId);
    await retirerPhotos(supabaseAdmin, photos, concessionId);
    return { ok: true };
  });
