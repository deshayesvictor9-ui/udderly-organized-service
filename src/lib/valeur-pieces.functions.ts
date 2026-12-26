import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { droitValeurPieces, lireTarifs } from "./valeur-pieces.server";

/** `tarifs` : [référence, prix € HT] du catalogue. Un compte sans le droit ne reçoit aucun tarif. */
export type TarifsPieces = { etat: "ok"; tarifs: [string, number][] } | { etat: "refuse" } | { etat: "indisponible" };

/** Tarifs servant à la valeur des pièces posées dans les Stats : administrateurs, Super-Admin et techniciens autorisés. */
export const chargerTarifsPieces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TarifsPieces> => {
    try {
      if (!(await droitValeurPieces(context.supabase, context.userId))) return { etat: "refuse" };
      return { etat: "ok", tarifs: await lireTarifs(context.supabase) };
    } catch (e) {
      console.error("valeur des pièces:", e instanceof Error ? e.message : e);
      return { etat: "indisponible" };
    }
  });
