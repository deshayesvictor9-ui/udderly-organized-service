import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { poserDetailsPieces, type ResultatGarantie } from "./interventions.server";

export type { ResultatGarantie } from "./interventions.server";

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
  .handler(async ({ data, context }): Promise<ResultatGarantie> => poserDetailsPieces(context.supabase, context.userId, data));
