import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const nouveauMembre = z.object({
  nomComplet: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  motDePasse: z.string().min(8).max(72),
  role: z.enum(["tech", "secretaire"]),
});

type Resultat = { ok: true } | { ok: false; erreur: string };

/** Ajoute un membre à la concession de l'admin connecté. La concession vient du serveur, jamais du navigateur. */
export const ajouterMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nouveauMembre.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (admin.error || admin.data !== true) return { ok: false, erreur: "Seul un admin peut ajouter des membres." };

    const profil = await context.supabase.from("profiles").select("concession_id").eq("id", context.userId).single();
    if (profil.error) return { ok: false, erreur: "Concession introuvable pour ce compte." };
    const concessionId = profil.data.concession_id;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cree = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.motDePasse,
      email_confirm: true,
      user_metadata: { full_name: data.nomComplet },
      // Lu par le déclencheur d'inscription : rattache le compte à cette concession au lieu d'en créer une.
      app_metadata: { concession_id: concessionId, role: data.role },
    });
    if (cree.error || !cree.data.user) {
      const deja = /already|registered|exists/i.test(cree.error?.message ?? "");
      if (!deja) console.error("ajouterMembre:", cree.error?.message);
      return { ok: false, erreur: deja ? "Un compte existe déjà avec cet e-mail." : "Le compte n'a pas pu être créé." };
    }

    // Garde-fou : le nouveau compte doit être dans la concession de l'admin, sinon on l'annule.
    const verif = await supabaseAdmin.from("profiles").select("concession_id").eq("id", cree.data.user.id).maybeSingle();
    if (verif.data?.concession_id !== concessionId) {
      await supabaseAdmin.auth.admin.deleteUser(cree.data.user.id);
      console.error("ajouterMembre: rattachement à la concession incorrect, compte annulé");
      return { ok: false, erreur: "Le compte n'a pas pu être rattaché à la concession." };
    }
    return { ok: true };
  });
