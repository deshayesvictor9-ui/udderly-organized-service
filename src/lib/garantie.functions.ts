import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ResultatGarantie = { ok: true } | { ok: false; erreur: string };

/**
 * Marque "Garantie (à conserver)" sur les pièces d'une intervention qui vient d'être enregistrée.
 * L'enregistrement de l'intervention ne transmet pas encore cette coche à la base : elle est posée ici, juste après,
 * et l'envoi peut être rejoué sans risque (les pièces déjà marquées le restent).
 */
export const marquerPiecesGarantie = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        interventionId: z.string().uuid(),
        pieces: z.array(z.object({ reference: z.string().trim().min(1).max(200), quantite: z.number().int().min(1).max(100000) })).min(1).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatGarantie> => {
    // Lectures avec les droits de l'appelant : une intervention d'une autre concession est invisible.
    const intervention = await context.supabase.from("interventions").select("id,tech_id").eq("id", data.interventionId).maybeSingle();
    if (intervention.error || !intervention.data) return { ok: false, erreur: "Intervention introuvable." };
    if (intervention.data.tech_id !== context.userId) {
      const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      if (admin.error || admin.data !== true) return { ok: false, erreur: "Seul l'auteur de l'intervention peut marquer ses pièces sous garantie." };
    }
    const lignes = await context.supabase.from("intervention_parts").select("id,part_ref,quantity").eq("intervention_id", data.interventionId);
    if (lignes.error) return { ok: false, erreur: "Les pièces de l'intervention n'ont pas pu être lues." };

    // Chaque pièce cochée est rapprochée d'une ligne enregistrée (même référence, même quantité), une seule fois.
    const libres = [...lignes.data];
    const ids: string[] = [];
    for (const p of data.pieces) {
      const rang = libres.findIndex((l) => l.part_ref === p.reference && l.quantity === p.quantite);
      const trouvee = rang >= 0 ? libres.splice(rang, 1)[0] : undefined;
      if (trouvee) ids.push(trouvee.id);
    }
    if (ids.length === 0) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const maj = await supabaseAdmin.from("intervention_parts").update({ under_warranty: true }).in("id", ids).eq("intervention_id", data.interventionId);
    if (maj.error) {
      console.error("marquerPiecesGarantie:", maj.error.message);
      return { ok: false, erreur: "La mention « Garantie » n'a pas pu être enregistrée sur les pièces." };
    }
    return { ok: true };
  });
