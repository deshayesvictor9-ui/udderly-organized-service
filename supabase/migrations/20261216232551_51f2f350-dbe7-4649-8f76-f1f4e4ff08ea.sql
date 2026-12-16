-- fermes
ALTER TABLE public.fermes ADD COLUMN IF NOT EXISTS smart_gates_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.fermes ADD COLUMN IF NOT EXISTS farm_options text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.fermes ADD CONSTRAINT fermes_smart_gates_check CHECK (smart_gates_count BETWEEN 0 AND 50);
ALTER TABLE public.fermes ADD CONSTRAINT fermes_farm_options_check CHECK (farm_options <@ ARRAY['HN','RePro','OCC','MCA','SBF Vapeur','FRM','Antenne ID Multi']::text[]);

-- equipements
ALTER TABLE public.equipements ADD COLUMN IF NOT EXISTS robot_model text;
ALTER TABLE public.equipements DROP CONSTRAINT IF EXISTS equipements_generation_check;
ALTER TABLE public.equipements DROP CONSTRAINT IF EXISTS equipements_options_check;

UPDATE public.equipements SET robot_model = 'VMS Classic', generation = NULL WHERE generation = 'VMS Classic';
UPDATE public.equipements SET robot_model = 'VMS V300', generation = CASE WHEN generation = 'Avant 2021' THEN '2018-2020 (Avant 2021)' ELSE generation END
  WHERE generation IN ('Avant 2021', '2021-2022', '2023-juin 2025', 'Après juin 2025');
UPDATE public.equipements SET options = ARRAY(
  SELECT CASE o WHEN 'FRM actif' THEN 'FRM' WHEN 'HN100 / HN500' THEN 'HN' WHEN 'TCA' THEN 'MCA' ELSE o END
  FROM unnest(options) AS o WHERE o NOT IN ('PCF', 'Litière sable')
) WHERE options <> '{}';

ALTER TABLE public.equipements ADD CONSTRAINT equipements_robot_model_check CHECK (robot_model IS NULL OR robot_model IN ('VMS Classic', 'VMS V300'));
ALTER TABLE public.equipements ADD CONSTRAINT equipements_generation_check CHECK (generation IS NULL OR generation IN ('2006-2011','2012-2013','2014-2015','2016-2017','2018-2020 (Avant 2021)','2021-2022','2023-juin 2025','Après juin 2025'));
ALTER TABLE public.equipements ADD CONSTRAINT equipements_options_check CHECK (options <@ ARRAY['HN','RePro','OCC','MCA','SBF Vapeur','FRM','Antenne ID Multi']::text[]);

-- technical_docs
ALTER TABLE public.technical_docs ADD COLUMN IF NOT EXISTS target_model text NOT NULL DEFAULT 'Tous';
ALTER TABLE public.technical_docs DROP CONSTRAINT IF EXISTS technical_docs_required_option_check;
ALTER TABLE public.technical_docs DROP CONSTRAINT IF EXISTS technical_docs_target_generations_check;

UPDATE public.technical_docs SET target_model = 'VMS Classic' WHERE 'VMS Classic' = ANY (target_generations);
UPDATE public.technical_docs SET target_generations = ARRAY(
  SELECT CASE g WHEN 'Avant 2021' THEN '2018-2020 (Avant 2021)' ELSE g END FROM unnest(target_generations) AS g WHERE g <> 'VMS Classic'
) WHERE target_generations <> '{}';
UPDATE public.technical_docs SET required_option = CASE required_option
    WHEN 'FRM actif' THEN 'FRM' WHEN 'HN100 / HN500' THEN 'HN' WHEN 'TCA' THEN 'MCA' WHEN 'PCF' THEN NULL WHEN 'Litière sable' THEN NULL ELSE required_option END
  WHERE required_option IS NOT NULL;

ALTER TABLE public.technical_docs ADD CONSTRAINT technical_docs_target_model_check CHECK (target_model IN ('Tous', 'VMS Classic', 'VMS V300'));
ALTER TABLE public.technical_docs ADD CONSTRAINT technical_docs_target_generations_check CHECK (target_generations <@ ARRAY['2006-2011','2012-2013','2014-2015','2016-2017','2018-2020 (Avant 2021)','2021-2022','2023-juin 2025','Après juin 2025']::text[]);
ALTER TABLE public.technical_docs ADD CONSTRAINT technical_docs_required_option_check CHECK (required_option IS NULL OR required_option IN ('Porte intelligente','HN','RePro','OCC','MCA','SBF Vapeur','FRM','Antenne ID Multi'));
GRANT INSERT (target_model), UPDATE (target_model) ON public.technical_docs TO authenticated;

-- Ferme + parc de robots : tout ou rien, avec les droits de l'appelant (RLS appliquée).
CREATE OR REPLACE FUNCTION public.creer_ferme_equipee(
  p_name text, p_city text, p_phone text, p_access_notes text,
  p_smart_gates_count integer, p_farm_options text[], p_robots jsonb, p_create_gates boolean
) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
declare
  v_id uuid;
  v_portes integer := greatest(coalesce(p_smart_gates_count, 0), 0);
begin
  if jsonb_array_length(coalesce(p_robots, '[]'::jsonb)) > 30 then
    raise exception 'Trop de robots';
  end if;

  insert into public.fermes (name, city, phone, access_notes, smart_gates_count, farm_options)
  values (btrim(p_name), coalesce(btrim(p_city), ''), coalesce(btrim(p_phone), ''), coalesce(btrim(p_access_notes), ''), v_portes, coalesce(p_farm_options, '{}'))
  returning id into v_id;

  insert into public.equipements (ferme_id, name, category, robot_model, generation, orientation)
  select v_id, btrim(x.name), 'Station de traite', x.robot_model, nullif(x.generation, ''), nullif(x.orientation, '')
  from jsonb_to_recordset(coalesce(p_robots, '[]'::jsonb)) with ordinality
    as x(name text, robot_model text, generation text, orientation text, rang bigint)
  where coalesce(btrim(x.name), '') <> ''
  order by x.rang;

  if coalesce(p_create_gates, false) and v_portes > 0 then
    insert into public.equipements (ferme_id, name, category) values (v_id, 'Portes intelligentes', 'Autre');
  end if;

  return v_id;
end;
$$;
REVOKE ALL ON FUNCTION public.creer_ferme_equipee(text, text, text, text, integer, text[], jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_ferme_equipee(text, text, text, text, integer, text[], jsonb, boolean) TO authenticated, service_role;