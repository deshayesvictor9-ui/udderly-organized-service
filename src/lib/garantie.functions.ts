import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ResultatGarantie = { ok: true } | { ok: false; erreur: string };

/**
 * Complète les pièces d'une intervention qui vient d'être enregistrée : "Garantie (à conserver)", robot de la pièce,
 * et garantie automatique « pièce de moins d'un an » avec la date de la pose précédente.
 * L'enregistrement de l'intervention ne transmet pas ces champs à la base : ils sont posés ici, juste après,
 * et l'envoi peut être rejoué sans risque (les mêmes valeurs sont reposées).
 */
export const marquerPiecesGarantie = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        interventionId: z.string().uuid(),
        pieces: z
          .array(
            z.object({
              reference: z.string().trim().min(1).max(200),
              quantite: z.number().int().min(1).max(100000),
              /** Absent : la pièce est marquée sous garantie (appel historique de « Marquer fait »). */
              sousGarantie: z.boolean().default(true),
              /** Robot de la pièce ; null ou absent : non précisé / hors robot. */
              equipementId: z.string().uuid().nullable().default(null),
              garantieAuto: z.boolean().default(false),
              posePrecedente: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
            }),
          )
          .min(1)
          .max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatGarantie> => {
    // Lectures avec les droits de l'appelant : une intervention d'une autre concession est invisible.
    const intervention = await context.supabase.from("interventions").select("id,tech_id,equipement_id,equipement_ids").eq("id", data.interventionId).maybeSingle();
    if (intervention.error || !intervention.data) return { ok: false, erreur: "Intervention introuvable." };
    if (intervention.data.tech_id !== context.userId) {
      const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      if (admin.error || admin.data !== true) return { ok: false, erreur: "Seul l'auteur de l'intervention peut marquer ses pièces sous garantie." };
    }
    const lignes = await context.supabase.from("intervention_parts").select("id,part_ref,quantity").eq("intervention_id", data.interventionId);
    if (lignes.error) return { ok: false, erreur: "Les pièces de l'intervention n'ont pas pu être lues." };

    // Une pièce ne peut être rattachée qu'à un robot de cette intervention.
    const robots = new Set([...(intervention.data.equipement_id ? [intervention.data.equipement_id] : []), ...(intervention.data.equipement_ids ?? [])]);
    // Chaque pièce est rapprochée d'une ligne enregistrée (même référence, même quantité), une seule fois ;
    // les lignes qui reçoivent les mêmes valeurs sont écrites ensemble.
    const libres = [...lignes.data];
    const lots = new Map<string, { valeurs: { under_warranty: boolean; equipement_id: string | null; is_warranty_auto: boolean; warranty_previous_date: string | null }; ids: string[] }>();
    for (const p of data.pieces) {
      const rang = libres.findIndex((l) => l.part_ref === p.reference && l.quantity === p.quantite);
      const trouvee = rang >= 0 ? libres.splice(rang, 1)[0] : undefined;
      if (!trouvee) continue;
      const auto = p.garantieAuto && p.sousGarantie;
      const valeurs = {
        under_warranty: p.sousGarantie,
        equipement_id: p.equipementId && robots.has(p.equipementId) ? p.equipementId : null,
        is_warranty_auto: auto,
        warranty_previous_date: auto ? p.posePrecedente : null,
      };
      const cle = JSON.stringify(valeurs);
      const lot = lots.get(cle) ?? { valeurs, ids: [] };
      lot.ids.push(trouvee.id);
      lots.set(cle, lot);
    }
    if (lots.size === 0) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (const lot of lots.values()) {
      const maj = await supabaseAdmin.from("intervention_parts").update(lot.valeurs).in("id", lot.ids).eq("intervention_id", data.interventionId);
      if (maj.error) {
        console.error("marquerPiecesGarantie:", maj.error.message);
        return { ok: false, erreur: "Le robot et la mention « Garantie » n'ont pas pu être enregistrés sur les pièces." };
      }
    }
    return { ok: true };
  });
