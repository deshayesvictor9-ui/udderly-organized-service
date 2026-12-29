-- Corrections critiques Lait's Track. Exécuter en entier avant publication.
BEGIN;
ALTER TABLE public.interventions ADD COLUMN IF NOT EXISTS revision_brouillon integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
ALTER TABLE public.on_call_relay ADD COLUMN IF NOT EXISTS releve_heure text NOT NULL DEFAULT '08:00' CHECK (releve_heure ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
CREATE INDEX IF NOT EXISTS chat_messages_room_date_idx ON public.chat_messages(room_id,created_at DESC);
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
DROP POLICY IF EXISTS "Members delete from catalog" ON public.parts_catalog;
DROP POLICY IF EXISTS "Managers delete catalog" ON public.parts_catalog;
CREATE POLICY "Managers delete catalog" ON public.parts_catalog FOR DELETE TO authenticated USING (concession_id=public.current_concession_id() AND (public.is_super_admin() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'secretaire')));
-- Ne jamais rouvrir les concessions « en attente » : si « six-ameliorations.sql » a déjà ajouté leur statut,
-- le filtre est conservé quand ce script est relancé.
DO $maj$
DECLARE filtre text := '';
BEGIN
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='concessions' AND column_name='statut') THEN
   filtre := ' AND c.statut <> ''en_attente''';
 END IF;
 EXECUTE 'CREATE OR REPLACE FUNCTION public.current_concession_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$ SELECT c.id FROM public.profiles p JOIN public.concessions c ON c.id=coalesce((SELECT sa.inspected_concession_id FROM public.super_admins sa WHERE sa.user_id=p.id),p.concession_id) WHERE p.id=auth.uid() AND p.actif AND c.is_active' || filtre || ' LIMIT 1 $f$';
END $maj$;

-- Protections en base : les préférences personnelles restent modifiables par les fonctions dédiées.
CREATE OR REPLACE FUNCTION public.proteger_compte_super_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cible uuid;
BEGIN
 IF TG_TABLE_NAME='profiles' THEN cible=OLD.id; ELSE cible=coalesce(OLD.user_id,NEW.user_id); END IF;
 IF EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=cible) THEN
   IF TG_TABLE_NAME='profiles' AND TG_OP='UPDATE' THEN
     IF (NEW.id,NEW.concession_id,NEW.actif) IS DISTINCT FROM (OLD.id,OLD.concession_id,OLD.actif) THEN RAISE EXCEPTION 'Compte Super-Admin protégé'; END IF;
   ELSE RAISE EXCEPTION 'Compte Super-Admin protégé'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS proteger_compte_super_admin ON public.profiles;
CREATE TRIGGER proteger_compte_super_admin BEFORE UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.proteger_compte_super_admin();
DROP TRIGGER IF EXISTS proteger_role_super_admin ON public.user_roles;
CREATE TRIGGER proteger_role_super_admin BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.proteger_compte_super_admin();

-- Même rapprochement que l'agenda : noms sans accents/parenthèses, mots triés.
CREATE OR REPLACE FUNCTION public.cle_nom_astreinte(nom text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(string_agg(mot,' ' ORDER BY mot),'') FROM regexp_split_to_table(translate(lower(regexp_replace(coalesce(nom,''),'\([^)]*\)',' ','g')),'àâäéèêëîïôöùûüç','aaaeeeeiioouuuc'),'[^a-z0-9]+') mot WHERE mot<>''
$$;
-- Remplacement et désactivation atomiques : aucun appel ne peut contourner ce contrôle.
CREATE OR REPLACE FUNCTION public.desactiver_membre_remplace(p_id uuid,p_actor uuid,p_remplacant uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_concession uuid; v_cible uuid; v_super boolean; v_nom text; v_tel text; v_programme boolean; v_jour date; v_heure text; v_nom_cible text;
BEGIN
 SELECT EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=p_actor) INTO v_super;
 SELECT concession_id INTO v_concession FROM public.profiles WHERE id=p_actor AND actif;
 IF v_super THEN SELECT coalesce(inspected_concession_id,v_concession) INTO v_concession FROM public.super_admins WHERE user_id=p_actor; END IF;
 IF v_concession IS NULL OR p_actor=p_id OR EXISTS(SELECT 1 FROM public.super_admins WHERE user_id=p_id) THEN RAISE EXCEPTION 'Compte protégé ou accès refusé'; END IF;
 IF NOT v_super AND NOT public.has_role(p_actor,'admin') THEN RAISE EXCEPTION 'Administrateur requis'; END IF;
 SELECT concession_id,full_name INTO v_cible,v_nom_cible FROM public.profiles WHERE id=p_id FOR UPDATE;
 IF v_cible IS DISTINCT FROM v_concession THEN RAISE EXCEPTION 'Membre introuvable'; END IF;
 -- Sérialise avec les écritures du planning : un ajout concurrent ne peut pas échapper au contrôle.
 LOCK TABLE public.on_call_rotation,public.on_call_overrides,public.on_call_relay IN SHARE ROW EXCLUSIVE MODE;
 SELECT coalesce((SELECT releve_heure FROM public.on_call_relay WHERE concession_id=v_concession),'08:00') INTO v_heure;
 v_jour := (now() AT TIME ZONE 'Europe/Paris')::date;
 IF to_char(now() AT TIME ZONE 'Europe/Paris','HH24:MI') < v_heure THEN v_jour:=v_jour-1; END IF;
 SELECT EXISTS(SELECT 1 FROM public.on_call_rotation WHERE concession_id=v_concession AND ((tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) OR (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>''))))
 OR EXISTS(SELECT 1 FROM public.on_call_overrides WHERE concession_id=v_concession AND week_start+6>=v_jour AND ((tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) OR (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>''))))
 OR EXISTS(SELECT 1 FROM public.on_call_relay WHERE concession_id=v_concession AND transfert_user_id=p_id AND transfert_jour>=v_jour) INTO v_programme;
 IF v_programme THEN
   SELECT full_name,regexp_replace(coalesce(telephone,''),'[[:space:].()-]','','g') INTO v_nom,v_tel FROM public.profiles
    WHERE id=p_remplacant AND id<>p_id AND concession_id=v_concession AND actif AND (public.has_role(id,'tech') OR public.has_role(id,'admin')) FOR UPDATE;
   IF v_nom IS NULL OR v_tel !~ '^\+?[0-9]{6,15}$' THEN RAISE EXCEPTION 'REMPLACANT_REQUIS'; END IF;
   UPDATE public.on_call_rotation SET tech1_id=CASE WHEN (tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN p_remplacant ELSE tech1_id END,tech1_label=CASE WHEN (tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN v_nom ELSE tech1_label END,tech2_id=CASE WHEN (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN p_remplacant ELSE tech2_id END,tech2_label=CASE WHEN (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN v_nom ELSE tech2_label END,updated_at=now() WHERE concession_id=v_concession AND ((tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) OR (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')));
   UPDATE public.on_call_overrides SET tech1_id=CASE WHEN (tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN p_remplacant ELSE tech1_id END,tech1_label=CASE WHEN (tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN v_nom ELSE tech1_label END,tech2_id=CASE WHEN (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN p_remplacant ELSE tech2_id END,tech2_label=CASE WHEN (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) THEN v_nom ELSE tech2_label END,updated_at=now() WHERE concession_id=v_concession AND week_start+6>=v_jour AND ((tech1_id=p_id OR (tech1_id IS NULL AND public.cle_nom_astreinte(tech1_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')) OR (tech2_id=p_id OR (tech2_id IS NULL AND public.cle_nom_astreinte(tech2_label)=public.cle_nom_astreinte(v_nom_cible) AND public.cle_nom_astreinte(v_nom_cible)<>'')));
   UPDATE public.on_call_relay SET transfert_user_id=p_remplacant,transfert_nom=v_nom,updated_at=now() WHERE concession_id=v_concession AND transfert_user_id=p_id AND transfert_jour>=v_jour;
 END IF;
 UPDATE public.on_call_relay SET relais_dernier_numero=NULL,relais_dernier_nom=NULL,relais_derniere_confirmation=NULL,updated_at=now() WHERE concession_id=v_concession;
 UPDATE public.profiles SET actif=false WHERE id=p_id AND concession_id=v_concession;
 DELETE FROM public.push_subscriptions WHERE user_id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.desactiver_membre_remplace(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.desactiver_membre_remplace(uuid,uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.desactiver_membre(p_id uuid,p_actor uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN PERFORM public.desactiver_membre_remplace(p_id,p_actor,NULL); END $$;
REVOKE ALL ON FUNCTION public.desactiver_membre(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.desactiver_membre(uuid,uuid) TO service_role;

-- Même un jeton déjà délivré perd l'accès : filtre restrictif sur toutes les tables publiques.
CREATE OR REPLACE FUNCTION public.compte_actif() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND actif) $$;
REVOKE ALL ON FUNCTION public.compte_actif() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.compte_actif() TO authenticated,service_role;
DO $$ DECLARE t record; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
   EXECUTE format('DROP POLICY IF EXISTS "Compte actif requis" ON public.%I',t.tablename);
   EXECUTE format('CREATE POLICY "Compte actif requis" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select public.compte_actif())) WITH CHECK ((select public.compte_actif()))',t.tablename);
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
CREATE OR REPLACE FUNCTION public.proteger_revision_brouillon() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.revision_brouillon IS DISTINCT FROM OLD.revision_brouillon AND current_user NOT IN ('postgres','service_role','supabase_admin') THEN RAISE EXCEPTION 'Révision réservée au serveur'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS proteger_revision_brouillon ON public.interventions;
CREATE TRIGGER proteger_revision_brouillon BEFORE UPDATE ON public.interventions FOR EACH ROW EXECUTE FUNCTION public.proteger_revision_brouillon();
-- La révision est invalidée AVANT les écritures d'une correction volontaire.
CREATE OR REPLACE FUNCTION public.invalider_brouillon_intervention(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.interventions SET revision_brouillon=revision_brouillon+1 WHERE id=p_id AND concession_id=public.current_concession_id() AND (tech_id=auth.uid() OR public.has_role(auth.uid(),'admin'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Correction non autorisée'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.invalider_brouillon_intervention(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.invalider_brouillon_intervention(uuid) TO authenticated,service_role;
-- Détails de création : le verrou de la ligne du rapport sérialise cette suite avec une correction.
CREATE OR REPLACE FUNCTION public.appliquer_details_pieces_creation(p_id uuid,p_lots jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.interventions%rowtype; lot jsonb;
BEGIN
 SELECT * INTO v FROM public.interventions WHERE id=p_id AND concession_id=public.current_concession_id() FOR UPDATE;
 IF v.id IS NULL OR (v.tech_id IS DISTINCT FROM auth.uid() AND NOT public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
 IF v.revision_brouillon>0 THEN RAISE EXCEPTION 'RAPPORT_MODIFIE : rechargez le rapport avant correction'; END IF;
 FOR lot IN SELECT value FROM jsonb_array_elements(p_lots) LOOP
  IF nullif(lot->'valeurs'->>'equipement_id','') IS NOT NULL AND NOT coalesce(((lot->'valeurs'->>'equipement_id')::uuid=ANY(coalesce(v.equipement_ids,'{}')) OR (lot->'valeurs'->>'equipement_id')::uuid=v.equipement_id),false) THEN RAISE EXCEPTION 'Robot non concerné'; END IF;
  UPDATE public.intervention_parts SET under_warranty=(lot->'valeurs'->>'under_warranty')::boolean,equipement_id=nullif(lot->'valeurs'->>'equipement_id','')::uuid,is_warranty_auto=(lot->'valeurs'->>'is_warranty_auto')::boolean,warranty_previous_date=nullif(lot->'valeurs'->>'warranty_previous_date','')::date WHERE intervention_id=p_id AND concession_id=v.concession_id AND id IN (SELECT value::uuid FROM jsonb_array_elements_text(lot->'ids'));
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.appliquer_details_pieces_creation(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.appliquer_details_pieces_creation(uuid,jsonb) TO authenticated,service_role;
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
    -- jamais une édition. Le formulaire de modification est le seul chemin pour corriger un rapport.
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
