import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { creerCompteRattache, type Resultat } from "./equipe.server";

const ROLES = z.enum(["tech", "secretaire", "admin"]);

const nouveauMembre = z.object({
  nomComplet: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  motDePasse: z.string().min(6).max(72),
  role: ROLES,
});

type Client = SupabaseClient<Database>;

/** Vérifie, avec les droits de l'appelant, qu'il est admin (ou Super-Admin, quel que soit son rôle de base) et renvoie sa concession. */
async function concessionAdmin(supabase: Client, userId: string, action: string): Promise<{ concessionId: string } | { erreur: string }> {
  const [admin, superAdmin] = await Promise.all([supabase.rpc("has_role", { _user_id: userId, _role: "admin" }), supabase.rpc("is_super_admin")]);
  if (admin.data !== true && superAdmin.data !== true) return { erreur: `Seul un admin peut ${action}.` };
  // Concession affichée par la base : celle du compte, ou celle que le Super-Admin consulte ; aucune si elle est suspendue.
  const concession = await supabase.rpc("current_concession_id");
  if (concession.error || !concession.data) return { erreur: "Concession introuvable pour votre compte." };
  return { concessionId: concession.data };
}

/**
 * Ajoute un membre à la concession de l'admin connecté. La concession vient du serveur, jamais du navigateur.
 * Le rattachement explicite à la concession est fait par creerCompteRattache.
 */
export const ajouterMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nouveauMembre.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "ajouter des membres");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return creerCompteRattache(supabaseAdmin, { ...data, concessionId: appelant.concessionId });
  });

const cible = z.object({ id: z.string().uuid() });

/** Vérifie que la cible est un autre membre de la concession de l'admin (lecture avec les droits de l'appelant). */
async function verifierCible(supabase: Client, userId: string, id: string, action: string): Promise<string | null> {
  const appelant = await concessionAdmin(supabase, userId, action);
  if ("erreur" in appelant) return appelant.erreur;
  if (id === userId) return "Vous ne pouvez pas modifier ni retirer votre propre compte admin.";
  // La lecture passe par les règles d'accès : un profil d'une autre concession est invisible.
  const membre = await supabase.from("profiles").select("concession_id").eq("id", id).maybeSingle();
  if (membre.error || membre.data?.concession_id !== appelant.concessionId) return "Ce membre ne fait pas partie de votre concession.";
  return null;
}

/** Change le rôle d'un autre membre de la concession. */
export const changerRoleMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.extend({ role: ROLES }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = await verifierCible(context.supabase, context.userId, data.id, "modifier les rôles");
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const maj = await supabaseAdmin.from("user_roles").upsert({ user_id: data.id, role: data.role }, { onConflict: "user_id" });
    if (maj.error) {
      console.error("changerRoleMembre:", maj.error.message);
      return { ok: false, erreur: `Le rôle n'a pas pu être modifié : ${maj.error.message}` };
    }
    return { ok: true };
  });

/** Retire un autre membre de l'équipe : son compte est supprimé, ses interventions restent (nom du technicien conservé). */
export const retirerMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = await verifierCible(context.supabase, context.userId, data.id, "retirer des membres");
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const suppression = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (suppression.error) {
      console.error("retirerMembre:", suppression.error.message);
      return { ok: false, erreur: `Le membre n'a pas pu être retiré : ${suppression.error.message}` };
    }
    return { ok: true };
  });
