import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { compteProtege, desactiverCompte, supprimerCompteDefinitivement } from '@/lib/equipe-securite.server';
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

function compte({ actif, protege = false }: { actif: boolean; protege?: boolean }) {
  const deleteUser = vi.fn().mockResolvedValue({error:null});
  const from = (table: string) => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: table==='super_admins' ? (protege?{user_id:'x'}:null) : {actif}, error:null})})})});
  return {client: {from, auth:{admin:{deleteUser}}} as unknown as SupabaseClient, deleteUser};
}
describe('suppression définitive par le Super-Admin', () => {
  it('efface un compte déjà désactivé', async () => {
    const c=compte({actif:false}); expect(await supprimerCompteDefinitivement(c.client,'ancien','super')).toEqual({ok:true});
    expect(c.deleteUser).toHaveBeenCalledWith('ancien');
  });
  it('refuse un compte encore actif, un Super-Admin et son propre compte', async () => {
    for (const [c, id] of [[compte({actif:true}),'tech'], [compte({actif:false, protege:true}),'autre'], [compte({actif:false}),'super']] as const) {
      expect((await supprimerCompteDefinitivement(c.client,id,'super')).ok).toBe(false);
      expect(c.deleteUser).not.toHaveBeenCalled();
    }
  });
});
