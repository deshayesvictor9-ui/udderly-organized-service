-- Corrections critiques Lait's Track. Exécuter en entier avant publication.
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
ALTER TABLE public.on_call_relay ADD COLUMN IF NOT EXISTS releve_heure text NOT NULL DEFAULT '08:00' CHECK (releve_heure ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
CREATE INDEX IF NOT EXISTS chat_messages_room_date_idx ON public.chat_messages(room_id,created_at DESC);
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
DROP POLICY IF EXISTS "Members delete from catalog" ON public.parts_catalog;
DROP POLICY IF EXISTS "Managers delete catalog" ON public.parts_catalog;
CREATE POLICY "Managers delete catalog" ON public.parts_catalog FOR DELETE TO authenticated USING (concession_id=public.current_concession_id() AND (public.is_super_admin() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'secretaire')));
CREATE OR REPLACE FUNCTION public.current_concession_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT c.id FROM public.profiles p JOIN public.concessions c ON c.id=coalesce((SELECT sa.inspected_concession_id FROM public.super_admins sa WHERE sa.user_id=p.id),p.concession_id) WHERE p.id=auth.uid() AND p.actif AND c.is_active LIMIT 1 $$;

-- Protections en base : les préférences personnelles restent modifiables par les fonctions dédiées.
CREATE OR REPLACE FUNCTION public.proteger_compte_super_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cible uuid;
BEGIN
 IF TG_TABLE_NAME='profiles' THEN cible=OLD.id; ELSE cible=coalesce(OLD.user_id,NEW.user_id); END IF;
 IF EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=cible) THEN
   IF TG_TABLE_NAME='profiles' AND TG_OP='UPDATE' THEN
     IF (NEW.id,NEW.full_name,NEW.concession_id,NEW.actif,NEW.telephone,NEW.voir_valeur_pieces) IS DISTINCT FROM (OLD.id,OLD.full_name,OLD.concession_id,OLD.actif,OLD.telephone,OLD.voir_valeur_pieces) THEN RAISE EXCEPTION 'Compte Super-Admin protégé'; END IF;
   ELSE RAISE EXCEPTION 'Compte Super-Admin protégé'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS proteger_compte_super_admin ON public.profiles;
CREATE TRIGGER proteger_compte_super_admin BEFORE UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.proteger_compte_super_admin();
DROP TRIGGER IF EXISTS proteger_role_super_admin ON public.user_roles;
CREATE TRIGGER proteger_role_super_admin BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.proteger_compte_super_admin();

CREATE OR REPLACE FUNCTION public.desactiver_membre(p_id uuid,p_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_concession uuid; v_super boolean;
BEGIN
 SELECT EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=p_actor) INTO v_super;
 SELECT concession_id INTO v_concession FROM public.profiles WHERE id=p_actor AND actif;
 IF v_concession IS NULL OR p_actor=p_id OR EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=p_id) THEN RAISE EXCEPTION 'Compte protégé ou accès refusé'; END IF;
 IF NOT v_super AND NOT public.has_role(p_actor,'admin') THEN RAISE EXCEPTION 'Administrateur requis'; END IF;
 UPDATE public.profiles SET actif=false WHERE id=p_id AND (v_super OR concession_id=v_concession);
 IF NOT FOUND THEN RAISE EXCEPTION 'Membre introuvable'; END IF;
 DELETE FROM public.push_subscriptions WHERE user_id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.desactiver_membre(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.desactiver_membre(uuid,uuid) TO service_role;

-- Même un jeton déjà délivré perd l'accès : filtre restrictif sur toutes les tables publiques.
CREATE OR REPLACE FUNCTION public.compte_actif() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND actif) $$;
REVOKE ALL ON FUNCTION public.compte_actif() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.compte_actif() TO authenticated,service_role;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
   EXECUTE format('DROP POLICY IF EXISTS "Compte actif requis" ON public.%I',t.tablename);
   EXECUTE format('CREATE POLICY "Compte actif requis" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (public.compte_actif()) WITH CHECK (public.compte_actif())',t.tablename);
 END LOOP;
END $$;

-- Prix jamais lisibles directement par un compte sans droit, même hors écran Paramètres.
REVOKE SELECT ON public.parts_catalog FROM anon,authenticated;
REVOKE SELECT (prix_ht,prix_ttc) ON public.parts_catalog FROM anon,authenticated;
DO $$ DECLARE cols text; BEGIN
 SELECT string_agg(quote_ident(column_name),',') INTO cols FROM information_schema.columns WHERE table_schema='public' AND table_name='parts_catalog' AND column_name NOT IN ('prix_ht','prix_ttc');
 EXECUTE 'GRANT SELECT (' || cols || ') ON public.parts_catalog TO authenticated';
END $$;
CREATE OR REPLACE FUNCTION public.infos_catalogue(p_debut integer DEFAULT 0,p_fin integer DEFAULT 999)
RETURNS TABLE(id uuid,part_ref text,fournisseur text,marque text,prix_ht numeric,prix_ttc numeric,stock numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT p.id,p.part_ref,p.fournisseur,p.marque,
 CASE WHEN public.is_super_admin() OR public.has_role(auth.uid(),'admin') OR (public.has_role(auth.uid(),'tech') AND EXISTS(SELECT 1 FROM public.profiles WHERE profiles.id=auth.uid() AND voir_valeur_pieces)) THEN p.prix_ht END,
 CASE WHEN public.is_super_admin() OR public.has_role(auth.uid(),'admin') OR (public.has_role(auth.uid(),'tech') AND EXISTS(SELECT 1 FROM public.profiles WHERE profiles.id=auth.uid() AND voir_valeur_pieces)) THEN p.prix_ttc END,
 p.stock FROM public.parts_catalog p WHERE p.concession_id=public.current_concession_id() AND public.compte_actif()
 ORDER BY p.id OFFSET greatest(p_debut,0) LIMIT least(greatest(p_fin-p_debut+1,0),1000)
$$;
REVOKE ALL ON FUNCTION public.infos_catalogue(integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.infos_catalogue(integer,integer) TO authenticated,service_role;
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
    v_modifie := (v_c.date,v_c.type,v_c.duration_minutes,v_c.is_on_call,coalesce(v_c.start_time,''),coalesce(v_c.end_time,''),coalesce(nullif(v_c.problem_description,''),v_c.work_done,''))
      IS DISTINCT FROM (p_date,p_type,p_duration_minutes,v_astreinte,coalesce(p_start_time,''),coalesce(p_end_time,''),coalesce(nullif(p_problem_description,''),p_work_done,''))
      OR coalesce((SELECT jsonb_agg(jsonb_build_array(part_ref,part_name,quantity,to_reorder) ORDER BY part_ref,part_name,quantity,to_reorder) FROM public.intervention_parts WHERE intervention_id=v_id AND concession_id=v_concession),'[]'::jsonb)
         IS DISTINCT FROM coalesce((SELECT jsonb_agg(jsonb_build_array(btrim(x.part_ref),coalesce(btrim(x.part_name),''),greatest(coalesce(x.quantity,1),1),coalesce(x.to_reorder,false)) ORDER BY btrim(x.part_ref),coalesce(btrim(x.part_name),''),greatest(coalesce(x.quantity,1),1),coalesce(x.to_reorder,false)) FROM jsonb_to_recordset(coalesce(p_parts,'[]'::jsonb)) AS x(part_ref text,part_name text,quantity integer,to_reorder boolean)),'[]'::jsonb);
    update public.interventions set equipement_id=p_equipement_id, equipement_ids=case when p_equipement_id is null then '{}'::uuid[] else array[p_equipement_id] end,
      date=p_date,type=p_type,tech_name=p_tech_name,duration_minutes=p_duration_minutes,
      problem_description=case when p_type='depannage' then coalesce(p_problem_description,'') else '' end,
      work_done=coalesce(p_work_done,''),maintenance_remarks=case when p_type='preventif' then coalesce(p_maintenance_remarks,'') else '' end,
      preventive_visit_number=case when p_type='preventif' then p_visit_number end,
      photo_urls=v_photos,is_on_call=v_astreinte,start_time=nullif(btrim(coalesce(p_start_time,'')),''),end_time=nullif(btrim(coalesce(p_end_time,'')),''),
      modified_after_erp=modified_after_erp OR (processed_erp AND v_modifie), processed_erp=processed_erp AND NOT v_modifie
    where id=v_id and concession_id=v_concession;
    delete from public.intervention_parts where intervention_id=v_id and concession_id=v_concession;
    delete from public.on_call_entries where intervention_id=v_id and concession_id=v_concession;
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
    select f.name into v_ferme from public.equipements e join public.fermes f on f.id = e.ferme_id where e.id = p_equipement_id;
    insert into public.on_call_entries (tech_id, tech_name, intervention_id, ferme_name, entry_date, start_time, end_time, duration_minutes, period_type, reason)
    select auth.uid(), coalesce(btrim(p_tech_name), ''), v_id, coalesce(v_ferme, ''), x.entry_date, coalesce(x.start_time, ''), coalesce(x.end_time, ''),
           least(greatest(coalesce(x.duration_minutes, 0), 0), 2880), x.period_type, left(coalesce(btrim(p_on_call_reason), ''), 500)
    from jsonb_to_recordset(coalesce(p_on_call_entries, '[]'::jsonb))
      as x(entry_date date, start_time text, end_time text, duration_minutes integer, period_type text);
  end if;

  return v_id;
end;
$function$;
REVOKE ALL ON FUNCTION public.creer_intervention_astreinte(uuid,uuid,date,text,text,integer,text,text,text,jsonb,integer,text[],text,boolean,text,text,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.creer_intervention_astreinte(uuid,uuid,date,text,text,integer,text,text,text,jsonb,integer,text[],text,boolean,text,text,jsonb,text) TO authenticated,service_role;

-- Aucun appel de ces trois fonctions dans le code applicatif ; suppression sans CASCADE.
DROP FUNCTION IF EXISTS public.creer_intervention_suivie(uuid,uuid,date,text,text,integer,text,text,text,jsonb,integer,text[],text);
DROP FUNCTION IF EXISTS public.creer_intervention(uuid,date,text,text,integer,text,text,text,jsonb);
DROP FUNCTION IF EXISTS public.modifier_horaires_intervention(uuid,boolean,text,text,text,jsonb);
NOTIFY pgrst,'reload schema';
COMMIT;
