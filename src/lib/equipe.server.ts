import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { messageErreurCompte, type Role } from "./traite";

export type Resultat = { ok: true } | { ok: false; erreur: string };

export type NouveauCompte = { concessionId: string; nomComplet: string; email: string; motDePasse: string; role: Role };

/**
 * Crée un compte utilisable tout de suite et le rattache à la concession donnée (client admin obligatoire).
 * L'inscription automatique range d'abord tout nouveau compte dans une concession vide : le compte est donc
 * rattaché ici, explicitement, puis la concession vide est supprimée. Si le rattachement échoue, le compte est annulé.
 */
export async function creerCompteRattache(supabaseAdmin: SupabaseClient<Database>, compte: NouveauCompte): Promise<Resultat> {
  const { concessionId } = compte;
  const cree = await supabaseAdmin.auth.admin.createUser({
    email: compte.email,
    password: compte.motDePasse,
    email_confirm: true,
    user_metadata: { full_name: compte.nomComplet },
    // Jamais dans user_metadata : l'utilisateur peut la modifier lui-même.
    app_metadata: { concession_id: concessionId, role: compte.role },
  });
  if (cree.error || !cree.data.user) {
    console.error("creerCompteRattache: création refusée:", cree.error?.message);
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
    if (suppression.error) console.error("creerCompteRattache: concession vide non supprimée:", suppression.error.message);
  };

  const avant = await supabaseAdmin.from("profiles").select("concession_id").eq("id", id).maybeSingle();
  const ancienne = avant.data?.concession_id;
  const profil = await supabaseAdmin.from("profiles").upsert({ id, concession_id: concessionId, full_name: compte.nomComplet }, { onConflict: "id" });
  const role = profil.error ? null : await supabaseAdmin.from("user_roles").upsert({ user_id: id, role: compte.role as "tech" }, { onConflict: "user_id" });
  const verif = role && !role.error ? await supabaseAdmin.from("profiles").select("concession_id").eq("id", id).maybeSingle() : null;

  if (verif?.data?.concession_id !== concessionId) {
    const cause = avant.error?.message ?? profil.error?.message ?? role?.error?.message ?? verif?.error?.message ?? "profil introuvable après création";
    console.error("creerCompteRattache: rattachement impossible, compte annulé:", cause);
    await supabaseAdmin.auth.admin.deleteUser(id);
    await supprimerConcessionVide(ancienne);
    return { ok: false, erreur: `Le compte n'a pas pu être rattaché à la concession, il a été annulé. Détail : ${cause}` };
  }
  await supprimerConcessionVide(ancienne);
  return { ok: true };
}

/** Rétablit le même compte ; si Auth échoue, l'accès aux données reste bloqué. */
export async function reactiverCompte(admin: SupabaseClient<Database>, id: string, concessionId: string): Promise<Resultat> {
  const { compteProtege } = await import("./equipe-securite.server");
  if (await compteProtege(admin, id)) return { ok: false, erreur: "Compte Super-Admin protégé." };
  const avant = await admin.from("profiles").select("id, actif").eq("id", id).eq("concession_id", concessionId).maybeSingle();
  if (avant.error || !avant.data) return { ok: false, erreur: "Membre introuvable dans votre concession." };
  const auth = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
  if (auth.error) return { ok: false, erreur: "Connexion non réactivée. Réessayez." };
  const maj = await admin.from("profiles").update({ actif: true }).eq("id", id).eq("concession_id", concessionId).select("id");
  if (maj.error || maj.data?.length !== 1) {
    if (!avant.data.actif) await admin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    return { ok: false, erreur: "Accès aux données non réactivé. Réessayez." };
  }
  return { ok: true };
}
