-- Liste des conversations en UNE requête : fils accessibles, dernier message et nombre exact de non lus.
-- Ne crée ni ne modifie aucune table. Réexécutable. À lancer en entier dans l'éditeur SQL Supabase.
-- Tant qu'il n'est pas lancé, la messagerie continue de fonctionner comme avant (une ou deux requêtes par fil).
--
-- Sécurité : la fonction fait confiance à la concession et au compte reçus ; elle n'est donc exécutable que
-- par le serveur (service_role), qui les vérifie avec les droits de l'appelant avant de l'appeler.

BEGIN;

CREATE OR REPLACE FUNCTION public.chat_liste_conversations(
  p_concession_id uuid,
  p_user_id uuid,
  p_techniciens boolean,
  p_lus jsonb,
  p_titre_general text
)
RETURNS TABLE (
  salon_id uuid,
  type text,
  autre_id uuid,
  autre_nom text,
  dernier_corps text,
  dernier_date timestamptz,
  dernier_auteur_id uuid,
  dernier_auteur_nom text,
  non_lus integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH canaux AS (
    -- Le plus ancien canal fait foi si deux ont été créés en même temps.
    (SELECT r.id, 'general'::text AS type, NULL::uuid AS autre_id, r.created_at, 1 AS rang
       FROM public.chat_rooms r
      WHERE r.concession_id = p_concession_id AND r.kind = 'direct' AND r.title = p_titre_general
      ORDER BY r.created_at, r.id
      LIMIT 1)
    UNION ALL
    (SELECT r.id, 'technicians'::text, NULL::uuid, r.created_at, 2
       FROM public.chat_rooms r
      WHERE p_techniciens AND r.concession_id = p_concession_id AND r.kind = 'technicians'
      ORDER BY r.created_at, r.id
      LIMIT 1)
  ),
  directs AS (
    -- Un seul fil par interlocuteur : le plus ancien.
    SELECT DISTINCT ON (a.user_id) r.id, 'direct'::text AS type, a.user_id AS autre_id, r.created_at, 3 AS rang
      FROM public.chat_members m
      JOIN public.chat_rooms r
        ON r.id = m.room_id AND r.kind = 'direct' AND r.title IS NULL AND r.concession_id = p_concession_id
      LEFT JOIN LATERAL (
        SELECT x.user_id FROM public.chat_members x
         WHERE x.room_id = r.id AND x.user_id <> p_user_id
         ORDER BY x.user_id
         LIMIT 1
      ) a ON true
     WHERE m.user_id = p_user_id
     ORDER BY a.user_id, r.created_at, r.id
  ),
  fils AS (
    SELECT * FROM canaux
    UNION ALL
    SELECT * FROM directs
  )
  SELECT
    f.id,
    f.type,
    f.autre_id,
    pa.full_name,
    d.body,
    d.created_at,
    d.sender_id,
    pd.full_name,
    CASE
      -- Comparaison à la milliseconde, comme le faisait le serveur.
      WHEN d.created_at IS NULL
        OR (l.depuis IS NOT NULL AND date_trunc('milliseconds', d.created_at) <= date_trunc('milliseconds', l.depuis))
      THEN 0
      ELSE (
        SELECT count(*)::integer FROM public.chat_messages n
         WHERE n.room_id = f.id AND n.sender_id <> p_user_id AND (l.depuis IS NULL OR n.created_at > l.depuis)
      )
    END
  FROM fils f
  CROSS JOIN LATERAL (SELECT (p_lus ->> f.id::text)::timestamptz AS depuis) l
  LEFT JOIN LATERAL (
    SELECT c.body, c.created_at, c.sender_id FROM public.chat_messages c
     WHERE c.room_id = f.id
     ORDER BY c.created_at DESC
     LIMIT 1
  ) d ON true
  LEFT JOIN public.profiles pa ON pa.id = f.autre_id
  LEFT JOIN public.profiles pd ON pd.id = d.sender_id
  ORDER BY f.rang, f.created_at, f.id;
$$;

REVOKE ALL ON FUNCTION public.chat_liste_conversations(uuid, uuid, boolean, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_liste_conversations(uuid, uuid, boolean, jsonb, text) TO service_role;

COMMIT;

-- Signale la nouvelle fonction à l'API sans attendre.
NOTIFY pgrst, 'reload schema';
