import type { SupabaseClient } from '@supabase/supabase-js';

/** Fail closed: even another Super-Admin must not manage a protected account. */
export async function compteProtege(admin: SupabaseClient, id: string): Promise<boolean> {
  const r = await admin.from('super_admins').select('user_id').eq('user_id', id).maybeSingle();
  if (r.error) throw new Error('Vérification du compte protégé impossible.');
  return r.data !== null;
}

/** Persistent access revocation first; banning login must never delete history. */
export async function desactiverCompte(admin: SupabaseClient, id: string, acteur: string, remplacantId: string | null = null): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (await compteProtege(admin, id)) return { ok: false, erreur: 'Compte Super-Admin protégé.' };
  const r = await admin.rpc('desactiver_membre_remplace', { p_id: id, p_actor: acteur, p_remplacant: remplacantId });
  if (r.error) return { ok: false, erreur: r.error.message?.includes('REMPLACANT_REQUIS') ? 'Ce technicien est de garde ou programmé. Désignez un remplaçant actif avec un numéro valide avant de le désactiver.' : 'Désactivation non effectuée : exécutez le script de sécurité Supabase corrigé puis réessayez.' };
  const ban = await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' });
  if (ban.error) return { ok: false, erreur: 'Accès aux données désactivé, mais blocage de connexion non confirmé. Réessayez.' };
  return { ok: true };
}

/** Ce qu'une suppression définitive touche : les interventions restent avec le nom, le reste est effacé. */
export type BilanCompte = { interventions: number; astreintes: number; messages: number; stock: number };

export async function bilanCompte(admin: SupabaseClient, id: string): Promise<BilanCompte> {
  const compter = async (table: string, colonne: string) => {
    const r = await admin.from(table).select('id', { count: 'exact', head: true }).eq(colonne, id);
    if (r.error) throw new Error('Bilan du compte impossible.');
    return r.count ?? 0;
  };
  const [interventions, astreintes, envoyes, support, camion, commandes] = await Promise.all([
    compter('interventions', 'tech_id'),
    compter('on_call_entries', 'tech_id'),
    compter('chat_messages', 'sender_id'),
    compter('support_messages', 'sender_id'),
    compter('technician_van_stock', 'user_id'),
    compter('technician_pending_orders', 'user_id'),
  ]);
  return { interventions, astreintes, messages: envoyes + support, stock: camion + commandes };
}

/**
 * Efface le compte pour de bon. Réservé aux comptes déjà désactivés : leurs gardes d'astreinte ont alors été
 * confiées à un remplaçant.
 */
export async function supprimerCompteDefinitivement(admin: SupabaseClient, id: string, acteur: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (id === acteur) return { ok: false, erreur: 'Vous ne pouvez pas supprimer votre propre compte.' };
  if (await compteProtege(admin, id)) return { ok: false, erreur: 'Compte Super-Admin protégé.' };
  const profil = await admin.from('profiles').select('actif').eq('id', id).maybeSingle();
  if (profil.error) return { ok: false, erreur: 'Compte illisible. Réessayez.' };
  if (profil.data?.actif !== false) return { ok: false, erreur: "Désactivez d'abord ce compte, puis supprimez-le définitivement." };
  const retrait = await admin.auth.admin.deleteUser(id);
  if (retrait.error) {
    console.error('suppression définitive:', retrait.error.message);
    return { ok: false, erreur: "Le compte n'a pas pu être supprimé. Réessayez." };
  }
  return { ok: true };
}
