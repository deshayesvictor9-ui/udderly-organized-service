import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Le secrétariat peut seulement marquer comme envoyées les lignes qu'il est autorisé à lire. */
export const marquerFeuilleEnvoyee = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(5000) }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.ids.length === 0) return;
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "secretaire" });
    if (role.error || role.data !== true) throw new Error("Action réservée au secrétariat.");
    const profil = await context.supabase.from("profiles").select("concession_id").eq("id", context.userId).single();
    if (profil.error) throw new Error("Concession introuvable.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const resultat = await supabaseAdmin.from("on_call_entries").update({ sent_to_secretary: true }).in("id", data.ids).eq("concession_id", profil.data.concession_id).select("id");
    if (resultat.error || resultat.data.length !== new Set(data.ids).size) throw new Error("Certaines lignes sont introuvables.");
  });
