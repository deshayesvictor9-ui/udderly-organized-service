import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COMMENTAIRE_MAX, mesAvis, tousLesAvis, voter, type AvisRecu, type MonAvis } from "./avis-ia.server";

export type { AvisRecu, MonAvis };

export const voterReponseIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ messageId: z.string().uuid(), vote: z.union([z.literal(1), z.literal(-1)]), commentaire: z.string().max(COMMENTAIRE_MAX).default("") }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; erreur: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      return await voter(context.supabase, supabaseAdmin, context.userId, data);
    } catch (e) {
      console.error("voterReponseIa:", e instanceof Error ? e.message : e);
      return { ok: false, erreur: "Votre avis n'a pas pu être enregistré. Réessayez." };
    }
  });

export const lireMesAvisIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ messageIds: z.array(z.string().uuid()).max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<MonAvis[]> => mesAvis(context.supabase, context.userId, data.messageIds));

export const listerAvisIa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; avis: AvisRecu[] } | { ok: false; erreur: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return tousLesAvis(context.supabase, supabaseAdmin);
  });
