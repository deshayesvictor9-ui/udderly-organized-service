// @vitest-environment node
// PostgreSQL jetable uniquement ; ce test ne lit aucun secret ni la base de l'application.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, chmodSync, chownSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
let dossier='';
let demarre=false;
const root=process.getuid?.()===0;
let postgresBin='';
const executer=(outil:string,args:string[])=>{const chemin=postgresBin?join(postgresBin,outil):outil; return execFileSync(root?'runuser':chemin,root?['-u','nobody','--',chemin,...args]:args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});};
const sql=(texte:string)=>execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-h',dossier,'-p','5432','-U','postgres','postgres'],{input:texte,encoding:'utf8',stdio:['pipe','pipe','pipe']});
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
beforeAll(()=>{
 // Le paquet Nix complet inclut dict_snowball, absent du raccourci PostgreSQL du sandbox.
 try {postgresBin=dirname(execFileSync('nix',['shell','nixpkgs#postgresql','-c','which','initdb'],{encoding:'utf8'}).trim());} catch { /* Installation système complète hors sandbox. */ }
 dossier=mkdtempSync(join(tmpdir(),'laits-sql-')); chmodSync(dossier,0o755); if(root)chownSync(dossier,65534,65534);
 executer('initdb',['-D',join(dossier,'data'),'-U','postgres','-A','trust','--no-locale']);
 executer('pg_ctl',['-D',join(dossier,'data'),'-l',join(dossier,'postgres.log'),'-o',`-F -k ${dossier} -c listen_addresses=''`,'-w','start']);
 demarre=true;
 sql(readFileSync('src/test/sql/priorites-fixture.sql','utf8'));
 sql(readFileSync('.lovable/sql/corrections-critiques-v3.sql','utf8'));
 sql(`INSERT INTO concessions(id,name) VALUES('${id(1)}','Test'); INSERT INTO profiles(id,concession_id,full_name,telephone) VALUES('${id(11)}','${id(1)}','Tech','0611111111'),('${id(12)}','${id(1)}','Admin','0622222222'),('${id(13)}','${id(1)}','Super','0633333333'); INSERT INTO user_roles VALUES('${id(11)}','tech'),('${id(12)}','admin'),('${id(13)}','admin'); INSERT INTO super_admins(user_id) VALUES('${id(13)}'); INSERT INTO fermes VALUES('${id(21)}','${id(1)}','Ferme'); INSERT INTO equipements VALUES('${id(31)}','${id(1)}','${id(21)}');`);
},20000);
afterAll(()=>{if(dossier){try{if(demarre)executer('pg_ctl',['-D',join(dossier,'data'),'-w','stop']);}finally{rmSync(dossier,{recursive:true,force:true});}}});
describe('script SQL prioritaire en PostgreSQL jetable',()=>{
 it('autorise le nom et téléphone du Super-Admin mais protège sa désactivation et suppression',()=>{
  expect(()=>sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${id(13)}',true); SET LOCAL ROLE authenticated; UPDATE profiles SET full_name='Nouveau',telephone='0699999999',nav_preferences='{"test":true}' WHERE id='${id(13)}'; DO $$DECLARE refus boolean:=false; BEGIN IF NOT EXISTS(SELECT 1 FROM profiles WHERE id='${id(13)}' AND full_name='Nouveau' AND telephone='0699999999') THEN RAISE EXCEPTION 'Profil non modifié'; END IF; BEGIN UPDATE profiles SET actif=false WHERE id='${id(13)}'; EXCEPTION WHEN OTHERS THEN refus:=true; END; IF NOT refus THEN RAISE EXCEPTION 'Désactivation autorisée'; END IF; refus:=false; BEGIN DELETE FROM profiles WHERE id='${id(13)}'; EXCEPTION WHEN OTHERS THEN refus:=true; END; IF NOT refus THEN RAISE EXCEPTION 'Suppression autorisée'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 it('refuse un retrait de garde sans remplaçant et remplace le cycle avec un membre actif',()=>{
  expect(()=>sql(`BEGIN; INSERT INTO on_call_rotation(concession_id,position,tech1_id,tech1_label) VALUES('${id(1)}',1,'${id(11)}','Tech'); DO $$DECLARE refus boolean:=false; BEGIN BEGIN PERFORM desactiver_membre('${id(11)}','${id(12)}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%REMPLACANT_REQUIS%' THEN refus:=true; ELSE RAISE; END IF; END; IF NOT refus OR NOT (SELECT actif FROM profiles WHERE id='${id(11)}') THEN RAISE EXCEPTION 'Retrait non protégé'; END IF; PERFORM desactiver_membre_remplace('${id(11)}','${id(12)}','${id(13)}'); IF (SELECT actif FROM profiles WHERE id='${id(11)}') OR EXISTS(SELECT 1 FROM on_call_rotation WHERE tech1_id='${id(11)}') THEN RAISE EXCEPTION 'Remplacement absent'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 it('bloque aussi une garde par nom sans compte relié',()=>{
  expect(()=>sql(`BEGIN; INSERT INTO on_call_rotation(concession_id,position,tech1_label) VALUES('${id(1)}',1,'Tech'); DO $$DECLARE refus boolean:=false; BEGIN BEGIN PERFORM desactiver_membre('${id(11)}','${id(12)}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%REMPLACANT_REQUIS%' THEN refus:=true; ELSE RAISE; END IF; END; IF NOT refus THEN RAISE EXCEPTION 'Garde par nom ignorée'; END IF; PERFORM desactiver_membre_remplace('${id(11)}','${id(12)}','${id(13)}'); IF NOT EXISTS(SELECT 1 FROM on_call_rotation WHERE tech1_id='${id(13)}' AND tech1_label='Super') THEN RAISE EXCEPTION 'Garde par nom non remplacée'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 it('refuse un robot étranger même sur un rapport hors robot',()=>{
  expect(()=>sql(`BEGIN; INSERT INTO interventions(id,concession_id,tech_id,tech_name,date,type) VALUES('${id(43)}','${id(1)}','${id(11)}','Tech','2026-12-29','depannage'); SELECT set_config('request.jwt.claim.sub','${id(11)}',true); SET LOCAL ROLE authenticated; DO $$DECLARE refus boolean:=false; BEGIN BEGIN PERFORM appliquer_details_pieces_creation('${id(43)}','[{"valeurs":{"equipement_id":"${id(31)}"},"ids":[]}]'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%Robot non concerné%' THEN refus:=true; ELSE RAISE; END IF; END; IF NOT refus THEN RAISE EXCEPTION 'Robot étranger accepté'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 it('une correction de garantie invalide même un renvoi dont le texte est identique',()=>{
   const appel=`public.creer_intervention_astreinte('${id(42)}','${id(31)}','2026-12-29','depannage','Tech',60,'Original','','','[]',null,'{}','',false,'10:00','11:00','[]','')`;
   expect(()=>sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${id(11)}',true); SET LOCAL ROLE authenticated; DO $$DECLARE a uuid;refus boolean:=false; BEGIN a:=${appel}; PERFORM invalider_brouillon_intervention(a); BEGIN PERFORM ${appel}; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%RAPPORT_MODIFIE%' THEN refus:=true; ELSE RAISE; END IF; END; IF NOT refus THEN RAISE EXCEPTION 'Version ignorée'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 it('un vieux renvoi différent ne peut pas écraser un rapport et un renvoi identique garde son ID',()=>{
  const appel=(texte:string)=>`public.creer_intervention_astreinte('${id(41)}','${id(31)}','2026-12-29','depannage','Tech',60,'${texte}','','','[]',null,'{}','',false,'10:00','11:00','[]','')`;
  expect(()=>sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${id(11)}',true); SET LOCAL ROLE authenticated; DO $$DECLARE a uuid;b uuid;refus boolean:=false; BEGIN a:=${appel('Original')}; b:=${appel('Original')}; IF a<>b THEN RAISE EXCEPTION 'Doublon'; END IF; UPDATE interventions SET problem_description='Corrigé' WHERE id=a; BEGIN PERFORM ${appel('Original')}; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%RAPPORT_MODIFIE%' THEN refus:=true; ELSE RAISE; END IF; END; IF NOT refus OR NOT EXISTS(SELECT 1 FROM interventions WHERE id=a AND problem_description='Corrigé') THEN RAISE EXCEPTION 'Écrasement'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
 const envoi=(n:number,texte:string,prevoir='')=>`public.creer_intervention_astreinte('${id(n)}','${id(31)}','2026-12-29','depannage','Tech',60,'${texte}','','','[]',null,'{}','${prevoir}',false,'','','[]','')`;
 it('renvoie l’identifiant du rapport déjà enregistré quand un renvoi apporte un ajout, même un « À prévoir »',()=>{
  const essai=(n:number,second:string)=>sql(`BEGIN; SELECT set_config('request.jwt.claim.sub','${id(11)}',true); SET LOCAL ROLE authenticated; DO $$DECLARE a uuid;detail text; BEGIN a:=${envoi(n,'Original')}; BEGIN PERFORM ${second}; EXCEPTION WHEN raise_exception THEN GET STACKED DIAGNOSTICS detail=PG_EXCEPTION_DETAIL; END; IF detail IS NULL OR detail::jsonb->>'statut'<>'deja_enregistre' OR (detail::jsonb->>'id')::uuid<>a THEN RAISE EXCEPTION 'Rapport non désigné'; END IF; END$$; ROLLBACK;`);
  expect(()=>essai(51,envoi(51,'Original et ajout'))).not.toThrow();
  expect(()=>essai(52,envoi(52,'Original','Surveiller le vérin'))).not.toThrow();
 });
 it('relancé après « six-ameliorations », ne rouvre pas une concession en attente',()=>{
  sql(`ALTER TABLE concessions ADD COLUMN IF NOT EXISTS statut text NOT NULL DEFAULT 'active';`);
  sql(readFileSync('.lovable/sql/corrections-critiques-v3.sql','utf8'));
  expect(()=>sql(`BEGIN; UPDATE concessions SET statut='en_attente'; SELECT set_config('request.jwt.claim.sub','${id(11)}',true); DO $$BEGIN IF public.current_concession_id() IS NOT NULL THEN RAISE EXCEPTION 'Concession rouverte'; END IF; END$$; ROLLBACK;`)).not.toThrow();
 });
});
