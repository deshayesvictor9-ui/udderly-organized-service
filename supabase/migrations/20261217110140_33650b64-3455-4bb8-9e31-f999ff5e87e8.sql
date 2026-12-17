CREATE OR REPLACE FUNCTION public.proteger_horaires_intervention() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
begin
 if (new.is_on_call is distinct from old.is_on_call or new.start_time is distinct from old.start_time or new.end_time is distinct from old.end_time)
 and auth.uid() is not null and not (old.tech_id=auth.uid() or public.has_role(auth.uid(),'admin')) then
 raise exception 'Seuls le technicien et l''admin modifient les horaires';
 end if;
 return new;
end; $$;
REVOKE ALL ON FUNCTION public.proteger_horaires_intervention() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER proteger_horaires_intervention BEFORE UPDATE ON public.interventions FOR EACH ROW EXECUTE FUNCTION public.proteger_horaires_intervention();