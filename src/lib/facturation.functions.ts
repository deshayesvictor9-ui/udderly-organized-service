import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { prixDesPiecesAFacturer, referencesSousSeuil } from "./facturation.server";

/** Références dont le prix unitaire du catalogue est sous le seuil de franchise. Aucun prix n'est renvoyé. */
export const chargerPiecesSousSeuil = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ references: z.array(z.string().trim().min(1).max(200)).max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<string[]> => referencesSousSeuil(context.supabase, data.references));

/** Prix HT des pièces « À facturer » d'un rapport ; liste vide pour un compte sans le droit. */
export const chargerPrixAFacturer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ interventionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<[string, number][]> => prixDesPiecesAFacturer(context.supabase, context.userId, data.interventionId));
