import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  accesFile,
  lireFile,
  preparationFile,
  mettreEnFile,
  controlerFile,
} from "./indexation-file.server";
import { BaseIndexAbsente } from "./indexation.server";
import { demarrerIndexation } from "./indexation-demarrage.server";
const cles = z.array(z.string().min(1).max(1024)).min(1).max(2000);
function erreur(e: unknown) {
  return e instanceof BaseIndexAbsente
    ? "Exécutez le nouveau script SQL de la file d’indexation dans Supabase."
    : e instanceof Error
      ? e.message
      : "Traitement indisponible.";
}
export const suivreFile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const a = await accesFile(context.supabase, context.userId);
      return { ok: true as const, ...(await lireFile(a.concessionId)) };
    } catch (e) {
      return { ok: false as const, erreur: erreur(e) };
    }
  });
export const preparerFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cles }).parse(d))
  .handler(async ({ data, context }) => {
    try {
      const a = await accesFile(context.supabase, context.userId);
      return { ok: true as const, fichiers: await preparationFile(a.concessionId, data.cles) };
    } catch (e) {
      return { ok: false as const, erreur: erreur(e) };
    }
  });
export const lancerFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        demandes: z
          .array(
            z.object({
              cle: z.string().min(1).max(1024),
              selectionne: z.boolean(),
              forcer: z.boolean(),
            }),
          )
          .min(1)
          .max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    try {
      const a = await accesFile(context.supabase, context.userId);
      const revision = await mettreEnFile(a.concessionId, data.demandes);
      await demarrerIndexation(a.concessionId, revision);
      return { ok: true as const };
    } catch (e) {
      return { ok: false as const, erreur: erreur(e) };
    }
  });
export const piloterFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ action: z.enum(["pause", "reprendre", "erreurs"]) }).parse(d))
  .handler(async ({ data, context }) => {
    try {
      const a = await accesFile(context.supabase, context.userId);
      const revision = await controlerFile(a.concessionId, data.action);
      if (data.action !== "pause") await demarrerIndexation(a.concessionId, revision);
      return { ok: true as const };
    } catch (e) {
      return { ok: false as const, erreur: erreur(e) };
    }
  });
