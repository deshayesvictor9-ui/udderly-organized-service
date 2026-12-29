import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";

/** Le navigateur ne peut pas choisir l'identifiant d'un rappel : le serveur assure la déduplication. */
export const epinglerRappelSecondaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ interventionId: z.string().uuid(), equipementId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    const [acces, admin] = await Promise.all([accesAFaire(context.supabase), context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" })]);
    if (!acces?.ecriture) return { ok: false };
    const rapport = await context.supabase.from("interventions").select("id, concession_id, tech_id, equipement_id, equipement_ids, ferme_id").eq("id", data.interventionId).maybeSingle();
    const i = rapport.data;
    if (rapport.error || !i || i.concession_id !== acces.concessionId || (i.tech_id !== context.userId && (admin.error || admin.data !== true))) return { ok: false };
    if (!i.equipement_id || i.equipement_id === data.equipementId || !i.equipement_ids?.includes(data.equipementId)) return { ok: false };
    const robot = await context.supabase.from("equipements").select("id, ferme_id, concession_id").eq("id", data.equipementId).maybeSingle();
    if (robot.error || !robot.data || robot.data.concession_id !== i.concession_id || robot.data.ferme_id !== i.ferme_id) return { ok: false };
    // Le texte et l'auteur viennent exclusivement du rappel d'origine, pas du navigateur.
    const origine = await context.supabase.from("equipment_followups").select("description, created_by_name").eq("source_intervention_id", i.id).eq("equipement_id", i.equipement_id).limit(1).maybeSingle();
    if (origine.error || !origine.data) return { ok: false };
    const empreinte = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rappel:${i.id}:${data.equipementId}`)));
    const hex = Array.from(empreinte.slice(0, 16), b => b.toString(16).padStart(2, "0")).join("");
    const id = `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20)}`;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ecrit = await supabaseAdmin.from("equipment_followups").upsert({ id, concession_id: i.concession_id, equipement_id: data.equipementId, source_intervention_id: i.id, description: origine.data.description, created_by_name: origine.data.created_by_name }, { onConflict: "id", ignoreDuplicates: true });
    return { ok: !ecrit.error };
  });
