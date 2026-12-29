import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { compteProtege, desactiverCompte } from '@/lib/equipe-securite.server';
function client(protege: boolean, erreur = false) {
  const rpc = vi.fn().mockResolvedValue({error:null});
  const updateUserById = vi.fn().mockResolvedValue({error:null});
  const deleteUser = vi.fn();
  return {client: {from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data:protege?{user_id:'super'}:null,error:erreur?{}:null})})})}),rpc,auth:{admin:{updateUserById,deleteUser}}} as unknown as SupabaseClient, rpc, updateUserById, deleteUser};
}
describe('protection et désactivation des comptes', () => {
  it('refuse un Super-Admin sans changer son rôle ni désactiver son compte', async () => {
    const c = client(true);
    expect(await desactiverCompte(c.client,'super','admin')).toEqual({ok:false,erreur:'Compte Super-Admin protégé.'});
    expect(c.rpc).not.toHaveBeenCalled(); expect(c.updateUserById).not.toHaveBeenCalled(); expect(c.deleteUser).not.toHaveBeenCalled();
  });
  it('une protection impossible à vérifier refuse la modification', async () => { const c=client(false,true); await expect(compteProtege(c.client,'super')).rejects.toThrow(/protégé/); });
  it('refuse un technicien de garde sans remplaçant avant tout blocage Auth', async () => {
    const c=client(false); c.rpc.mockResolvedValue({error:{message:'REMPLACANT_REQUIS'}});
    expect(await desactiverCompte(c.client,'tech','admin')).toEqual({ok:false,erreur:expect.stringContaining('remplaçant')});
    expect(c.updateUserById).not.toHaveBeenCalled();
  });
  it('désactive l’accès et interdit la connexion sans supprimer les données', async () => {
    const c=client(false); expect(await desactiverCompte(c.client,'tech','admin')).toEqual({ok:true});
    expect(c.rpc).toHaveBeenCalledWith('desactiver_membre_remplace',{p_id:'tech',p_actor:'admin',p_remplacant:null});
    expect(c.updateUserById).toHaveBeenCalledWith('tech',{ban_duration:'876000h'}); expect(c.deleteUser).not.toHaveBeenCalled();
  });
});
