import { describe, expect, it, vi } from 'vitest';
const etat=vi.hoisted(()=>({deja:false,suivre:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({createServerFn:()=>{const q:any={};q.middleware=()=>q;q.inputValidator=()=>q;q.handler=(h:unknown)=>h;return q;}}));
vi.mock('@/integrations/supabase/auth-middleware',()=>({requireSupabaseAuth:{}}));
vi.mock('@/lib/interventions.server',()=>({completerIntervention:async()=>({ok:true}),poserDetailsPieces:async()=>({ok:true}),nommerFermeAstreinte:vi.fn()}));
vi.mock('@/lib/stock-camion.server',()=>({envoiDejaTraite:async()=>etat.deja,suivreIntervention:etat.suivre}));
vi.mock('@/lib/a-redonner.server',()=>({synchroniserEmprunts:async()=>true}));
vi.mock('@/lib/suppressions.server',()=>({retirerPhotos:vi.fn()}));
import { enregistrerIntervention } from '@/lib/interventions.functions';
describe('rapport corrigé puis renvoyé',()=>{
 it('réutilise le même identifiant mais transmet le nouveau texte, les horaires et les pièces sans redébiter le camion',async()=>{
  const rpc=vi.fn().mockResolvedValue({data:'rapport-unique',error:null});
  const appel=(enregistrerIntervention as unknown as (x:unknown)=>Promise<{ok:boolean;id:string}>);
  const base={creation:{p_request_id:'envoi-unique',p_parts:[{part_ref:'ABC',part_name:'Joint',quantity:1,to_reorder:true}],p_problem_description:'Ancien',p_start_time:'10:00',p_end_time:'11:00',p_duration_minutes:60},suite:{},pieces:[],emprunts:[]};
  etat.deja=false;
  expect((await appel({data:base,context:{userId:'tech',supabase:{rpc}}})).id).toBe('rapport-unique');
  etat.deja=true;
  const corrige={...base,creation:{...base.creation,p_problem_description:'Corrigé',p_start_time:'09:00',p_end_time:'18:30',p_duration_minutes:570,p_parts:[{part_ref:'DEF',part_name:'Vanne',quantity:2,to_reorder:false}]}};
  expect((await appel({data:corrige,context:{userId:'tech',supabase:{rpc}}})).id).toBe('rapport-unique');
  expect(rpc.mock.calls[1]?.[1]).toMatchObject({p_request_id:'envoi-unique',p_problem_description:'Corrigé',p_duration_minutes:570,p_parts:[{part_ref:'DEF',quantity:2}]});
  expect(etat.suivre.mock.calls[0]?.[3].deduire).toBe(true);expect(etat.suivre.mock.calls[1]?.[3].deduire).toBe(false);
 });
});
