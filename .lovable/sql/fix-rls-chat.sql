-- Durcit les accès à la messagerie (chat_rooms, chat_members, chat_messages).
-- À exécuter en entier dans l'éditeur SQL Supabase, après corrections-critiques-v3.sql.
-- Transactionnel et réexécutable. Aucune donnée n'est lue, modifiée ni supprimée.
--
-- L'application passe par le serveur (rôle service_role, chat.server.ts) : les navigateurs n'ont aucun droit
-- sur ces tables. Les règles ci-dessous protègent aussi les conversations si un droit était rendu un jour.
BEGIN;

-- Ce compte a-t-il accès à ce salon ? Mêmes règles que salonAutorise() dans chat.server.ts.
-- SECURITY DEFINER : une règle de chat_members ne peut pas relire chat_members sans boucle infinie.
CREATE OR REPLACE FUNCTION public.chat_acces_salon(p_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT public.compte_actif()
       AND r.concession_id = public.current_concession_id()
       AND CASE
         -- Canal Techniciens : techniciens et Super-Admin, pas les admins ni le secrétariat.
         WHEN r.kind = 'technicians' THEN public.has_role(auth.uid(), 'tech'::public.app_role) OR public.is_super_admin()
         -- Canal Général : toute la concession.
         WHEN r.kind = 'direct' AND r.title = 'Chat Général' THEN true
         -- Message privé : seulement ses membres.
         WHEN r.kind = 'direct' THEN EXISTS (SELECT 1 FROM public.chat_members m WHERE m.room_id = r.id AND m.user_id = auth.uid())
         ELSE false
       END
      FROM public.chat_rooms r
     WHERE r.id = p_room_id
  ), false)
$$;

-- Ajout d'un membre : seul le créateur d'un message privé encore vide, pour lui-même et un seul collègue
-- de la concession. Personne ne peut s'inviter dans la conversation d'un autre.
CREATE OR REPLACE FUNCTION public.chat_peut_ajouter_membre(p_room_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.compte_actif()
     AND EXISTS (
       SELECT 1 FROM public.chat_rooms r
        WHERE r.id = p_room_id AND r.kind = 'direct' AND r.title IS NULL
          AND r.created_by = auth.uid() AND r.concession_id = public.current_concession_id())
     AND (p_user_id = auth.uid() OR (
       EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id AND p.concession_id = public.current_concession_id() AND p.actif)
       AND NOT EXISTS (SELECT 1 FROM public.chat_members m WHERE m.room_id = p_room_id AND m.user_id <> auth.uid() AND m.user_id <> p_user_id)))
     AND NOT EXISTS (SELECT 1 FROM public.chat_messages n WHERE n.room_id = p_room_id)
$$;

REVOKE ALL ON FUNCTION public.chat_acces_salon(uuid), public.chat_peut_ajouter_membre(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_acces_salon(uuid), public.chat_peut_ajouter_membre(uuid, uuid) TO authenticated, service_role;

-- Droits minimaux : rien pour les navigateurs, lecture et écriture pour le serveur seul.
REVOKE ALL ON public.chat_rooms, public.chat_members, public.chat_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_rooms, public.chat_members, public.chat_messages TO service_role;

ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Anciennes règles trop larges (les règles « Compte actif requis » restent en place).
DROP POLICY IF EXISTS chat_rooms_concession ON public.chat_rooms;
DROP POLICY IF EXISTS chat_members_access ON public.chat_members;
DROP POLICY IF EXISTS chat_messages_access ON public.chat_messages;

-- Salons. Les canaux Général et Techniciens ne sont créés que par le serveur.
DROP POLICY IF EXISTS chat_rooms_select ON public.chat_rooms;
CREATE POLICY chat_rooms_select ON public.chat_rooms FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND public.chat_acces_salon(id));

DROP POLICY IF EXISTS chat_rooms_insert ON public.chat_rooms;
CREATE POLICY chat_rooms_insert ON public.chat_rooms FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
              AND created_by = (SELECT auth.uid()) AND kind = 'direct' AND title IS NULL);

DROP POLICY IF EXISTS chat_rooms_update ON public.chat_rooms;
CREATE POLICY chat_rooms_update ON public.chat_rooms FOR UPDATE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND created_by = (SELECT auth.uid()) AND kind = 'direct' AND title IS NULL
         AND public.chat_acces_salon(id))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
              AND created_by = (SELECT auth.uid()) AND kind = 'direct' AND title IS NULL);

-- Supprimer un salon efface ses messages : impossible dès qu'un autre y a écrit.
DROP POLICY IF EXISTS chat_rooms_delete ON public.chat_rooms;
CREATE POLICY chat_rooms_delete ON public.chat_rooms FOR DELETE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND created_by = (SELECT auth.uid()) AND kind = 'direct' AND title IS NULL
         AND public.chat_acces_salon(id)
         AND NOT EXISTS (SELECT 1 FROM public.chat_messages n WHERE n.room_id = chat_rooms.id AND n.sender_id <> (SELECT auth.uid())));

-- Membres. La concession du salon est vérifiée dans les deux fonctions ci-dessus.
DROP POLICY IF EXISTS chat_members_select ON public.chat_members;
CREATE POLICY chat_members_select ON public.chat_members FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND public.chat_acces_salon(room_id));

DROP POLICY IF EXISTS chat_members_insert ON public.chat_members;
CREATE POLICY chat_members_insert ON public.chat_members FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.compte_actif()) AND public.chat_peut_ajouter_membre(room_id, user_id));

DROP POLICY IF EXISTS chat_members_update ON public.chat_members;
CREATE POLICY chat_members_update ON public.chat_members FOR UPDATE TO authenticated
  USING ((SELECT public.compte_actif()) AND user_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id))
  WITH CHECK ((SELECT public.compte_actif()) AND user_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id));

DROP POLICY IF EXISTS chat_members_delete ON public.chat_members;
CREATE POLICY chat_members_delete ON public.chat_members FOR DELETE TO authenticated
  USING ((SELECT public.compte_actif()) AND user_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id));

-- Messages. Chacun n'écrit, ne modifie et ne supprime que les siens.
DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages FOR SELECT TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND public.chat_acces_salon(room_id));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
              AND sender_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id));

DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
CREATE POLICY chat_messages_update ON public.chat_messages FOR UPDATE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND sender_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id))
  WITH CHECK ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
              AND sender_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id));

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages FOR DELETE TO authenticated
  USING ((SELECT public.compte_actif()) AND concession_id = (SELECT public.current_concession_id())
         AND sender_id = (SELECT auth.uid()) AND public.chat_acces_salon(room_id));

COMMIT;
