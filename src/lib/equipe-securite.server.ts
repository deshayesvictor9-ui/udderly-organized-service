import type { SupabaseClient } from '@supabase/supabase-js';

/** Fail closed: even another Super-Admin must not manage a protected account. */
export async function compteProtege(admin: SupabaseClient, id: string): Promise<boolean> {
  const r = await admin.from('super_admins').select('user_id').eq('user_id', id).maybeSingle();
  if (r.error) throw new Error('Vérification du compte protégé impossible.');
  return r.data !== null;
}

/** Persistent access revocation first; banning login must never delete history. */
export async function desactiverCompte(admin: SupabaseClient, id: string, acteur: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  if (await compteProtege(admin, id)) return { ok: false, erreur: 'Compte Super-Admin protégé.' };
  const r = await admin.rpc('desactiver_membre', { p_id: id, p_actor: acteur });
  if (r.error) return { ok: false, erreur: 'Désactivation non effectuée : exécutez le script de sécurité Supabase puis réessayez.' };
  const ban = await admin.auth.admin.updateUserById(id, { ban_duration: '876000h' });
  if (ban.error) return { ok: false, erreur: 'Accès aux données désactivé, mais blocage de connexion non confirmé. Réessayez.' };
  return { ok: true };
}
