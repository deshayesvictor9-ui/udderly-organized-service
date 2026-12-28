import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesDocuments } from "./documents.server";
import {
  BaseIndexAbsente,
  fichiersIndexes,
  type FichierIndexe,
  type ResultatIndexation,
} from "./indexation.server";

export type { FichierIndexe, ResultatIndexation };
export type EtatIndexation =
  { etat: "ok"; fichiers: FichierIndexe[] } | { etat: "base-absente" } | { etat: "erreur" };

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
