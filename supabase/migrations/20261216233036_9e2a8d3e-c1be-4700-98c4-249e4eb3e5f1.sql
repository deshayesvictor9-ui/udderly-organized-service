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
  from jsonb_to_recordset(coalesce(p_robots, '[]'::jsonb))
    as x(name text, robot_model text, generation text, orientation text, rang bigint)
  where coalesce(btrim(x.name), '') <> ''
  order by x.rang;

  if coalesce(p_create_gates, false) and v_portes > 0 then
    insert into public.equipements (ferme_id, name, category) values (v_id, 'Portes intelligentes', 'Autre');
  end if;

  return v_id;
end;
$$;