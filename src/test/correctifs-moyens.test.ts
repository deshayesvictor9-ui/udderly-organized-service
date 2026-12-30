import { webcrypto } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nettoyerTelephone, memeTelephone, reponseRelais, voyantRelais } from "@/lib/relais-regles";
import { rapprocherFermes, type ValeursFerme } from "@/lib/fermes-import-regles";
import { bornesClient, bornesPeriode, classementFermes, comparaisonParc, indicateurs, moyennesParc, periodePrecedente, selectionner } from "@/lib/stats";
import { anonymiserQuestion } from "@/lib/assistant-regles";
import { messageErreurModification, type Intervention } from "@/lib/traite";

const db = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {};
  const calls: { name: string; args: unknown }[] = [];
  function from(table: string, serveur = false) {
    let erreur: { message: string } | null = null;
    const filters: ((r: Row) => boolean)[] = [];
    let update: Row | null = null;
    let insert: Row | null = null;
    let remove = false;
    let ignore = false;
    const finish = () => {
      if (erreur) return { data: [], error: erreur };
      if (insert && !(ignore && tables[table]?.some(r => r['id'] === insert?.['id']))) (tables[table] ??= []).push({ created_at: "2026-12-29T12:00:00Z", created_by_name: "Victor", ...insert });
      const data = (tables[table] ?? []).filter(r => filters.every(f => f(r)));
      if (update) data.forEach(r => Object.assign(r, update));
      if (remove) tables[table] = (tables[table] ?? []).filter(r => !data.includes(r));
      return { data: data.map(r => ({ ...r })), error: erreur };
    };
    const q = {
      select: () => q,
      update: (v: Row) => { update = v; return q; },
      insert: (v: Row) => { if (!serveur && table === "equipment_followups" && v["id"]) erreur = {message:"permission denied for column id"}; insert = v; return q; },
      upsert: (v: Row, opts: { ignoreDuplicates?: boolean }) => { if (!serveur && table === "equipment_followups" && v["id"]) erreur = {message:"permission denied for column id"}; insert = v; ignore = opts.ignoreDuplicates === true; return q; },
      delete: () => { remove = true; return q; },
      eq: (c: string, v: unknown) => { filters.push(r => r[c] === v); return q; },
      is: (c: string, v: unknown) => { filters.push(r => (r[c] ?? null) === v); return q; },
      in: (c: string, v: unknown[]) => { filters.push(r => v.includes(r[c])); return q; },
      order: () => q, limit: () => q,
      maybeSingle: async () => ({ data: finish().data[0] ?? null, error: null }),
      single: async () => ({ data: finish().data[0] ?? null, error: null }),
      then: (f: (v: ReturnType<typeof finish>) => unknown) => Promise.resolve(finish()).then(f),
    };
    return q;
  }
  const client = { from, rpc: async (name: string, args: unknown) => {
    calls.push({ name, args });
    return { data: name === 'etat_acces' ? { concession_id: 'c', role: 'tech', nom_complet: 'Victor' } : name === 'has_role' ? true : name === 'current_concession_id' ? 'c' : 0, error: null };
  } };
  return { tables, calls, client, admin: { ...client, from: (table: string) => from(table, true) } };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: db.client }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.admin }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (v: unknown): unknown => v;
  const q = { middleware: () => q, inputValidator: (f: typeof validate) => { validate = f; return q; }, handler: (f: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => f({ ...args, data: validate(args.data) }) };
  return q;
} }));
import { corrigerHoraires } from "@/lib/astreinte.functions";
import { reglerSecteur, reglerCompresseur } from "@/lib/compresseurs.functions";
import { supprimerControleOptitraite } from "@/lib/optitraite.functions";
import { marquerCodial, marquerCodialGroupe, RapportCodialModifie } from "@/lib/donnees";
import { epinglerRappelSecondaire } from "@/lib/rappels-source.functions";
const ctx = { supabase: db.client, userId: 'tech' };
const call = (fn: unknown, data: unknown) => (fn as (x: { data: unknown; context: typeof ctx }) => Promise<unknown>)({ data, context: ctx });
const id = '00000000-0000-4000-a000-000000000001';
beforeEach(() => { vi.stubGlobal("crypto", webcrypto); for (const t of Object.keys(db.tables)) delete db.tables[t]; db.calls.length = 0; });

describe('relais et import', () => {
  it('retire le zéro international optionnel avant envoi et comparaison', () => {
    expect(nettoyerTelephone('+33 (0)6 12 34 56 78')).toBe('+33612345678');
    expect(nettoyerTelephone('0033 (0)6 12 34 56 78')).toBe('0033612345678');
    expect(memeTelephone('+33 (0)6 12 34 56 78', '0612345678')).toBe(true);
    expect(reponseRelais('2026-12-29', {id:'v',nom:'Victor'}, '+33 (0)6 12 34 56 78').telephone).toBe('+33612345678');
    expect(voyantRelais(true,'2026-12-29T10:00:00Z', new Date('2026-12-29T10:01:00Z'), '+33 (0)6 12 34 56 78','0612345678')).toBe('vert');
  });
  it('sans numéro le relais ne commande aucun transfert', () => {
    expect(reponseRelais('2026-12-29',{id:'v',nom:'Victor'},'')).toMatchObject({telephone:'',a_definir:true});
  });
  it('replie sur nom et commune seulement vers une fiche sans code', () => {
    const vide: ValeursFerme = { nom:'EARL du Pré', code_client:'', contact:'', telephone:'', telephone_2:'', email:'', adresse:'', code_postal:'', ville:'Laval', categorie:'' };
    const ligne = {ligne:2,valeurs:{...vide,nom:'GAEC du Pré',code_client:'C001'}};
    expect(rapprocherFermes([ligne],[{...vide,id:'a'}]).reconnues[0]).toMatchObject({ferme:{id:'a'},par:'nom'});
    expect(rapprocherFermes([ligne],[{...vide,id:'a',code_client:'C002'}]).reconnues).toHaveLength(0);
    expect(rapprocherFermes([ligne],[{...vide,id:'a',ville:'Mayenne'}]).reconnues).toHaveLength(0);
    expect(rapprocherFermes([ligne],[{...vide,id:'a'},{...vide,id:'b'}]).reconnues).toHaveLength(0);
  });
});
describe('envois protégés', () => {
  it('tronque un compte-rendu de plus de 500 caractères pour les horaires', async () => {
    db.tables['interventions']=[{id,tech_id:'tech',concession_id:'c',date:'2026-12-29',duration_minutes:60,equipement_id:'e',processed_erp:false,revision_brouillon:0}];
    await call(corrigerHoraires,{id,astreinte:false,debut:'',fin:'',motif:'a'.repeat(1200)});
    expect((db.calls.find(c => c.name === 'corriger_horaires_intervention')?.args as {p_reason:string}).p_reason).toHaveLength(500);
  });
  it('corriger uniquement les horaires conserve le trajet enregistré et ne le compte qu’une fois', async () => {
    db.tables['interventions']=[{id,tech_id:'tech',concession_id:'c',date:'2026-12-29',duration_minutes:60,equipement_id:'e',processed_erp:false,revision_brouillon:0,problem_description:"Réparation\n\nTemps de trajet astreinte : 30 min\n\nClient présent durant l'intervention : Oui",work_done:''}];
    await call(corrigerHoraires,{id,astreinte:true,debut:'19:00',fin:'20:00',motif:'Réparation'});
    const args = db.calls.find(c => c.name === 'corriger_horaires_intervention')?.args as { p_entries: { duration_minutes: number; start_time: string }[]; p_reason: string };
    expect(args.p_entries.map(l => [l.start_time,l.duration_minutes])).toEqual([['19:00',60],['',30]]);
    expect(args.p_reason).toContain('Trajet : 30 min');
  });
  it('validation groupée efface la marque et refuse une version modifiée', async () => {
    db.tables['interventions']=[{id:'a',revision_brouillon:1,processed_erp:false,modified_after_erp:true},{id:'b',revision_brouillon:2,processed_erp:false,modified_after_erp:true}];
    await marquerCodialGroupe(['a','b'],{a:1,b:2});
    expect((db.tables['interventions'] ?? []).map(r => [r['processed_erp'],r['modified_after_erp']])).toEqual([[true,false],[true,false]]);
    await expect(marquerCodial('a',false,0)).rejects.toBeInstanceOf(RapportCodialModifie);
    expect(db.tables['interventions'][0]?.['processed_erp']).toBe(true);
  });
  it('un réglage hors ligne obsolète ne change ni notes ni date', async () => {
    db.tables['fermes']=[{id,sector:'Nord',compressor_service_notes:'Correction récente',compressor_interval_years:1,last_compressor_service_date:'2026-12-28'}];
    const base = {secteur:'Sud',notes:'Ancien',intervalle:1,dernier:'2026-12-20'};
    expect(await call(reglerCompresseur,{fermeId:id,intervalle:2,notes:'Vieux texte',dernier:'2026-12-21',base})).toMatchObject({ok:false});
    expect(await call(reglerSecteur,{fermeId:id,secteur:'Est',base})).toMatchObject({ok:false});
    expect(db.tables['fermes'][0]).toMatchObject({sector:'Nord',compressor_service_notes:'Correction récente'});
  });
  it('autorise un secteur dont la version est encore identique', async () => {
    db.tables['fermes']=[{id,sector:null,compressor_service_notes:null,compressor_interval_years:1,last_compressor_service_date:null}];
    expect(await call(reglerSecteur,{fermeId:id,secteur:'Nord',base:{secteur:'',notes:'',intervalle:1,dernier:null}})).toEqual({ok:true});
    expect(db.tables['fermes'][0]?.['sector']).toBe('Nord');
  });
  it('suppression d’un ancien Optitraite préserve la date plus récente de la fiche', async () => {
    db.tables['equipements']=[{id:'e',last_optitraite_date:'2026-12-28'}];
    db.tables['optitraite_checks']=[{id,equipement_id:'e',check_date:'2025-12-28'}];
    expect(await call(supprimerControleOptitraite,{id})).toEqual({ok:true});
    expect(db.tables['equipements'][0]?.['last_optitraite_date']).toBe('2026-12-28');
  });
  it('un rappel secondaire rejoué garde le même identifiant et la source du rapport', async () => {
    const robotId = '00000000-0000-4000-a000-000000000002';
    db.tables['interventions']=[{id,tech_id:'tech',concession_id:'c',equipement_id:'e1',equipement_ids:['e1',robotId],ferme_id:'f'}];
    db.tables['equipements']=[{id:robotId,ferme_id:'f',concession_id:'c'}];
    db.tables['equipment_followups']=[{id:'origine',source_intervention_id:id,equipement_id:'e1',description:'Vérifier le vérin',created_by_name:'Victor'}];
    expect(await call(epinglerRappelSecondaire,{interventionId:id,equipementId:robotId})).toEqual({ok:true});
    expect(await call(epinglerRappelSecondaire,{interventionId:id,equipementId:robotId})).toEqual({ok:true});
    expect(db.tables['equipment_followups']).toHaveLength(2);
    expect(await db.client.from('equipment_followups').upsert({id:'interdit'},{ignoreDuplicates:true})).toMatchObject({error:{message:'permission denied for column id'}});
    expect(db.tables['equipment_followups']?.[1]).toMatchObject({source_intervention_id:id,equipement_id:robotId,description:'Vérifier le vérin'});
    expect(await call(epinglerRappelSecondaire,{interventionId:id,equipementId:'00000000-0000-4000-a000-000000000003'})).toEqual({ok:false});
  });
});
describe('statistiques et confidentialité', () => {
  it('le client récent part de son premier rapport et non des années vides', () => {
    const i: Intervention = {id:'i',equipementId:'e2',date:'2026-01-01',type:'depannage',technicien:'V',dureeMinutes:60,probleme:'',travaux:'',remarques:'',pieces:[],saisiCodial:false,numeroVisite:null,photos:[],astreinte:false,heureDebut:null,heureFin:null};
    const old = {...i,id:'old',equipementId:'e1',date:'2020-01-01',dureeMinutes:420};
    const b = bornesPeriode('tout','2026-12-31',{},'2020-01-01');
    const client = bornesClient(b,i.date);
    expect(client.debut).toBe(i.date);
    const eq = [{id:'e1',fermeId:'f1',categorie:'Station de traite' as const},{id:'e2',fermeId:'f2',categorie:'Station de traite' as const}];
    const classement=classementFermes(selectionner([old,i],eq,b,true),[{id:'f1',nom:'Ancien'},{id:'f2',nom:'Récent'}],eq,b,new Map([['f1',old.date],['f2',i.date]]));
    const k=indicateurs([i],client,1);
    const moyenne=moyennesParc(classement,b).heuresRobotAn;
    expect(k.heuresRobotAn).toBeCloseTo(1,2);
    expect(comparaisonParc(k.heuresRobotAn,moyenne)?.ecart).not.toBe(-71);
    expect(Math.abs(comparaisonParc(k.heuresRobotAn,moyenne)?.ecart ?? 100)).toBeLessThan(2);
    expect(periodePrecedente('tout',client)).toBeNull();
  });
  it('anonymise aussi la question avant Gemini sans perdre les références techniques', () => {
    const q=anonymiserQuestion('Chez GAEC du Pré, Jean Martin, 12 rue des Prés, +33 (0)6 12 34 56 78, jean@example.fr : panne V300 pièce 2150025306', ['GAEC du Pré','Jean Martin','12 rue des Prés']);
    for(const v of ['GAEC du Pré','Jean Martin','12 rue des Prés','612','jean@example.fr']) expect(q).not.toContain(v);
    expect(q).toContain('V300 pièce 2150025306');
  });
  it('les erreurs anglaises ne sortent pas dans l’éditeur', () => {
    expect(messageErreurModification(new Error('Failed to fetch'))).toContain('réseau');
    expect(messageErreurModification(new Error('permission denied'))).toContain('autorisation');
    expect(messageErreurModification(new Error('Invalid input: expected number'))).toContain('invalide');
    expect(messageErreurModification(new Error('Something went wrong'))).toContain('saisie est conservée');
  });
});
