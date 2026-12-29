// Compteurs journaliers tenus par la base (`quotas-dictee-mail.sql`), réservés au serveur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { jourParis } from "./assistant-regles";

export type Prise =
  | { ok: true; /** À appeler quand le service payant a échoué. */ rendre: () => Promise<void> }
  | { ok: false; /** Faux : le compteur n'a pas pu être lu. */ atteint: boolean };

// Script pas encore lancé : la fonction n'existe pas, et rien n'est bloqué.
const FONCTION_ABSENTE = ["PGRST202", "42883"];

/** Compte une unité avant l'appel payant ; la base compte de façon indivisible. */
export async function prendreUneUnite(consommer: string, rendre: string, cle: Record<string, string>, limite: number): Promise<Prise> {
  const jour = jourParis();
  try {
    // Ces fonctions ne figurent pas dans les types générés.
    const base = supabaseAdmin as unknown as SupabaseClient;
    const pris = await base.rpc(consommer, { ...cle, p_jour: jour, p_limite: limite });
    if (pris.error) {
      if (FONCTION_ABSENTE.includes(pris.error.code)) return { ok: true, rendre: async () => {} };
      console.error(`quota (${consommer}):`, pris.error.message);
      return { ok: false, atteint: false };
    }
    if (typeof pris.data !== "number") return { ok: false, atteint: true };
    return {
      ok: true,
      rendre: async () => {
        try {
          const r = await base.rpc(rendre, { ...cle, p_jour: jour });
          if (r.error) console.error(`quota (${rendre}):`, r.error.message);
        } catch (e) {
          console.error(`quota (${rendre}):`, e instanceof Error ? e.message : e);
        }
      },
    };
  } catch (e) {
    console.error(`quota (${consommer}):`, e instanceof Error ? e.message : e);
    return { ok: false, atteint: false };
  }
}
