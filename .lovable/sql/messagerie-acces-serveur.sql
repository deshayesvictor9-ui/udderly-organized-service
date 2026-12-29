-- Archive des droits serveur pour les tables de messagerie existantes.
-- Ne crée ni ne modifie le schéma. À ne pas réexécuter pour ces correctifs.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_rooms, public.chat_members, public.chat_messages TO service_role;
