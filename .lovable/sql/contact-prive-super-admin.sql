-- À exécuter dans l'éditeur SQL Supabase. Aucune table existante n'est modifiée.
BEGIN;
CREATE TABLE public.support_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  concession_id uuid NOT NULL REFERENCES public.concessions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id, concession_id)
);
GRANT SELECT, INSERT ON public.support_threads TO authenticated;
GRANT ALL ON public.support_threads TO service_role;
ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_threads_read ON public.support_threads FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());
CREATE POLICY support_threads_create ON public.support_threads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND concession_id = (SELECT p.concession_id FROM public.profiles p WHERE p.id = auth.uid()));
CREATE INDEX support_threads_concession_idx ON public.support_threads(concession_id);
CREATE TABLE public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL,
  concession_id uuid NOT NULL,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK(length(body) BETWEEN 1 AND 6000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(thread_id,concession_id) REFERENCES public.support_threads(id,concession_id) ON DELETE CASCADE
);
GRANT SELECT, INSERT ON public.support_messages TO authenticated;
GRANT ALL ON public.support_messages TO service_role;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_messages_read ON public.support_messages FOR SELECT TO authenticated
  USING (EXISTS(SELECT 1 FROM public.support_threads t WHERE t.id = thread_id AND t.concession_id = support_messages.concession_id AND (t.user_id = auth.uid() OR public.is_super_admin())));
CREATE POLICY support_messages_create ON public.support_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND EXISTS(SELECT 1 FROM public.support_threads t WHERE t.id = thread_id AND t.concession_id = support_messages.concession_id AND (t.user_id = auth.uid() OR public.is_super_admin())));
CREATE INDEX support_messages_thread_date_idx ON public.support_messages(thread_id,created_at DESC);
CREATE INDEX support_messages_concession_idx ON public.support_messages(concession_id);
CREATE INDEX support_messages_sender_idx ON public.support_messages(sender_id);
COMMIT;
