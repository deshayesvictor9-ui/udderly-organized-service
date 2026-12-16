ALTER TABLE public.interventions ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS interventions_request_id_key ON public.interventions (concession_id, request_id) WHERE request_id IS NOT NULL;

DROP FUNCTION IF EXISTS public.creer_intervention_suivie(uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text);

CREATE OR REPLACE FUNCTION public.creer_intervention_suivie(
  p_request_id uuid,
  p_equipement_id uuid, p_date date, p_type text, p_tech_name text, p_duration_minutes integer,
  p_problem_description text, p_work_done text, p_maintenance_remarks text, p_parts jsonb,
  p_visit_number integer, p_photo_urls text[], p_followup text
) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
declare
  v_id uuid;
  v_photos text[] := coalesce(p_photo_urls, '{}');
  v_dossier text := public.current_concession_id()::text || '/';
begin
  if p_request_id is null then
    raise exception 'Identifiant d''envoi manquant';
  end if;
  -- Même envoi rejoué (réponse perdue) : on renvoie l'intervention déjà enregistrée, sans rien doubler.
  select id into v_id from public.interventions
  where request_id = p_request_id and concession_id = public.current_concession_id();
  if v_id is not null then
    return v_id;
  end if;

  if exists (select 1 from unnest(v_photos) as p(chemin) where left(p.chemin, length(v_dossier)) <> v_dossier or p.chemin like '%..%') then
    raise exception 'Photo hors du dossier de la concession';
  end if;

  insert into public.interventions
    (request_id, equipement_id, tech_id, tech_name, date, type, duration_minutes, problem_description, work_done, maintenance_remarks, preventive_visit_number, photo_urls)
  values (
    p_request_id, p_equipement_id, auth.uid(), p_tech_name, p_date, p_type,
    case when p_type = 'depannage' then p_duration_minutes end,
    case when p_type = 'depannage' then coalesce(p_problem_description, '') else '' end,
    coalesce(p_work_done, ''),
    case when p_type = 'preventif' then coalesce(p_maintenance_remarks, '') else '' end,
    case when p_type = 'preventif' then p_visit_number end,
    v_photos
  )
  returning id into v_id;

  insert into public.intervention_parts (intervention_id, part_ref, part_name, quantity, to_reorder)
  select v_id, trim(x.part_ref), coalesce(trim(x.part_name), ''), greatest(coalesce(x.quantity, 1), 1), coalesce(x.to_reorder, false)
  from jsonb_to_recordset(coalesce(p_parts, '[]'::jsonb))
    as x(part_ref text, part_name text, quantity integer, to_reorder boolean)
  where coalesce(trim(x.part_ref), '') <> '';

  if coalesce(btrim(p_followup), '') <> '' then
    insert into public.equipment_followups (equipement_id, source_intervention_id, description, created_by_name)
    values (p_equipement_id, v_id, btrim(p_followup), coalesce(btrim(p_tech_name), ''));
  end if;

  return v_id;
end;
$$;
REVOKE ALL ON FUNCTION public.creer_intervention_suivie(uuid, uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_intervention_suivie(uuid, uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text) TO authenticated, service_role;