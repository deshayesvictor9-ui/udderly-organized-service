ALTER TABLE public.interventions ADD COLUMN IF NOT EXISTS preventive_visit_number integer;
ALTER TABLE public.interventions ADD COLUMN IF NOT EXISTS photo_urls text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.interventions ADD CONSTRAINT interventions_visit_number_check CHECK (preventive_visit_number IS NULL OR (preventive_visit_number BETWEEN 1 AND 12 AND type = 'preventif'));
ALTER TABLE public.interventions ADD CONSTRAINT interventions_photos_check CHECK (cardinality(photo_urls) <= 3);

CREATE TABLE IF NOT EXISTS public.equipment_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concession_id uuid NOT NULL DEFAULT public.current_concession_id() REFERENCES public.concessions(id) ON DELETE CASCADE,
  equipement_id uuid NOT NULL,
  source_intervention_id uuid,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 1000),
  created_by_name text NOT NULL DEFAULT '' CHECK (char_length(created_by_name) <= 200),
  is_done boolean NOT NULL DEFAULT false,
  done_at timestamptz,
  done_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT equipment_followups_equipement_fkey FOREIGN KEY (equipement_id, concession_id) REFERENCES public.equipements (id, concession_id) ON DELETE CASCADE,
  CONSTRAINT equipment_followups_intervention_fkey FOREIGN KEY (source_intervention_id, concession_id) REFERENCES public.interventions (id, concession_id) ON DELETE SET NULL (source_intervention_id)
);
CREATE INDEX IF NOT EXISTS equipment_followups_concession_idx ON public.equipment_followups (concession_id, is_done);
CREATE INDEX IF NOT EXISTS equipment_followups_equipement_idx ON public.equipment_followups (equipement_id, concession_id);
CREATE INDEX IF NOT EXISTS equipment_followups_intervention_idx ON public.equipment_followups (source_intervention_id, concession_id);

GRANT SELECT ON public.equipment_followups TO authenticated;
GRANT INSERT (equipement_id, source_intervention_id, description, created_by_name) ON public.equipment_followups TO authenticated;
GRANT UPDATE (is_done) ON public.equipment_followups TO authenticated;
GRANT ALL ON public.equipment_followups TO service_role;

ALTER TABLE public.equipment_followups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read followups" ON public.equipment_followups FOR SELECT TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()));
CREATE POLICY "Members create followups" ON public.equipment_followups FOR INSERT TO authenticated
  WITH CHECK (concession_id = (SELECT public.current_concession_id()));
CREATE POLICY "Members update followups" ON public.equipment_followups FOR UPDATE TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()))
  WITH CHECK (concession_id = (SELECT public.current_concession_id()));

-- Auteur par défaut, et trace de celui qui marque "fait" : inscrits par la base, jamais par le navigateur.
CREATE OR REPLACE FUNCTION public.suivre_rappel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
declare
  v_nom text;
begin
  select full_name into v_nom from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    new.description := btrim(new.description);
    if coalesce(btrim(new.created_by_name), '') = '' then
      new.created_by_name := coalesce(v_nom, '');
    end if;
    new.is_done := false;
    new.done_at := null;
    new.done_by_name := null;
  elsif new.is_done is distinct from old.is_done then
    if new.is_done then
      new.done_at := now();
      new.done_by_name := coalesce(v_nom, '');
    else
      new.done_at := null;
      new.done_by_name := null;
    end if;
  end if;
  return new;
end;
$$;
CREATE TRIGGER equipment_followups_suivi BEFORE INSERT OR UPDATE ON public.equipment_followups
  FOR EACH ROW EXECUTE FUNCTION public.suivre_rappel();

-- Intervention + pièces + photos + rappel éventuel : tout ou rien, avec les droits de l'appelant.
CREATE OR REPLACE FUNCTION public.creer_intervention_suivie(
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
  if exists (select 1 from unnest(v_photos) as p(chemin) where left(p.chemin, length(v_dossier)) <> v_dossier or p.chemin like '%..%') then
    raise exception 'Photo hors du dossier de la concession';
  end if;

  insert into public.interventions
    (equipement_id, tech_id, tech_name, date, type, duration_minutes, problem_description, work_done, maintenance_remarks, preventive_visit_number, photo_urls)
  values (
    p_equipement_id, auth.uid(), p_tech_name, p_date, p_type,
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
REVOKE ALL ON FUNCTION public.creer_intervention_suivie(uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_intervention_suivie(uuid, date, text, text, integer, text, text, text, jsonb, integer, text[], text) TO authenticated, service_role;

-- Photos d'intervention : un dossier par concession
CREATE POLICY "Intervention photos: members read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'intervention-photos' AND (storage.foldername(name))[1] = (SELECT public.current_concession_id())::text);
CREATE POLICY "Intervention photos: members upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'intervention-photos' AND (storage.foldername(name))[1] = (SELECT public.current_concession_id())::text);