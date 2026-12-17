ALTER TABLE public.fermes
  ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone_secondary text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS gate_code text NOT NULL DEFAULT '';

ALTER TABLE public.parts_catalog
  ADD COLUMN IF NOT EXISTS old_refs text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.creer_ferme_complete(
  p_name text, p_city text, p_phone text, p_access_notes text,
  p_smart_gates_count integer, p_farm_options text[], p_robots jsonb, p_create_gates boolean,
  p_address text, p_phone_secondary text, p_gate_code text
) RETURNS uuid
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
declare
  v_id uuid;
begin
  v_id := public.creer_ferme_equipee(p_name, p_city, p_phone, p_access_notes, p_smart_gates_count, p_farm_options, p_robots, p_create_gates);
  update public.fermes
     set address = coalesce(btrim(p_address), ''),
         phone_secondary = coalesce(btrim(p_phone_secondary), ''),
         gate_code = coalesce(btrim(p_gate_code), '')
   where id = v_id;
  return v_id;
end;
$$;

REVOKE ALL ON FUNCTION public.creer_ferme_complete(text, text, text, text, integer, text[], jsonb, boolean, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creer_ferme_complete(text, text, text, text, integer, text[], jsonb, boolean, text, text, text) TO authenticated, service_role;