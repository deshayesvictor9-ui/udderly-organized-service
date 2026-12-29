-- Lait's Track — six améliorations (29 décembre 2026) :
-- journal du relais d'astreinte, votes sur l'assistant IA, concessions « en attente »,
-- rôle « Conseiller en performance » et interventions « Conseil de performance ».
-- À exécuter en entier dans l'éditeur SQL Supabase. Transactionnel et réexécutable ; aucune donnée n'est supprimée.
BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Rôle « Conseiller en performance » et type d'intervention « Conseil de performance »
-- ---------------------------------------------------------------------------
-- La nouvelle valeur n'est jamais utilisée dans cette transaction (les rôles sont comparés en texte).
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'conseiller_performance';

ALTER TABLE public.interventions DROP CONSTRAINT IF EXISTS interventions_type_check;
ALTER TABLE public.interventions ADD CONSTRAINT interventions_type_check
  CHECK (type = ANY (ARRAY['depannage'::text, 'preventif'::text, 'conseil_performance'::text]));

-- ---------------------------------------------------------------------------
-- 2. Inscriptions « en attente » : les concessions existantes restent actives
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'concessions' AND column_name = 'statut') THEN
    ALTER TABLE public.concessions ADD COLUMN statut text NOT NULL DEFAULT 'active';
  END IF;
END $$;
ALTER TABLE public.concessions ALTER COLUMN statut SET DEFAULT 'en_attente';
ALTER TABLE public.concessions DROP CONSTRAINT IF EXISTS concessions_statut_check;
ALTER TABLE public.concessions ADD CONSTRAINT concessions_statut_check CHECK (statut IN ('active', 'en_attente'));

-- Un admin peut modifier sa concession depuis l'application : ni la suspension ni la validation ne lui sont ouvertes.
CREATE OR REPLACE FUNCTION public.proteger_concession()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin')
     AND NOT public.is_super_admin()
     AND (OLD.is_active IS DISTINCT FROM NEW.is_active OR OLD.statut IS DISTINCT FROM NEW.statut) THEN
    RAISE EXCEPTION 'La suspension et la validation d''une concession sont réservées au Super-Admin.';
  END IF;
  RETURN NEW;
END;
$function$;

-- Tant qu'une concession n'est pas acceptée, la base ne lui ouvre aucune donnée.
CREATE OR REPLACE FUNCTION public.current_concession_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT c.id FROM public.profiles p
  JOIN public.concessions c ON c.id = coalesce((SELECT sa.inspected_concession_id FROM public.super_admins sa WHERE sa.user_id = p.id), p.concession_id)
  WHERE p.id = auth.uid() AND p.actif AND c.is_active AND c.statut <> 'en_attente'
  LIMIT 1
$function$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS acces_onglet_conseil boolean;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS peut_creer_conseil boolean;

CREATE OR REPLACE FUNCTION public.etat_acces()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'user_id', p.id,
    'nom_complet', p.full_name,
    'role', (SELECT ur.role FROM public.user_roles AS ur WHERE ur.user_id = p.id LIMIT 1),
    'concession_id', p.concession_id,
    'concession_nom', c.name,
    'concession_active', c.is_active,
    'concession_statut', c.statut,
    -- Droits « Conseil de performance » (NULL = défaut du rôle), lus sans requête supplémentaire au démarrage.
    'acces_onglet_conseil', p.acces_onglet_conseil,
    'peut_creer_conseil', p.peut_creer_conseil,
    'est_super_admin', (sa.user_id IS NOT NULL),
    'concession_inspectee_id', sa.inspected_concession_id,
    'concession_inspectee_nom', ci.name,
    'concession_effective_id', public.current_concession_id()
  )
  INTO v_result
  FROM public.profiles AS p
  JOIN public.concessions AS c ON c.id = p.concession_id
  LEFT JOIN public.super_admins AS sa ON sa.user_id = p.id
  LEFT JOIN public.concessions AS ci ON ci.id = sa.inspected_concession_id
  WHERE p.id = (SELECT auth.uid())
  LIMIT 1;

  RETURN COALESCE(v_result, jsonb_build_object('user_id', (SELECT auth.uid()), 'error', 'Profil introuvable.'));
END;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Droits « Conseil de performance » : NULL = valeur par défaut du rôle ; modifiables par le Super-Admin seul
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.proteger_profil()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF current_user NOT IN ('postgres', 'service_role', 'supabase_admin') AND NOT public.is_super_admin() THEN
    IF OLD.concession_id IS DISTINCT FROM NEW.concession_id THEN
      RAISE EXCEPTION 'Le changement de concession est réservé au serveur ou au Super-Admin.';
    END IF;
    IF OLD.acces_onglet_conseil IS DISTINCT FROM NEW.acces_onglet_conseil OR OLD.peut_creer_conseil IS DISTINCT FROM NEW.peut_creer_conseil THEN
      RAISE EXCEPTION 'Les droits « Conseil de performance » sont réservés au Super-Admin.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- Un changement de rôle n'élargit jamais un accès : les autorisations accordées à la main repartent du défaut
-- du nouveau rôle ; les refus posés par le Super-Admin restent.
CREATE OR REPLACE FUNCTION public.conseil_au_changement_de_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    UPDATE public.profiles
       SET acces_onglet_conseil = NULLIF(acces_onglet_conseil, true), peut_creer_conseil = NULLIF(peut_creer_conseil, true)
     WHERE id = NEW.user_id AND (acces_onglet_conseil OR peut_creer_conseil);
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS conseil_au_changement_de_role ON public.user_roles;
CREATE TRIGGER conseil_au_changement_de_role AFTER UPDATE OF role ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.conseil_au_changement_de_role();

CREATE OR REPLACE FUNCTION public.droit_creer_conseil(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT coalesce(
    (SELECT coalesce(p.peut_creer_conseil, EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role::text = 'conseiller_performance'))
       FROM public.profiles p WHERE p.id = _uid AND p.actif),
    false)
$function$;
REVOKE ALL ON FUNCTION public.droit_creer_conseil(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.droit_creer_conseil(uuid) TO authenticated, service_role;

-- Même par un appel direct, un conseil ne peut être créé que par un compte autorisé.
CREATE OR REPLACE FUNCTION public.proteger_conseil()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.type = 'conseil_performance' AND auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR OLD.type IS DISTINCT FROM NEW.type THEN
      IF NOT public.droit_creer_conseil(auth.uid()) THEN
        RAISE EXCEPTION 'CONSEIL_NON_AUTORISE : ce compte ne peut pas créer de conseil de performance.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS proteger_conseil ON public.interventions;
CREATE TRIGGER proteger_conseil BEFORE INSERT OR UPDATE OF type ON public.interventions
  FOR EACH ROW EXECUTE FUNCTION public.proteger_conseil();

-- ---------------------------------------------------------------------------
-- 4. Suivi partagé des comptes-rendus envoyés au client (écrit par le serveur après un envoi réussi)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.interventions_mail (
  intervention_id uuid PRIMARY KEY,
  concession_id uuid NOT NULL REFERENCES public.concessions(id) ON DELETE CASCADE,
  destinataire text NOT NULL,
  envoye_le timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (intervention_id, concession_id) REFERENCES public.interventions(id, concession_id) ON DELETE CASCADE
);
REVOKE ALL ON public.interventions_mail FROM anon, authenticated;
GRANT SELECT ON public.interventions_mail TO authenticated;
GRANT ALL ON public.interventions_mail TO service_role;
ALTER TABLE public.interventions_mail ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Membres lisent les envois de leur concession" ON public.interventions_mail;
CREATE POLICY "Membres lisent les envois de leur concession" ON public.interventions_mail
  FOR SELECT TO authenticated
  USING (concession_id = (SELECT public.current_concession_id()) AND (SELECT public.compte_actif()));

-- ---------------------------------------------------------------------------
-- 5. Votes sur les réponses de l'assistant IA
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ia_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES public.ia_messages(id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  concession_id uuid NOT NULL REFERENCES public.concessions(id) ON DELETE CASCADE,
  vote smallint NOT NULL CHECK (vote IN (-1, 1)),
  commentaire text CHECK (commentaire IS NULL OR char_length(commentaire) <= 1000),
  -- Copie de l'échange : l'avis reste lisible même si la conversation est supprimée.
  question text NOT NULL DEFAULT '',
  reponse text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS ia_votes_recents_idx ON public.ia_votes (created_at DESC);
REVOKE ALL ON public.ia_votes FROM anon, authenticated;
GRANT SELECT ON public.ia_votes TO authenticated;
GRANT ALL ON public.ia_votes TO service_role;
ALTER TABLE public.ia_votes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Avis lus par leur auteur ou le Super-Admin" ON public.ia_votes;
CREATE POLICY "Avis lus par leur auteur ou le Super-Admin" ON public.ia_votes
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_super_admin()));

-- ---------------------------------------------------------------------------
-- 6. Supervision du relais d'astreinte (accès serveur uniquement)
-- ---------------------------------------------------------------------------
ALTER TABLE public.on_call_relay ADD COLUMN IF NOT EXISTS alerte_delai_min integer NOT NULL DEFAULT 60 CHECK (alerte_delai_min BETWEEN 15 AND 720);
ALTER TABLE public.on_call_relay ADD COLUMN IF NOT EXISTS alerte_cle text;
ALTER TABLE public.on_call_relay ADD COLUMN IF NOT EXISTS alerte_envoyee_le timestamptz;

CREATE TABLE IF NOT EXISTS public.on_call_relay_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  concession_id uuid NOT NULL REFERENCES public.concessions(id) ON DELETE CASCADE,
  recu_le timestamptz NOT NULL DEFAULT now(),
  origine text NOT NULL CHECK (origine IN ('lecture', 'confirmation')),
  statut_http integer NOT NULL,
  telephone text,
  nom text,
  attendu_telephone text,
  attendu_nom text,
  coherent boolean
);
CREATE INDEX IF NOT EXISTS on_call_relay_journal_recent_idx ON public.on_call_relay_journal (concession_id, recu_le DESC);
REVOKE ALL ON public.on_call_relay_journal FROM anon, authenticated;
GRANT ALL ON public.on_call_relay_journal TO service_role;
ALTER TABLE public.on_call_relay_journal ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
COMMIT;
