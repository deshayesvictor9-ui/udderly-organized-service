-- fermes : infos réseau & DelPro
ALTER TABLE public.fermes ADD COLUMN IF NOT EXISTS ip_plan text NOT NULL DEFAULT '';
ALTER TABLE public.fermes ADD COLUMN IF NOT EXISTS server_ip text NOT NULL DEFAULT '';
ALTER TABLE public.fermes ADD COLUMN IF NOT EXISTS software_version text NOT NULL DEFAULT '';
ALTER TABLE public.fermes ADD CONSTRAINT fermes_reseau_longueur CHECK (char_length(ip_plan) <= 200 AND char_length(server_ip) <= 200 AND char_length(software_version) <= 200);

-- equipements : carte d'identité technique
ALTER TABLE public.equipements ADD COLUMN IF NOT EXISTS generation text;
ALTER TABLE public.equipements ADD COLUMN IF NOT EXISTS orientation text;
ALTER TABLE public.equipements ADD COLUMN IF NOT EXISTS options text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.equipements ADD CONSTRAINT equipements_generation_check CHECK (generation IS NULL OR generation IN ('Avant 2021','2021-2022','2023-juin 2025','Après juin 2025','VMS Classic'));
ALTER TABLE public.equipements ADD CONSTRAINT equipements_orientation_check CHECK (orientation IS NULL OR orientation IN ('Gauche (L)','Droite (R)'));
ALTER TABLE public.equipements ADD CONSTRAINT equipements_options_check CHECK (options <@ ARRAY['FRM actif','SBF Vapeur','PCF','OCC','HN100 / HN500','TCA','Litière sable']::text[]);

-- Catégories simplifiées : 2 choix
ALTER TABLE public.equipements DROP CONSTRAINT IF EXISTS equipements_category_check;
UPDATE public.equipements SET category = 'Station de traite' WHERE category = 'Robot de traite';
UPDATE public.equipements SET category = 'Autre' WHERE category NOT IN ('Station de traite', 'Autre');
ALTER TABLE public.equipements ADD CONSTRAINT equipements_category_check CHECK (category IN ('Station de traite', 'Autre'));
ALTER TABLE public.equipements ALTER COLUMN category SET DEFAULT 'Station de traite';

-- Bibliothèque de documents techniques
CREATE TABLE IF NOT EXISTS public.technical_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concession_id uuid NOT NULL DEFAULT public.current_concession_id() REFERENCES public.concessions(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  file_url text NOT NULL,
  file_path text NOT NULL CHECK (char_length(file_path) <= 500),
  target_category text NOT NULL DEFAULT 'Toutes' CHECK (target_category IN ('Toutes', 'Station de traite', 'Autre')),
  target_generations text[] NOT NULL DEFAULT '{}' CHECK (target_generations <@ ARRAY['Avant 2021','2021-2022','2023-juin 2025','Après juin 2025','VMS Classic']::text[]),
  required_option text CHECK (required_option IS NULL OR required_option IN ('FRM actif','SBF Vapeur','PCF','OCC','HN100 / HN500','TCA','Litière sable')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS technical_docs_concession_id_idx ON public.technical_docs (concession_id);

GRANT SELECT, DELETE ON public.technical_docs TO authenticated;
GRANT INSERT (title, file_url, file_path, target_category, target_generations, required_option) ON public.technical_docs TO authenticated;
GRANT UPDATE (title, target_category, target_generations, required_option) ON public.technical_docs TO authenticated;
GRANT ALL ON public.technical_docs TO service_role;

ALTER TABLE public.technical_docs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read docs" ON public.technical_docs FOR SELECT TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()));
CREATE POLICY "Admins add docs" ON public.technical_docs FOR INSERT TO authenticated
  WITH CHECK (
    concession_id = (SELECT public.current_concession_id())
    AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
    AND file_path LIKE (SELECT public.current_concession_id())::text || '/%'
  );
CREATE POLICY "Admins update docs" ON public.technical_docs FOR UPDATE TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()) AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  WITH CHECK (concession_id = (SELECT public.current_concession_id()) AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role));
CREATE POLICY "Admins delete docs" ON public.technical_docs FOR DELETE TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()) AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role));

-- Fichiers PDF : un dossier par concession
CREATE POLICY "Technical docs: members read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'technical-docs' AND (storage.foldername(name))[1] = (SELECT public.current_concession_id())::text);
CREATE POLICY "Technical docs: admins upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'technical-docs' AND (storage.foldername(name))[1] = (SELECT public.current_concession_id())::text AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role));
CREATE POLICY "Technical docs: admins delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'technical-docs' AND (storage.foldername(name))[1] = (SELECT public.current_concession_id())::text AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role));