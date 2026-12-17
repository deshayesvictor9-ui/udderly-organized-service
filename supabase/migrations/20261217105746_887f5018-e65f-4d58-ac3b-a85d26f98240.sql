CREATE OR REPLACE FUNCTION public.modifier_horaires_intervention(p_id uuid, p_is_on_call boolean, p_start_time text, p_end_time text, p_reason text, p_entries jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare v_i public.interventions%rowtype; v_ferme text;
begin
 select * into v_i from public.interventions where id=p_id and concession_id=public.current_concession_id();
 if v_i.id is null or v_i.tech_id is null or not (v_i.tech_id=auth.uid() or public.has_role(auth.uid(),'admin')) then raise exception 'Modification non autorisée'; end if;
 if jsonb_array_length(coalesce(p_entries,'[]'::jsonb))>10 then raise exception 'Trop de lignes'; end if;
 update public.interventions set is_on_call=coalesce(p_is_on_call,false), start_time=nullif(btrim(coalesce(p_start_time,'')),''), end_time=nullif(btrim(coalesce(p_end_time,'')), '') where id=v_i.id;
 delete from public.on_call_entries where intervention_id=v_i.id and concession_id=v_i.concession_id;
 if coalesce(p_is_on_call,false) then
 select f.name into v_ferme from public.equipements e join public.fermes f on f.id=e.ferme_id and f.concession_id=e.concession_id where e.id=v_i.equipement_id;
 insert into public.on_call_entries(concession_id,tech_id,tech_name,intervention_id,ferme_name,entry_date,start_time,end_time,duration_minutes,period_type,reason)
 select v_i.concession_id,v_i.tech_id,v_i.tech_name,v_i.id,coalesce(v_ferme,''),x.entry_date,coalesce(x.start_time,''),coalesce(x.end_time,''),greatest(coalesce(x.duration_minutes,0),0),x.period_type,left(coalesce(p_reason,''),500)
 from jsonb_to_recordset(coalesce(p_entries,'[]'::jsonb)) as x(entry_date date,start_time text,end_time text,duration_minutes integer,period_type text);
 end if;
end; $$;
REVOKE ALL ON FUNCTION public.modifier_horaires_intervention(uuid,boolean,text,text,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.modifier_horaires_intervention(uuid,boolean,text,text,text,jsonb) TO authenticated,service_role;