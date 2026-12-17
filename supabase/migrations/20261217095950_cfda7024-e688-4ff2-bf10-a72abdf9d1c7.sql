CREATE INDEX IF NOT EXISTS on_call_entries_tech_id_idx ON public.on_call_entries (tech_id);
CREATE INDEX IF NOT EXISTS on_call_entries_tech_concession_idx ON public.on_call_entries (tech_id, concession_id);
CREATE INDEX IF NOT EXISTS on_call_entries_intervention_concession_idx ON public.on_call_entries (intervention_id, concession_id);