ALTER FUNCTION public.modifier_horaires_intervention(uuid,boolean,text,text,text,jsonb) SECURITY INVOKER;
GRANT UPDATE (is_on_call,start_time,end_time) ON public.interventions TO authenticated;