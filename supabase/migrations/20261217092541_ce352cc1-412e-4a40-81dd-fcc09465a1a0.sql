ALTER TABLE public.interventions
  ADD COLUMN IF NOT EXISTS is_on_call boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS start_time text,
  ADD COLUMN IF NOT EXISTS end_time text;

DO $$ BEGIN
  ALTER TABLE public.interventions ADD CONSTRAINT interventions_horaires_check
    CHECK ((start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND (end_time IS NULL OR end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

GRANT SELECT (is_on_call, start_time, end_time), INSERT (is_on_call, start_time, end_time) ON public.interventions TO authenticated;

CREATE TABLE IF NOT EXISTS public.on_call_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concession_id uuid NOT NULL DEFAULT public.current_concession_id() REFERENCES public.concessions(id) ON DELETE CASCADE,
  tech_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tech_name text NOT NULL DEFAULT '',
  intervention_id uuid REFERENCES public.interventions(id) ON DELETE SET NULL,
  ferme_name text NOT NULL DEFAULT '',
  entry_date date NOT NULL,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL DEFAULT 0,
  period_type text NOT NULL,
  reason text NOT NULL DEFAULT '',
  sent_to_secretary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT on_call_entries_tech_concession_fkey FOREIGN KEY (tech_id, concession_id) REFERENCES public.profiles(id, concession_id) ON DELETE CASCADE,
  CONSTRAINT on_call_entries_intervention_concession_fkey FOREIGN KEY (intervention_id, concession_id) REFERENCES public.interventions(id, concession_id) ON DELETE SET NULL (intervention_id),
  CONSTRAINT on_call_entries_period_check CHECK (period_type IN ('semaine_hors_horaires', 'weekend')),
  CONSTRAINT on_call_entries_horaires_check CHECK (
    (start_time = '' OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') AND (end_time = '' OR end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  ),
  CONSTRAINT on_call_entries_duree_check CHECK (duration_minutes >= 0 AND duration_minutes <= 2880)
);

CREATE INDEX IF NOT EXISTS on_call_entries_tech_date_idx ON public.on_call_entries (concession_id, tech_id, entry_date);
CREATE INDEX IF NOT EXISTS on_call_entries_intervention_idx ON public.on_call_entries (intervention_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.on_call_entries TO authenticated;
GRANT ALL ON public.on_call_entries TO service_role;

ALTER TABLE public.on_call_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Astreintes lues par leur tech, l'admin et le secretariat" ON public.on_call_entries;
CREATE POLICY "Astreintes lues par leur tech, l'admin et le secretariat" ON public.on_call_entries
  FOR SELECT TO authenticated
  USING (
    concession_id = (SELECT public.current_concession_id())
    AND (tech_id = (SELECT auth.uid())
      OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
      OR public.has_role((SELECT auth.uid()), 'secretaire'::public.app_role))
  );

DROP POLICY IF EXISTS "Astreintes ajoutees par leur tech ou l'admin" ON public.on_call_entries;
CREATE POLICY "Astreintes ajoutees par leur tech ou l'admin" ON public.on_call_entries
  FOR INSERT TO authenticated
  WITH CHECK (
    concession_id = (SELECT public.current_concession_id())
    AND (tech_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );

DROP POLICY IF EXISTS "Astreintes modifiees par leur tech ou l'admin" ON public.on_call_entries;
CREATE POLICY "Astreintes modifiees par leur tech ou l'admin" ON public.on_call_entries
  FOR UPDATE TO authenticated
  USING (
    concession_id = (SELECT public.current_concession_id())
    AND (tech_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  )
  WITH CHECK (
    concession_id = (SELECT public.current_concession_id())
    AND (tech_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );

DROP POLICY IF EXISTS "Astreintes supprimees par leur tech ou l'admin" ON public.on_call_entries;
CREATE POLICY "Astreintes supprimees par leur tech ou l'admin" ON public.on_call_entries
  FOR DELETE TO authenticated
  USING (
    concession_id = (SELECT public.current_concession_id())
    AND (tech_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );

-- Durée calculée à partir des heures (passage après minuit compris) ; sans heures, la durée saisie est gardée.
CREATE OR REPLACE FUNCTION public.calculer_astreinte() RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
declare
  v_debut integer;
  v_fin integer;
begin
  new.start_time := coalesce(new.start_time, '');
  new.end_time := coalesce(new.end_time, '');
  if new.start_time <> '' and new.end_time <> '' then
    v_debut := split_part(new.start_time, ':', 1)::integer * 60 + split_part(new.start_time, ':', 2)::integer;
    v_fin := split_part(new.end_time, ':', 1)::integer * 60 + split_part(new.end_time, ':', 2)::integer;
    new.duration_minutes := ((v_fin - v_debut) % 1440 + 1440) % 1440;
  else
    new.duration_minutes := greatest(coalesce(new.duration_minutes, 0), 0);
  end if;
  if coalesce(btrim(new.tech_name), '') = '' then
    new.tech_name := coalesce((select full_name from public.profiles where id = new.tech_id), '');
  end if;
  new.reason := coalesce(new.reason, '');
  return new;
end;
$$;

DROP TRIGGER IF EXISTS calculer_astreinte ON public.on_call_entries;
CREATE TRIGGER calculer_astreinte BEFORE INSERT OR UPDATE ON public.on_call_entries
  FOR EACH ROW EXECUTE FUNCTION public.calculer_astreinte();

-- Intervention + pièces + photos + rappel + lignes d'astreinte, ensemble : tout ou rien, jamais de doublon.
CREATE OR REPLACE FUNCTION public.creer_intervention_astreinte(
  p_request_id uuid, p_equipement_id uuid, p_date date, p_type text, p_tech_name text, p_duration_minutes integer,
  p_problem_description text, p_work_done text, p_maintenance_remarks text, p_parts jsonb, p_visit_number integer,
  p_photo_urls text[], p_followup text,
  p_is_on_call boolean, p_start_time text, p_end_time text, p_on_call_entries jsonb, p_on_call_reason text
) RETURNS uuid
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
declare
  v_id uuid;
  v_photos text[] := coalesce(p_photo_urls, '{}');
  v_dossier text := public.current_concession_id()::text || '/';
  v_astreinte boolean := coalesce(p_is_on_call, false);
  v_ferme text;
begin
  if p_request_id is null then
    raise exception 'Identifiant d''envoi manquant';
  end if;
  select id into v_id from public.interventions
  where request_id = p_request_id and concession_id = public.current_concession_id();
  if v_id is not null then
    return v_id;
  end if;

  if exists (select 1 from unnest(v_photos) as p(chemin) where left(p.chemin, length(v_dossier)) <> v_dossier or p.chemin like '%..%') then
    raise exception 'Photo hors du dossier de la concession';
  end if;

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

  insert into public.intervention_parts (intervention_id, part_ref, part_name, quantity, to_reorder)
  select v_id, trim(x.part_ref), coalesce(trim(x.part_name), ''), greatest(coalesce(x.quantity, 1), 1), coalesce(x.to_reorder, false)
  from jsonb_to_recordset(coalesce(p_parts, '[]'::jsonb))
    as x(part_ref text, part_name text, quantity integer, to_reorder boolean)
  where coalesce(trim(x.part_ref), '') <> '';

  if coalesce(btrim(p_followup), '') <> '' then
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
$$;

REVOKE ALL ON FUNCTION public.creer_intervention_astreinte(uuid, uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text, boolean, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_intervention_astreinte(uuid, uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text, boolean, text, text, jsonb, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.calculer_astreinte() FROM PUBLIC, anon, authenticated;