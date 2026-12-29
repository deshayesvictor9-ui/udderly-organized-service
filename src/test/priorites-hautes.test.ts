import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { reactiverCompte } from '@/lib/equipe.server';
import { finTransfert, jourDeGarde, jourFinTransfert, remplaçantValide, technicienProgramme, transfertActif } from '@/lib/relais-regles';

describe('relève et remplacement', () => {
  const matin=new Date('2026-12-29T07:45:00+01:00');
  it('la prochaine relève est aujourd’hui à 08 h', () => {
    expect(finTransfert(jourFinTransfert(matin,'08:00','prochaine'),'08:00')).toBe('2026-12-29 08:00');
  });
  it('le choix demain reste actif après 08 h aujourd’hui et expire demain à 08 h', () => {
    const t={userId:'victor',nom:'Victor',jour:jourFinTransfert(matin,'08:00','demain')};
    expect(finTransfert(t.jour,'08:00')).toBe('2026-12-30 08:00');
    expect(transfertActif(t,jourDeGarde(matin))).toEqual(t);
    expect(transfertActif(t,jourDeGarde(new Date('2026-12-29T08:01:00+01:00')))).toEqual(t);
    expect(transfertActif(t,jourDeGarde(new Date('2026-12-30T08:00:00+01:00')))).toBeNull();
  });
  it('détecte un technicien du cycle, un remplacement futur et un transfert actif', () => {
    expect(technicienProgramme('v','2026-12-29',[{ordre:1,reference:'2026-12-28',techs:[{id:'v',nom:'Victor'}]}],[],null)).toBe(true);
    expect(technicienProgramme('v','2026-12-29',[],[{semaine:'2027-01-04',jour:-1,techs:[{id:'v',nom:'Victor'}],garde:null}],null)).toBe(true);
    expect(technicienProgramme('v','2026-12-29',[],[],{userId:'v',nom:'Victor',jour:'2026-12-29'})).toBe(true);
    expect(technicienProgramme('v','2026-12-29',[],[],null)).toBe(false);
  });
  it('exige un remplaçant différent, actif et avec téléphone non vide', () => {
    expect(remplaçantValide('v',null)).toBe(false);
    expect(remplaçantValide('v',{id:'v',actif:true,telephone:'0612345678'})).toBe(false);
    expect(remplaçantValide('v',{id:'a',actif:false,telephone:'0612345678'})).toBe(false);
    expect(remplaçantValide('v',{id:'a',actif:true,telephone:''})).toBe(false);
    expect(remplaçantValide('v',{id:'a',actif:true,telephone:'06 12 34 56 78'})).toBe(true);
  });
});

function clientReactivation(erreurAuth=false, erreurProfil=false) {
  const updateUserById=vi.fn().mockResolvedValue({error:erreurAuth?{}:null});
  const update=vi.fn().mockReturnValue({eq:()=>({eq:()=>({select:async()=>({data:erreurProfil?[]:[{id:'tech'}],error:null})})})});
  const admin={from:(table:string)=> table==='super_admins' ? {select:()=>({eq:()=>({maybeSingle:async()=>({data:null,error:null})})})} : {select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{id:'tech',actif:false},error:null})})})}),update},auth:{admin:{updateUserById}}} as unknown as SupabaseClient<Database>;
  return {admin,updateUserById,update};
}
describe('réactivation du même membre', () => {
  it('lève le ban Auth et réactive le profil sans créer de compte', async () => {
    const c=clientReactivation(); expect(await reactiverCompte(c.admin,'tech','c')).toEqual({ok:true});
    expect(c.updateUserById).toHaveBeenCalledWith('tech',{ban_duration:'none'}); expect(c.update).toHaveBeenCalledWith({actif:true});
  });
  it('ne réactive pas les données si Auth refuse', async () => {
    const c=clientReactivation(true); expect((await reactiverCompte(c.admin,'tech','c')).ok).toBe(false); expect(c.update).not.toHaveBeenCalled();
  });
  it('rétablit le blocage Auth si le profil ne peut pas être réactivé', async () => {
    const c=clientReactivation(false,true); expect((await reactiverCompte(c.admin,'tech','c')).ok).toBe(false); expect(c.updateUserById).toHaveBeenLastCalledWith('tech',{ban_duration:'876000h'});
  });
});
