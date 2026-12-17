import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { messageErreurCompte } from "./traite";

const ROLES = z.enum(["tech", "secretaire", "admin"]);

const nouveauMembre = z.object({
  nomComplet: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  motDePasse: z.string().min(6).max(72),
  role: ROLES,
});

type Resultat = { ok: true } | { ok: false; erreur: string };
type Client = SupabaseClient<Database>;

/** Vérifie, avec les droits de l'appelant, qu'il est admin et renvoie sa concession. */
async function concessionAdmin(supabase: Client, userId: string, action: string): Promise<{ concessionId: string } | { erreur: string }> {
  const admin = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (admin.error || admin.data !== true) return { erreur: `Seul un admin peut ${action}.` };
  const profil = await supabase.from("profiles").select("concession_id").eq("id", userId).maybeSingle();
  if (profil.error || !profil.data) return { erreur: "Concession introuvable pour votre compte." };
  return { concessionId: profil.data.concession_id };
}

/**
 * Ajoute un membre à la concession de l'admin connecté. La concession vient du serveur, jamais du navigateur.
 * L'inscription automatique range d'abord tout nouveau compte dans une concession vide : le compte est donc
 * rattaché ici, explicitement, à la concession de l'admin, puis la concession vide est supprimée.
 */
export const ajouterMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nouveauMembre.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "ajouter des membres");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    const concessionId = appelant.concessionId;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cree = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.motDePasse,
      email_confirm: true,
      user_metadata: { full_name: data.nomComplet },
      // Jamais dans user_metadata : l'utilisateur peut la modifier lui-même.
      app_metadata: { concession_id: concessionId, role: data.role },
    });
    if (cree.error || !cree.data.user) {
      console.error("ajouterMembre: création refusée:", cree.error?.message);
      return { ok: false, erreur: messageErreurCompte(cree.error?.message) };
    }
    const id = cree.data.user.id;

    /** Supprime une concession créée à tort par l'inscription, seulement si elle est vraiment vide. */
    const supprimerConcessionVide = async (ancienne: string | undefined) => {
      if (!ancienne || ancienne === concessionId) return;
      const [membres, fermes] = await Promise.all([
        supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }).eq("concession_id", ancienne),
        supabaseAdmin.from("fermes").select("id", { count: "exact", head: true }).eq("concession_id", ancienne),
      ]);
      if (membres.error || fermes.error || membres.count !== 0 || fermes.count !== 0) return;
      const suppression = await supabaseAdmin.from("concessions").delete().eq("id", ancienne);
      if (suppression.error) console.error("ajouterMembre: concession vide non supprimée:", suppression.error.message);
    };

    const avant = await supabaseAdmin.from("profiles").select("concession_id").eq("id", id).maybeSingle();
    const ancienne = avant.data?.concession_id;
    const profil = await supabaseAdmin.from("profiles").upsert({ id, concession_id: concessionId, full_name: data.nomComplet }, { onConflict: "id" });
    const role = profil.error ? null : await supabaseAdmin.from("user_roles").upsert({ user_id: id, role: data.role }, { onConflict: "user_id" });
    const verif = role && !role.error ? await supabaseAdmin.from("profiles").select("concession_id").eq("id", id).maybeSingle() : null;

    if (verif?.data?.concession_id !== concessionId) {
      const cause = avant.error?.message ?? profil.error?.message ?? role?.error?.message ?? verif?.error?.message ?? "profil introuvable après création";
      console.error("ajouterMembre: rattachement impossible, compte annulé:", cause);
      await supabaseAdmin.auth.admin.deleteUser(id);
      await supprimerConcessionVide(ancienne);
      return { ok: false, erreur: `Le compte n'a pas pu être rattaché à votre concession, il a été annulé. Détail : ${cause}` };
    }
    await supprimerConcessionVide(ancienne);
    return { ok: true };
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
