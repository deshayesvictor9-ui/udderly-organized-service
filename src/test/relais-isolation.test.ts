import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const etat=vi.hoisted(()=>({queries:[] as string[], concession:''}));
vi.mock('@/integrations/supabase/client.server',()=>({supabaseAdmin:{from:(table:string)=>{etat.queries.push(table);const q:any={}; q.select=()=>q;q.eq=(col:string,v:string)=>{if(col==='id')etat.concession=v;return q;};q.maybeSingle=async()=>({data:table==='concessions'?{id:etat.concession}:null,error:null});q.then=(r:any)=>Promise.resolve({data:[],error:null}).then(r);return q;}}}));
vi.mock('@/lib/agenda.server',()=>({BaseAgendaAbsente:class extends Error{},lireAgenda:async()=>({membres:[],creneaux:[],surcharges:[]})}));
import { jetonConcession, repondreRelais, confirmerRelais } from '@/lib/relais.server';
const A='00000000-0000-4000-8000-00000000000a',B='00000000-0000-4000-8000-00000000000b';
beforeEach(()=>{vi.stubEnv('ASTREINTE_RELAY_TOKEN','cle-de-test-non-reelle');etat.queries=[];});
afterEach(()=>vi.unstubAllEnvs());
describe('isolation du téléphone relais',()=>{
 it('chaque concession reçoit un jeton différent et ne dépend pas des autres réglages',async()=>{const a=await jetonConcession(A),b=await jetonConcession(B);expect(a).not.toBe(b);expect((await repondreRelais(new Request(`https://app.test/api?concession_id=${A}&token=${a}`))).status).toBe(200);expect(etat.concession).toBe(A);});
 it('le jeton de A ne peut ni lire ni confirmer B',async()=>{const a=await jetonConcession(A);expect((await repondreRelais(new Request(`https://app.test/api?concession_id=${B}&token=${a}`))).status).toBe(401);expect((await confirmerRelais(new Request(`https://app.test/api?concession_id=${B}&token=${a}`,{method:'POST',body:JSON.stringify({telephone:'0611111111',nom:'Victor'})}))).status).toBe(401);expect(etat.queries).toEqual([]);});
});
