-- Facturation : « Garantie » ou « À facturer » sur chaque pièce, main-d'œuvre facturable et dépannage hors robot.
-- À exécuter en entier dans l'éditeur SQL Supabase, après rpc-modifier-intervention.sql.
-- Transactionnel et réexécutable. Aucune donnée existante n'est modifiée ni supprimée : les rapports d'avant
-- restent « sans facturation » (is_billable et is_full_billable vides).
-- Si rpc-modifier-intervention.sql est relancé un jour, relancer ensuite ce fichier.
BEGIN;

ALTER TABLE public.intervention_parts
  ADD COLUMN IF NOT EXISTS is_billable boolean,
  ADD COLUMN IF NOT EXISTS billable_labor_minutes integer NOT NULL DEFAULT 0 CHECK (billable_labor_minutes BETWEEN 0 AND 2880);

ALTER TABLE public.interventions
  ADD COLUMN IF NOT EXISTS is_full_billable boolean,
  ADD COLUMN IF NOT EXISTS non_robot_type text CHECK (char_length(non_robot_type) <= 120),
  ADD COLUMN IF NOT EXISTS non_robot_description text CHECK (char_length(non_robot_description) <= 1000),
  ADD COLUMN IF NOT EXISTS non_robot_labor_minutes integer NOT NULL DEFAULT 0 CHECK (non_robot_labor_minutes BETWEEN 0 AND 2880),
  ADD COLUMN IF NOT EXISTS modified_after_erp boolean NOT NULL DEFAULT false,
  -- Dernière modification enregistrée : l'écran qui l'a envoyée et la version qu'elle a produite.
  ADD COLUMN IF NOT EXISTS modification_envoi uuid,
  ADD COLUMN IF NOT EXISTS modification_revision integer;

CREATE OR REPLACE FUNCTION public.modifier_intervention(
  p_actor uuid,
  p_id uuid,
  p_revision integer,
  p_envoi uuid,
  p_rapport jsonb,
  p_pieces jsonb,
  p_contenu_change boolean,
  p_horaires jsonb,
  p_suivi jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v public.interventions%rowtype;
  v_concession uuid;
  v_inspectee uuid;
  v_super boolean;
  v_active boolean;
  v_statut text;
  v_ferme uuid;
  v_robots uuid[];
  v_photos text[];
  v_revision integer;
  v_pieces_changees boolean;
  v_facture_changee boolean;
  v_a_resaisir boolean;
  v_derniere date;
  v_kit smallint;
  v_valeurs jsonb;
BEGIN
  -- Compte, concession et droits relus en base : aucune concession ne vient du navigateur.
  SELECT p.concession_id, c.is_active, to_jsonb(c)->>'statut', s.user_id IS NOT NULL, s.inspected_concession_id
    INTO v_concession, v_active, v_statut, v_super, v_inspectee
    FROM public.profiles p
    JOIN public.concessions c ON c.id = p.concession_id
    LEFT JOIN public.super_admins s ON s.user_id = p.id
   WHERE p.id = p_actor AND coalesce((to_jsonb(p)->>'actif')::boolean, true);
  IF v_concession IS NULL THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF (v_inspectee IS NOT NULL AND v_inspectee <> v_concession)
     OR (NOT v_super AND (v_active IS FALSE OR v_statut IS NOT DISTINCT FROM 'en_attente'))
  THEN RAISE EXCEPTION 'CONSULTATION'; END IF;

  -- La ligne reste verrouillée jusqu'à la fin : deux enregistrements se suivent, ils ne se mélangent pas.
  SELECT * INTO v FROM public.interventions WHERE id = p_id AND concession_id = v_concession FOR UPDATE;
  IF v.id IS NULL THEN RAISE EXCEPTION 'INTROUVABLE'; END IF;
  IF v.tech_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'AUTEUR'; END IF;

  -- Version attendue. Le même écran qui réessaie après une réponse perdue est reconnu à son identifiant d'envoi,
  -- tant que personne n'a corrigé le rapport depuis.
  IF v.revision_brouillon IS DISTINCT FROM p_revision
     AND NOT coalesce(v.modification_envoi = p_envoi AND v.modification_revision = v.revision_brouillon, false)
  THEN RAISE EXCEPTION 'RAPPORT_CONCURRENT'; END IF;
  v_revision := v.revision_brouillon + 1;

  IF (v.type = 'conseil_performance') IS DISTINCT FROM (p_rapport->>'type' = 'conseil_performance')
  THEN RAISE EXCEPTION 'CONSEIL_TYPE'; END IF;

  v_ferme := (p_rapport->>'ferme_id')::uuid;
  v_robots := ARRAY(SELECT r.value::uuid FROM jsonb_array_elements_text(p_rapport->'equipement_ids') WITH ORDINALITY r ORDER BY r.ordinality);
  v_photos := ARRAY(SELECT c.value FROM jsonb_array_elements_text(p_rapport->'photo_urls') WITH ORDINALITY c ORDER BY c.ordinality);

  -- La ferme est celle du rapport, et les robots sont les siens.
  IF v_ferme IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.fermes f WHERE f.id = v_ferme AND f.concession_id = v_concession)
     OR (v.ferme_id IS NOT NULL AND v.ferme_id <> v_ferme)
     OR (v.ferme_id IS NULL AND EXISTS (SELECT 1 FROM public.equipements e WHERE e.id = v.equipement_id AND e.ferme_id <> v_ferme))
     OR EXISTS (SELECT 1 FROM unnest(v_robots) r(id) WHERE NOT EXISTS (
          SELECT 1 FROM public.equipements e WHERE e.id = r.id AND e.ferme_id = v_ferme AND e.concession_id = v_concession))
  THEN RAISE EXCEPTION 'ROBOT'; END IF;

  -- Une photo ajoutée doit se trouver dans le dossier de la concession.
  IF EXISTS (SELECT 1 FROM unnest(v_photos) c(chemin)
              WHERE NOT (c.chemin = ANY (coalesce(v.photo_urls, '{}')))
                AND (left(c.chemin, length(v_concession::text) + 1) <> v_concession::text || '/' OR position('..' in c.chemin) > 0))
  THEN RAISE EXCEPTION 'PHOTO'; END IF;

  -- Conseil de performance : ni pièces, ni astreinte, ni Codial, ni échéance.
  IF v.type = 'conseil_performance' THEN
    UPDATE public.interventions SET
      equipement_id = v_robots[1], equipement_ids = v_robots, ferme_id = v_ferme,
      other_equipment_label = p_rapport->>'other_equipment_label', date = (p_rapport->>'date')::date,
      duration_minutes = (p_rapport->>'duration_minutes')::integer, problem_description = p_rapport->>'problem_description',
      work_done = '', photo_urls = v_photos,
      revision_brouillon = v_revision, modification_envoi = p_envoi, modification_revision = v_revision
    WHERE id = v.id;
    RETURN jsonb_build_object('revision', v_revision, 'a_resaisir', false);
  END IF;

  -- 1. Pièces : remplacées seulement si elles ont changé.
  IF p_pieces IS NULL THEN RAISE EXCEPTION 'PIECES'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_pieces) x(equipement_id uuid) WHERE x.equipement_id IS NOT NULL AND NOT (x.equipement_id = ANY (v_robots)))
  THEN RAISE EXCEPTION 'ROBOT'; END IF;
  v_pieces_changees :=
    coalesce((SELECT jsonb_agg(a.t ORDER BY a.t::text) FROM (
        SELECT jsonb_build_array(part_ref, part_name, quantity, to_reorder, under_warranty, equipement_id, is_warranty_auto, warranty_previous_date, is_billable, billable_labor_minutes) AS t
          FROM public.intervention_parts WHERE intervention_id = v.id AND concession_id = v_concession) a), '[]'::jsonb)
    IS DISTINCT FROM
    coalesce((SELECT jsonb_agg(b.t ORDER BY b.t::text) FROM (
        SELECT jsonb_build_array(x.part_ref, x.part_name, x.quantity, x.to_reorder, x.under_warranty, x.equipement_id, x.is_warranty_auto, x.warranty_previous_date, x.is_billable, coalesce(x.billable_labor_minutes, 0)) AS t
          FROM jsonb_to_recordset(p_pieces) x(part_ref text, part_name text, quantity integer, to_reorder boolean, under_warranty boolean, equipement_id uuid, is_warranty_auto boolean, warranty_previous_date date, is_billable boolean, billable_labor_minutes integer)) b), '[]'::jsonb);
  IF v_pieces_changees THEN
    DELETE FROM public.intervention_parts WHERE intervention_id = v.id AND concession_id = v_concession;
    INSERT INTO public.intervention_parts (intervention_id, concession_id, part_ref, part_name, quantity, to_reorder, under_warranty, equipement_id, is_warranty_auto, warranty_previous_date, is_billable, billable_labor_minutes)
    SELECT v.id, v_concession, x.part_ref, x.part_name, x.quantity, x.to_reorder, x.under_warranty, x.equipement_id, x.is_warranty_auto, x.warranty_previous_date, x.is_billable, coalesce(x.billable_labor_minutes, 0)
      FROM jsonb_to_recordset(p_pieces) x(part_ref text, part_name text, quantity integer, to_reorder boolean, under_warranty boolean, equipement_id uuid, is_warranty_auto boolean, warranty_previous_date date, is_billable boolean, billable_labor_minutes integer);
  END IF;

  -- 2. Rapport. Déjà saisi dans Codial (lu sous verrou) et modifié : « À saisir » de nouveau.
  -- Les clés de facturation ne sont envoyées que pour un rapport qui en porte : sinon rien n'est touché.
  v_facture_changee := p_rapport ? 'is_full_billable' AND
    (v.is_full_billable, v.non_robot_type, v.non_robot_description, v.non_robot_labor_minutes)
    IS DISTINCT FROM
    ((p_rapport->>'is_full_billable')::boolean, p_rapport->>'non_robot_type', p_rapport->>'non_robot_description', coalesce((p_rapport->>'non_robot_labor_minutes')::integer, 0));
  v_a_resaisir := coalesce(v.processed_erp, false) AND (coalesce(p_contenu_change, false) OR v_pieces_changees OR v_facture_changee);
  UPDATE public.interventions SET
    equipement_id = v_robots[1], equipement_ids = v_robots, ferme_id = v_ferme,
    other_equipment_label = p_rapport->>'other_equipment_label',
    date = (p_rapport->>'date')::date, type = p_rapport->>'type',
    duration_minutes = (p_rapport->>'duration_minutes')::integer,
    problem_description = p_rapport->>'problem_description', work_done = '',
    maintenance_remarks = p_rapport->>'maintenance_remarks',
    preventive_visit_number = (p_rapport->>'preventive_visit_number')::integer,
    photo_urls = v_photos,
    is_full_billable = CASE WHEN p_rapport ? 'is_full_billable' THEN (p_rapport->>'is_full_billable')::boolean ELSE is_full_billable END,
    non_robot_type = CASE WHEN p_rapport ? 'is_full_billable' THEN p_rapport->>'non_robot_type' ELSE non_robot_type END,
    non_robot_description = CASE WHEN p_rapport ? 'is_full_billable' THEN p_rapport->>'non_robot_description' ELSE non_robot_description END,
    non_robot_labor_minutes = CASE WHEN p_rapport ? 'is_full_billable' THEN coalesce((p_rapport->>'non_robot_labor_minutes')::integer, 0) ELSE non_robot_labor_minutes END,
    processed_erp = CASE WHEN v_a_resaisir THEN false ELSE processed_erp END,
    modified_after_erp = CASE WHEN v_a_resaisir THEN true ELSE modified_after_erp END,
    revision_brouillon = v_revision, modification_envoi = p_envoi, modification_revision = v_revision
  WHERE id = v.id;

  -- 3. Échéance préventive calculée par le serveur ; refusée si la ferme a bougé depuis le calcul.
  IF jsonb_typeof(p_suivi) = 'object' THEN
    SELECT last_maintenance_date, last_kit_number INTO v_derniere, v_kit FROM public.fermes WHERE id = v_ferme FOR UPDATE;
    IF v_derniere IS DISTINCT FROM (p_suivi->'attendu'->>'last_maintenance_date')::date
       OR v_kit IS DISTINCT FROM (p_suivi->'attendu'->>'last_kit_number')::smallint
    THEN RAISE EXCEPTION 'ECHEANCE_CHANGEE'; END IF;
    v_valeurs := p_suivi->'valeurs';
    UPDATE public.fermes SET
      last_maintenance_date = CASE WHEN v_valeurs ? 'last_maintenance_date' THEN (v_valeurs->>'last_maintenance_date')::date ELSE last_maintenance_date END,
      next_maintenance_date = CASE WHEN v_valeurs ? 'next_maintenance_date' THEN (v_valeurs->>'next_maintenance_date')::date ELSE next_maintenance_date END,
      last_kit_number = CASE WHEN v_valeurs ? 'last_kit_number' THEN (v_valeurs->>'last_kit_number')::smallint ELSE last_kit_number END,
      next_kit_number = CASE WHEN v_valeurs ? 'next_kit_number' THEN (v_valeurs->>'next_kit_number')::smallint ELSE next_kit_number END
    WHERE id = v_ferme AND concession_id = v_concession;
    UPDATE public.equipements SET
      last_maintenance_date = CASE WHEN v_valeurs ? 'last_maintenance_date' THEN (v_valeurs->>'last_maintenance_date')::date ELSE last_maintenance_date END,
      next_maintenance_date = CASE WHEN v_valeurs ? 'next_maintenance_date' THEN (v_valeurs->>'next_maintenance_date')::date ELSE next_maintenance_date END,
      last_kit_number = CASE WHEN v_valeurs ? 'last_kit_number' THEN (v_valeurs->>'last_kit_number')::smallint ELSE last_kit_number END,
      next_kit_number = CASE WHEN v_valeurs ? 'next_kit_number' THEN (v_valeurs->>'next_kit_number')::smallint ELSE next_kit_number END
    WHERE ferme_id = v_ferme AND concession_id = v_concession AND category IN ('Station de traite', 'Robot de traite');
  END IF;

  -- 4. Astreinte et horaires, seulement si quelque chose les touche.
  IF jsonb_typeof(p_horaires) = 'object' THEN
    PERFORM public.corriger_horaires_intervention(p_actor, v.id, (p_horaires->>'astreinte')::boolean, p_horaires->>'debut', p_horaires->>'fin', p_horaires->>'motif', p_horaires->'lignes');
  END IF;
  -- Hors robot en astreinte : les lignes restées sans nom reçoivent celui de la ferme.
  IF cardinality(v_robots) = 0 THEN
    UPDATE public.on_call_entries o SET ferme_name = f.name
      FROM public.fermes f
     WHERE o.intervention_id = v.id AND o.concession_id = v_concession AND o.ferme_name = ''
       AND f.id = v_ferme AND f.concession_id = v_concession;
  END IF;

  RETURN jsonb_build_object('revision', v_revision, 'a_resaisir', v_a_resaisir);
END $$;

REVOKE ALL ON FUNCTION public.modifier_intervention(uuid, uuid, integer, uuid, jsonb, jsonb, boolean, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.modifier_intervention(uuid, uuid, integer, uuid, jsonb, jsonb, boolean, jsonb, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
