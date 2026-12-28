-- Integration assertions, run on a disposable schema matching the public tables.
BEGIN;
INSERT INTO public.concessions(id,name) VALUES ('00000000-0000-4000-8000-000000000001','Test');
INSERT INTO public.profiles(id,concession_id,full_name) VALUES
 ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','Tech'),
 ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000001','Admin'),
 ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000001','Super');
INSERT INTO public.user_roles(user_id,role) VALUES ('00000000-0000-4000-8000-000000000011','tech'),('00000000-0000-4000-8000-000000000012','admin'),('00000000-0000-4000-8000-000000000013','admin');
INSERT INTO public.super_admins(user_id) VALUES ('00000000-0000-4000-8000-000000000013');
INSERT INTO public.fermes(id,concession_id,name) VALUES ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000001','Test');
INSERT INTO public.equipements(id,concession_id,ferme_id) VALUES ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000021');
INSERT INTO public.parts_catalog(concession_id,part_ref,prix_ht,prix_ttc,stock) VALUES ('00000000-0000-4000-8000-000000000001','ABC',12,14.4,2);
INSERT INTO public.push_subscriptions(user_id) VALUES ('00000000-0000-4000-8000-000000000011');
INSERT INTO public.chat_messages(id,room_id) VALUES ('00000000-0000-4000-8000-000000000051','00000000-0000-4000-8000-000000000061');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
SET LOCAL ROLE authenticated;
DO $$DECLARE a uuid; b uuid; refus boolean := false; BEGIN
 a := public.creer_intervention_astreinte('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000031','2026-12-25','depannage','Tech',60,'Ancien','', '', '[{"part_ref":"ABC","part_name":"Joint","quantity":1}]',null,'{}','',false,'10:00','11:00','[]','');
 b := public.creer_intervention_astreinte('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000031','2026-12-25','depannage','Tech',570,'Corrigé','', '', '[{"part_ref":"ABC","part_name":"Joint","quantity":2},{"part_ref":"DEF","quantity":1}]',null,'{}','',true,'09:00','18:30','[{"entry_date":"2026-12-25","start_time":"09:00","end_time":"18:30","duration_minutes":570,"period_type":"weekend"}]','Corrigé');
 IF a<>b OR (SELECT count(*) FROM public.interventions WHERE request_id='00000000-0000-4000-8000-000000000041')<>1 THEN RAISE EXCEPTION 'Duplicate report'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.interventions WHERE id=a AND problem_description='Corrigé' AND duration_minutes=570 AND start_time='09:00') THEN RAISE EXCEPTION 'Correction lost'; END IF;
 IF (SELECT count(*) FROM public.intervention_parts WHERE intervention_id=a)<>2 OR NOT EXISTS(SELECT 1 FROM public.intervention_parts WHERE intervention_id=a AND part_ref='ABC' AND quantity=2) THEN RAISE EXCEPTION 'Parts not synchronized'; END IF;
 IF (SELECT sum(duration_minutes) FROM public.on_call_entries WHERE intervention_id=a)<>570 THEN RAISE EXCEPTION 'Hours not synchronized'; END IF;
 BEGIN PERFORM public.creer_intervention_astreinte('00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000031','2026-12-25','depannage','Tech',60,'Incomplet','', '', '[{"part_ref":""}]',null,'{}','',false,'','','[]',''); EXCEPTION WHEN OTHERS THEN refus:=true; END;
 IF NOT refus OR NOT EXISTS(SELECT 1 FROM public.interventions WHERE id=a AND problem_description='Corrigé') THEN RAISE EXCEPTION 'Invalid replay overwrote data'; END IF;
 IF EXISTS(SELECT 1 FROM public.infos_catalogue() WHERE prix_ht IS NOT NULL OR prix_ttc IS NOT NULL) THEN RAISE EXCEPTION 'Technician sees prices'; END IF;
 refus:=false; BEGIN PERFORM prix_ht FROM public.parts_catalog; EXCEPTION WHEN insufficient_privilege THEN refus:=true; END;
 IF NOT refus THEN RAISE EXCEPTION 'Raw prices readable'; END IF;
 IF has_table_privilege('authenticated','public.interventions','TRUNCATE') THEN RAISE EXCEPTION 'TRUNCATE allowed'; END IF;
END $$;
RESET ROLE;
DO $$DECLARE refus boolean:=false; BEGIN
 BEGIN UPDATE public.profiles SET actif=false WHERE id='00000000-0000-4000-8000-000000000013'; EXCEPTION WHEN OTHERS THEN refus:=true; END;
 IF NOT refus THEN RAISE EXCEPTION 'Super admin not protected'; END IF;
 refus:=false; BEGIN UPDATE public.user_roles SET role='tech' WHERE user_id='00000000-0000-4000-8000-000000000013'; EXCEPTION WHEN OTHERS THEN refus:=true; END;
 IF NOT refus THEN RAISE EXCEPTION 'Super admin role not protected'; END IF;
 PERFORM public.desactiver_membre('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012');
 IF (SELECT count(*) FROM public.chat_messages)<>1 OR EXISTS(SELECT 1 FROM public.push_subscriptions WHERE user_id='00000000-0000-4000-8000-000000000011') THEN RAISE EXCEPTION 'Messages lost or push still active'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id='00000000-0000-4000-8000-000000000011' AND NOT actif) OR (SELECT count(*) FROM public.interventions)<>1 THEN RAISE EXCEPTION 'Deactivation removed history'; END IF;
END $$;
SET LOCAL ROLE authenticated;
DO $$BEGIN IF public.current_concession_id() IS NOT NULL OR EXISTS(SELECT 1 FROM public.interventions) OR EXISTS(SELECT 1 FROM public.infos_catalogue()) THEN RAISE EXCEPTION 'Disabled user can read'; END IF; END$$;
RESET ROLE;
ROLLBACK;
