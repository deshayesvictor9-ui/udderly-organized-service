import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesDocuments } from "./documents.server";
import { CLE_MAX } from "./documents-regles";
import { BaseIndexAbsente, fichiersIndexes, indexerPdf, type FichierIndexe, type ResultatIndexation } from "./indexation.server";

export type { FichierIndexe, ResultatIndexation };
export type EtatIndexation = { etat: "ok"; fichiers: FichierIndexe[] } | { etat: "base-absente" } | { etat: "erreur" };

export const etatIndexation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatIndexation> => {
    try {
      const acces = await accesDocuments(context.supabase, context.userId);
      if (!acces?.admin) return { etat: "erreur" };
      return { etat: "ok", fichiers: await fichiersIndexes(context.supabase) };
    } catch (e) {
      return { etat: e instanceof BaseIndexAbsente ? "base-absente" : "erreur" };
    }
  });

export const indexerDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cle: z.string().min(1).max(CLE_MAX), page: z.number().int().min(1).max(100_000), forcer: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatIndexation> => {
    try {
      return await indexerPdf(context.supabase, context.userId, data, process.env["GEMINI_API_KEY"]);
    } catch (e) {
      if (e instanceof BaseIndexAbsente) return { ok: false, erreur: "Le script SQL de l'assistant doit d'abord être exécuté dans Supabase." };
      console.error("indexation:", e instanceof Error ? e.message : e);
      return { ok: false, erreur: "L'indexation a échoué. Réessayez." };
    }
  });
