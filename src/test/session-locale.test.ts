import { describe, expect, it, vi } from 'vitest';
const etat=vi.hoisted(()=>({getSession:vi.fn(()=>new Promise(()=>{})),getItem:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{storageKey:'session-test',storage:{getItem:etat.getItem},getSession:etat.getSession},rest:{}}}));
import { compteSurAppareil } from '@/lib/session-locale';
describe('session locale prioritaire',()=>{
 it('ouvre immédiatement le compte local même si le renouvellement ne répond pas',async()=>{
  vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  localStorage.setItem('session-test',JSON.stringify({refresh_token:'faux-refresh-test',user:{id:'tech',email:'tech@example.test'},expires_at:1}));
  expect(await compteSurAppareil()).toEqual({id:'tech',email:'tech@example.test'});
  expect(etat.getItem).not.toHaveBeenCalled();localStorage.clear();
 });
});
