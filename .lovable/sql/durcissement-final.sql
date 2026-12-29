-- Durcissement final (29 décembre 2026). À exécuter en entier dans l'éditeur SQL Supabase, APRÈS
-- corrections-critiques-v3.sql (le relancer ensuite annulerait une partie de la section 3 : relancer alors ce fichier).
-- Transactionnel et réexécutable ; aucune donnée n'est modifiée ni supprimée.
BEGIN;

-- 1. Règles d'accès : comptes connectés, actifs, sur la concession visible uniquement.
DROP POLICY IF EXISTS compressor_checks_concession ON public.compressor_service_checks;
CREATE POLICY compressor_checks_concession ON public.compressor_service_checks FOR ALL TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS on_call_notes_concession ON public.on_call_notes;
CREATE POLICY on_call_notes_concession ON public.on_call_notes FOR ALL TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS on_call_note_items_concession ON public.on_call_note_items;
CREATE POLICY on_call_note_items_concession ON public.on_call_note_items FOR ALL TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS optitraite_select_concession ON public.optitraite_checks;
CREATE POLICY optitraite_select_concession ON public.optitraite_checks FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS optitraite_insert_concession ON public.optitraite_checks;
CREATE POLICY optitraite_insert_concession ON public.optitraite_checks FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS optitraite_update_concession ON public.optitraite_checks;
CREATE POLICY optitraite_update_concession ON public.optitraite_checks FOR UPDATE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS optitraite_delete_concession ON public.optitraite_checks;
CREATE POLICY optitraite_delete_concession ON public.optitraite_checks FOR DELETE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS parts_to_return_concession ON public.parts_to_return;
CREATE POLICY parts_to_return_concession ON public.parts_to_return FOR ALL TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS push_subscriptions_manage_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_manage_own ON public.push_subscriptions FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS push_subscriptions_select_concession ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_concession ON public.push_subscriptions FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS tech_pending_orders_manage_own ON public.technician_pending_orders;
CREATE POLICY tech_pending_orders_manage_own ON public.technician_pending_orders FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS tech_pending_orders_select_concession ON public.technician_pending_orders;
CREATE POLICY tech_pending_orders_select_concession ON public.technician_pending_orders FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS tech_van_stock_manage_own ON public.technician_van_stock;
CREATE POLICY tech_van_stock_manage_own ON public.technician_van_stock FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));
DROP POLICY IF EXISTS tech_van_stock_select_concession ON public.technician_van_stock;
CREATE POLICY tech_van_stock_select_concession ON public.technician_van_stock FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id()));

-- 2. Droits inutiles aux navigateurs sur toutes les tables publiques.
REVOKE REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
DO $$
BEGIN
  -- MAINTAIN n'existe qu'à partir de PostgreSQL 17.
  IF current_setting('server_version_num')::int >= 170000 THEN
    EXECUTE 'REVOKE MAINTAIN ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
  END IF;
END $$;

-- 3. Nom de la ferme sur la feuille d'astreinte d'une intervention « Autre équipement ».
CREATE OR REPLACE FUNCTION public.creer_intervention_astreinte(p_request_id uuid, p_equipement_id uuid, p_date date, p_type text, p_tech_name text, p_duration_minutes integer, p_problem_description text, p_work_done text, p_maintenance_remarks text, p_parts jsonb, p_visit_number integer, p_photo_urls text[], p_followup text, p_is_on_call boolean, p_start_time text, p_end_time text, p_on_call_entries jsonb, p_on_call_reason text)
 RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_photos text[] := coalesce(p_photo_urls, '{}');
  v_dossier text := public.current_concession_id()::text || '/';
  v_astreinte boolean := coalesce(p_is_on_call, false);
  v_ferme text;
  v_c public.interventions%rowtype;
  v_modifie boolean := false;
  v_concession uuid := public.current_concession_id();
begin
  if auth.uid() is null or v_concession is null then raise exception 'Accès refusé'; end if;
  if p_equipement_id is not null and not exists(select 1 from public.equipements where id=p_equipement_id and concession_id=v_concession) then raise exception 'Robot hors concession'; end if;
  if exists(select 1 from jsonb_to_recordset(coalesce(p_parts,'[]'::jsonb)) as x(part_ref text) where nullif(btrim(x.part_ref),'') is null) then raise exception 'Référence de pièce obligatoire'; end if;
  if jsonb_array_length(coalesce(p_on_call_entries,'[]'::jsonb)) > 10 then raise exception 'Trop de lignes d''astreinte'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_concession::text || ':' || p_request_id::text,0));
  if p_request_id is null then
    raise exception 'Identifiant d''envoi manquant';
  end if;
  if exists (select 1 from unnest(v_photos) as p(chemin) where left(p.chemin, length(v_dossier)) <> v_dossier or p.chemin like '%..%') then
    raise exception 'Photo hors du dossier de la concession';
  end if;

  select * into v_c from public.interventions where request_id=p_request_id and concession_id=v_concession for update;
  if v_c.id is not null then
    if v_c.tech_id is distinct from auth.uid() then raise exception 'Seul l’auteur peut renvoyer ce rapport'; end if;
    if v_c.ferme_id is not null and p_equipement_id is not null and not exists(select 1 from public.equipements where id=p_equipement_id and ferme_id=v_c.ferme_id and concession_id=v_concession) then raise exception 'Robot d’une autre ferme'; end if;
    v_id := v_c.id;
    v_modifie := (v_c.date,v_c.type,CASE WHEN v_c.type='preventif' AND v_c.duration_minutes IS NULL THEN p_duration_minutes ELSE coalesce(v_c.duration_minutes,0) END,v_c.is_on_call,coalesce(v_c.start_time,''),coalesce(v_c.end_time,''),coalesce(nullif(v_c.problem_description,''),v_c.work_done,''))
      IS DISTINCT FROM (p_date,p_type,p_duration_minutes,v_astreinte,coalesce(p_start_time,''),coalesce(p_end_time,''),coalesce(nullif(p_problem_description,''),p_work_done,''))
      OR coalesce((SELECT jsonb_agg(jsonb_build_array(part_ref,part_name,quantity,to_reorder) ORDER BY part_ref,part_name,quantity,to_reorder) FROM public.intervention_parts WHERE intervention_id=v_id AND concession_id=v_concession),'[]'::jsonb)
         IS DISTINCT FROM coalesce((SELECT jsonb_agg(jsonb_build_array(btrim(x.part_ref),coalesce(btrim(x.part_name),''),greatest(coalesce(x.quantity,1),1),coalesce(x.to_reorder,false)) ORDER BY btrim(x.part_ref),coalesce(btrim(x.part_name),''),greatest(coalesce(x.quantity,1),1),coalesce(x.to_reorder,false)) FROM jsonb_to_recordset(coalesce(p_parts,'[]'::jsonb)) AS x(part_ref text,part_name text,quantity integer,to_reorder boolean)),'[]'::jsonb);
    -- La révision et le contenu protègent tout renvoi, y compris les anciens brouillons. Un renvoi est strictement idempotent,
    -- jamais une édition. Le formulaire de modification est le seul chemin pour corriger un rapport déjà enregistré.
    -- Les deux rangements historiques du compte-rendu préventif restent compatibles.
    IF v_c.revision_brouillon>0 OR v_modifie
      OR v_c.equipement_id IS DISTINCT FROM p_equipement_id
      OR v_c.tech_name IS DISTINCT FROM p_tech_name
      OR coalesce(v_c.maintenance_remarks,'') IS DISTINCT FROM (CASE WHEN p_type='preventif' THEN coalesce(p_maintenance_remarks,'') ELSE '' END)
      OR v_c.preventive_visit_number IS DISTINCT FROM (CASE WHEN p_type='preventif' THEN p_visit_number ELSE NULL END)
      OR coalesce(v_c.photo_urls,'{}') IS DISTINCT FROM v_photos
      OR (p_type='depannage' AND coalesce(v_c.work_done,'') IS DISTINCT FROM coalesce(p_work_done,''))
      -- « À prévoir » ajouté après le premier envoi : il serait sinon abandonné sans le dire.
      OR (p_equipement_id IS NOT NULL AND coalesce(btrim(p_followup),'')<>'' AND NOT EXISTS(SELECT 1 FROM public.equipment_followups WHERE source_intervention_id=v_id AND concession_id=v_concession AND description=btrim(p_followup)))
    -- Statut structuré : le détail désigne le rapport déjà enregistré, que l'application propose d'ouvrir.
    THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='RAPPORT_MODIFIE : ce rapport a déjà été enregistré avant la coupure. Votre brouillon est conservé.', DETAIL=jsonb_build_object('statut','deja_enregistre','id',v_id)::text; END IF;
    -- Ne remplace ni pièces, ni garanties, ni feuille d'astreinte déjà confirmée.
    RETURN v_id;
  else
  insert into public.interventions
    (request_id, equipement_id, tech_id, tech_name, date, type, duration_minutes, problem_description, work_done, maintenance_remarks, preventive_visit_number, photo_urls, is_on_call, start_time, end_time)
  values (
    p_request_id, p_equipement_id, auth.uid(), p_tech_name, p_date, p_type,
    case when p_type = 'depannage' then p_duration_minutes end,
    case when p_type = 'depannage' then coalesce(p_problem_description, '') else '' end,
    coalesce(p_work_done, ''),
    case when p_type = 'preventif' then coalesce(p_maintenance_remarks, '') else '' end,
    case when p_type = 'preventif' then p_visit_number end,
    v_photos,
    v_astreinte, nullif(btrim(coalesce(p_start_time, '')), ''), nullif(btrim(coalesce(p_end_time, '')), '')
  )
  returning id into v_id;

  end if;

  insert into public.intervention_parts (intervention_id, part_ref, part_name, quantity, to_reorder)
  select v_id, trim(x.part_ref), coalesce(trim(x.part_name), ''), greatest(coalesce(x.quantity, 1), 1), coalesce(x.to_reorder, false)
  from jsonb_to_recordset(coalesce(p_parts, '[]'::jsonb))
    as x(part_ref text, part_name text, quantity integer, to_reorder boolean)
  where coalesce(trim(x.part_ref), '') <> '';

  if p_equipement_id is not null and coalesce(btrim(p_followup), '') <> '' and not exists(select 1 from public.equipment_followups where source_intervention_id=v_id and concession_id=v_concession) then
    insert into public.equipment_followups (equipement_id, source_intervention_id, description, created_by_name)
    values (p_equipement_id, v_id, btrim(p_followup), coalesce(btrim(p_tech_name), ''));
  end if;

  if v_astreinte then
    if jsonb_array_length(coalesce(p_on_call_entries, '[]'::jsonb)) > 10 then
      raise exception 'Trop de lignes d''astreinte';
    end if;
    -- Ferme du robot ; sans robot (« Autre équipement »), celle du rapport quand elle est déjà connue.
    select f.name into v_ferme from public.fermes f
     where f.concession_id = v_concession and f.id = coalesce(
       (select e.ferme_id from public.equipements e where e.id = p_equipement_id and e.concession_id = v_concession),
       (select i.ferme_id from public.interventions i where i.id = v_id and i.concession_id = v_concession));
    insert into public.on_call_entries (tech_id, tech_name, intervention_id, ferme_name, entry_date, start_time, end_time, duration_minutes, period_type, reason)
    select auth.uid(), coalesce(btrim(p_tech_name), ''), v_id, coalesce(v_ferme, ''), x.entry_date, coalesce(x.start_time, ''), coalesce(x.end_time, ''),
           least(greatest(coalesce(x.duration_minutes, 0), 0), 2880), x.period_type, left(coalesce(btrim(p_on_call_reason), ''), 500)
    from jsonb_to_recordset(coalesce(p_on_call_entries, '[]'::jsonb))
      as x(entry_date date, start_time text, end_time text, duration_minutes integer, period_type text);
  end if;

  return v_id;
end;
$function$;
REVOKE ALL ON FUNCTION public.creer_intervention_astreinte(uuid,uuid,date,text,text,integer,text,text,text,jsonb,integer,text[],text,boolean,text,text,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_intervention_astreinte(uuid,uuid,date,text,text,integer,text,text,text,jsonb,integer,text[],text,boolean,text,text,jsonb,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.corriger_horaires_intervention(p_actor uuid,p_id uuid,p_is_on_call boolean,p_start_time text,p_end_time text,p_reason text,p_entries jsonb)
RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $$
declare v_i public.interventions%rowtype; v_ferme text; v_concession uuid;
begin
 select concession_id into v_concession from public.profiles where id=p_actor;
 select * into v_i from public.interventions where id=p_id and concession_id=v_concession;
 if v_i.id is null or v_i.tech_id is null or not (v_i.tech_id=p_actor or public.has_role(p_actor,'admin')) then raise exception 'Modification non autorisée'; end if;
 if jsonb_array_length(coalesce(p_entries,'[]'::jsonb))>10 then raise exception 'Trop de lignes'; end if;
 update public.interventions set is_on_call=coalesce(p_is_on_call,false), start_time=nullif(btrim(coalesce(p_start_time,'')),''), end_time=nullif(btrim(coalesce(p_end_time,'')), '') where id=v_i.id;
 delete from public.on_call_entries where intervention_id=v_i.id and concession_id=v_i.concession_id;
 if coalesce(p_is_on_call,false) then
 -- Ferme du robot ; sans robot (« Autre équipement »), celle enregistrée sur le rapport.
 select f.name into v_ferme from public.fermes f
  where f.concession_id=v_i.concession_id and f.id=coalesce(
    (select e.ferme_id from public.equipements e where e.id=v_i.equipement_id and e.concession_id=v_i.concession_id), v_i.ferme_id);
 insert into public.on_call_entries(concession_id,tech_id,tech_name,intervention_id,ferme_name,entry_date,start_time,end_time,duration_minutes,period_type,reason)
 select v_i.concession_id,v_i.tech_id,v_i.tech_name,v_i.id,coalesce(v_ferme,''),x.entry_date,coalesce(x.start_time,''),coalesce(x.end_time,''),greatest(coalesce(x.duration_minutes,0),0),x.period_type,left(coalesce(p_reason,''),500)
 from jsonb_to_recordset(coalesce(p_entries,'[]'::jsonb)) as x(entry_date date,start_time text,end_time text,duration_minutes integer,period_type text);
 end if;
end; $$;
REVOKE ALL ON FUNCTION public.corriger_horaires_intervention(uuid,uuid,boolean,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.corriger_horaires_intervention(uuid,uuid,boolean,text,text,text,jsonb) TO service_role;

-- À la création, un rapport « Autre équipement » ne reçoit sa ferme qu'après la feuille d'astreinte :
-- les lignes encore sans nom sont complétées dès que la ferme est rattachée au rapport.
CREATE OR REPLACE FUNCTION public.nommer_ferme_astreinte() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.on_call_entries o SET ferme_name = f.name
    FROM public.fermes f
   WHERE f.id = NEW.ferme_id AND f.concession_id = NEW.concession_id
     AND o.intervention_id = NEW.id AND o.concession_id = NEW.concession_id AND o.ferme_name = '';
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.nommer_ferme_astreinte() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS nommer_ferme_astreinte ON public.interventions;
CREATE TRIGGER nommer_ferme_astreinte AFTER UPDATE OF ferme_id ON public.interventions
  FOR EACH ROW WHEN (NEW.ferme_id IS NOT NULL) EXECUTE FUNCTION public.nommer_ferme_astreinte();

-- 4. Index et formats de photos.
CREATE INDEX IF NOT EXISTS interventions_non_codial_concession_date_idx
  ON public.interventions (concession_id, date DESC) WHERE processed_erp = false;
CREATE INDEX IF NOT EXISTS on_call_note_items_note_idx
  ON public.on_call_note_items (note_id, concession_id);
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp']
 WHERE id = 'intervention-photos';

NOTIFY pgrst, 'reload schema';
COMMIT;
