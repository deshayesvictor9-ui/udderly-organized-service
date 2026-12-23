import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lireNavPreferences, type NavPreferences } from "./traite";

export type MenuServeur = { ok: true; prefs: NavPreferences | null } | { ok: false };
const liste = z.array(z.string().min(1).max(40)).max(40);

/** « Mes onglets & menu » du compte connecté, tel que gardé sur son profil. */
export const chargerMenu = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MenuServeur> => {
    const lu = await context.supabase.from("profiles").select("nav_preferences").eq("id", context.userId).maybeSingle();
    if (lu.error || !lu.data) return { ok: false };
    return { ok: true, prefs: lireNavPreferences(lu.data.nav_preferences) };
  });

/** Enregistre le menu du compte connecté, et seulement le sien (les comptes ne peuvent pas modifier `profiles` eux-mêmes). */
export const enregistrerMenu = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ prefs: z.object({ ordre: liste, masques: liste, actifs: liste }).nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const maj = await supabaseAdmin.from("profiles").update({ nav_preferences: data.prefs ?? {} }).eq("id", context.userId).select("id").maybeSingle();
    if (maj.error) console.error("enregistrerMenu:", maj.error.message);
    return { ok: !maj.error && Boolean(maj.data) };
  });
