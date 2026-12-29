BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE TABLE public.documents_ia_file (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), concession_id uuid NOT NULL REFERENCES public.concessions(id) ON DELETE CASCADE,
 r2_key text NOT NULL, nom_fichier text NOT NULL, dossier text NOT NULL, etag_r2 text NOT NULL, taille_octets bigint NOT NULL,
 hash_contenu text, famille_doc text NOT NULL, annee_detectee integer CHECK (annee_detectee BETWEEN 2010 AND 2030),
 statut text NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente','en_cours','indexe','erreur','ignore')),
 pages_totales integer NOT NULL DEFAULT 0, pages_indexees integer NOT NULL DEFAULT 0, derniere_page_traitee integer NOT NULL DEFAULT 0,
 nb_tentatives integer NOT NULL DEFAULT 0, erreur_message text, lease_token uuid, lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(concession_id,r2_key), UNIQUE(id,concession_id)
);
GRANT SELECT ON public.documents_ia_file TO authenticated; GRANT ALL ON public.documents_ia_file TO service_role;
ALTER TABLE public.documents_ia_file ENABLE ROW LEVEL SECURITY;
CREATE POLICY ia_file_admin ON public.documents_ia_file FOR SELECT TO authenticated USING (concession_id=public.current_concession_id() AND (public.has_role(auth.uid(),'admin') OR public.is_super_admin()));
CREATE INDEX ia_file_work ON public.documents_ia_file(concession_id,statut,created_at);
CREATE INDEX ia_file_hash ON public.documents_ia_file(concession_id,hash_contenu) WHERE statut='indexe';
CREATE TABLE public.documents_ia_pilotage (
 concession_id uuid PRIMARY KEY REFERENCES public.concessions(id) ON DELETE CASCADE, pause boolean NOT NULL DEFAULT false,
 revision bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.documents_ia_pilotage TO authenticated; GRANT ALL ON public.documents_ia_pilotage TO service_role;
ALTER TABLE public.documents_ia_pilotage ENABLE ROW LEVEL SECURITY;
CREATE POLICY ia_pilotage_admin ON public.documents_ia_pilotage FOR SELECT TO authenticated USING (concession_id=public.current_concession_id() AND (public.has_role(auth.uid(),'admin') OR public.is_super_admin()));
CREATE TABLE public.documents_ia_pages (
 file_id uuid NOT NULL, concession_id uuid NOT NULL, page integer NOT NULL CHECK(page>0), texte text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(file_id,page),
 FOREIGN KEY(file_id,concession_id) REFERENCES public.documents_ia_file(id,concession_id) ON DELETE CASCADE
);
GRANT ALL ON public.documents_ia_pages TO service_role; ALTER TABLE public.documents_ia_pages ENABLE ROW LEVEL SECURITY;
CREATE INDEX ia_pages_tenant ON public.documents_ia_pages(concession_id);
CREATE FUNCTION public.ia_file_updated() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TRIGGER ia_file_updated BEFORE UPDATE ON public.documents_ia_file FOR EACH ROW EXECUTE FUNCTION public.ia_file_updated();
CREATE TRIGGER ia_pilotage_updated BEFORE UPDATE ON public.documents_ia_pilotage FOR EACH ROW EXECUTE FUNCTION public.ia_file_updated();
CREATE TRIGGER ia_pages_updated BEFORE UPDATE ON public.documents_ia_pages FOR EACH ROW EXECUTE FUNCTION public.ia_file_updated();
-- Only service-role functions can claim or publish a file. Browser roles cannot invoke these functions.
CREATE FUNCTION public.ia_file_claim(p_concession uuid,p_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE f public.documents_ia_file; BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.concessions WHERE id=p_concession AND is_active) OR EXISTS(SELECT 1 FROM public.documents_ia_pilotage WHERE concession_id=p_concession AND pause) THEN RETURN NULL; END IF;
 SELECT * INTO f FROM public.documents_ia_file WHERE concession_id=p_concession AND (p_id IS NULL OR id=p_id) AND (statut='en_attente' OR (statut='en_cours' AND lease_until<now())) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF f.id IS NULL THEN RETURN NULL; END IF;
 IF f.statut='en_cours' THEN
 UPDATE public.documents_ia_file SET nb_tentatives=nb_tentatives+1,erreur_message='Traitement interrompu ; reprise à la dernière page',statut=CASE WHEN nb_tentatives+1>=2 THEN 'erreur' ELSE 'en_attente' END,lease_token=NULL,lease_until=NULL WHERE id=f.id RETURNING * INTO f;
 IF f.statut='erreur' THEN RETURN jsonb_build_object('expired',true); END IF;
 END IF;
 UPDATE public.documents_ia_file SET statut='en_cours',lease_token=gen_random_uuid(),lease_until=now()+interval '30 seconds' WHERE id=f.id RETURNING * INTO f;
 RETURN to_jsonb(f); END $$;
CREATE FUNCTION public.ia_file_fail(p_concession uuid,p_id uuid,p_token uuid,p_message text) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 UPDATE public.documents_ia_file SET nb_tentatives=nb_tentatives+1,statut=CASE WHEN nb_tentatives+1>=2 THEN 'erreur' ELSE 'en_attente' END,erreur_message=left(p_message,300),lease_token=NULL,lease_until=NULL WHERE id=p_id AND concession_id=p_concession AND lease_token=p_token; END $$;
CREATE FUNCTION public.ia_file_save(p_concession uuid,p_id uuid,p_token uuid,p_pages integer,p_lignes jsonb) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$
DECLARE f public.documents_ia_file; dernier integer; h text; doublon boolean; n integer;
BEGIN
 SELECT * INTO f FROM public.documents_ia_file WHERE id=p_id AND concession_id=p_concession AND lease_token=p_token AND lease_until>now() FOR UPDATE;
 IF f.id IS NULL THEN RETURN false; END IF;
 INSERT INTO public.documents_ia_pages(file_id,concession_id,page,texte) SELECT p_id,p_concession,(x->>'page')::int,x->>'texte' FROM jsonb_array_elements(p_lignes) x ON CONFLICT(file_id,page) DO UPDATE SET texte=excluded.texte;
 SELECT coalesce(max(page),0),count(*) INTO dernier,n FROM public.documents_ia_pages WHERE file_id=p_id AND concession_id=p_concession;
 IF dernier>p_pages OR n<>dernier THEN RAISE EXCEPTION 'pages_non_contigues'; END IF;
 UPDATE public.documents_ia_file SET pages_totales=p_pages,pages_indexees=dernier,derniere_page_traitee=dernier,statut='en_attente',lease_token=NULL,lease_until=NULL WHERE id=p_id;
 IF dernier=p_pages THEN
 -- Lock the tenant while publishing: two equal PDFs cannot both pass the hash check.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_concession::text,0));
 SELECT encode(extensions.digest(convert_to(string_agg(texte,E'\n' ORDER BY page),'UTF8'),'sha256'),'hex') INTO h FROM public.documents_ia_pages WHERE file_id=p_id AND concession_id=p_concession;
 SELECT EXISTS(SELECT 1 FROM public.documents_ia_file WHERE concession_id=p_concession AND id<>p_id AND statut='indexe' AND hash_contenu=h) INTO doublon;
 IF doublon OR NOT EXISTS(SELECT 1 FROM public.documents_ia_pages WHERE file_id=p_id AND length(trim(texte))>0) THEN
 DELETE FROM public.documents_ia_chunks WHERE concession_id=p_concession AND chemin=f.r2_key;
 UPDATE public.documents_ia_fichiers SET etat='sans_texte',morceaux=0 WHERE concession_id=p_concession AND chemin=f.r2_key;
 UPDATE public.documents_ia_file SET statut='ignore',hash_contenu=h,erreur_message=CASE WHEN doublon THEN 'Contenu identique déjà indexé' ELSE 'Sans texte lisible' END WHERE id=p_id;
 ELSE
 INSERT INTO public.documents_ia_fichiers(concession_id,chemin,nom,taille,pages,morceaux,etat,indexe_le) VALUES(p_concession,f.r2_key,f.nom_fichier,f.taille_octets,p_pages,0,'ok',now()) ON CONFLICT(concession_id,chemin) DO UPDATE SET nom=excluded.nom,taille=excluded.taille,pages=excluded.pages,etat='ok',indexe_le=now();
 DELETE FROM public.documents_ia_chunks WHERE concession_id=p_concession AND chemin=f.r2_key;
 INSERT INTO public.documents_ia_chunks(concession_id,chemin,nom,page,morceau,contenu) SELECT p_concession,f.r2_key,f.nom_fichier,p.page,s.i,substring(p.texte from (s.i*1350+1) for 1500) FROM public.documents_ia_pages p CROSS JOIN LATERAL generate_series(0,greatest(0,ceil(length(p.texte)::numeric/1350)::int-1)) s(i) WHERE p.file_id=p_id AND p.concession_id=p_concession AND length(trim(p.texte))>0;
 UPDATE public.documents_ia_fichiers SET morceaux=(SELECT count(*) FROM public.documents_ia_chunks WHERE concession_id=p_concession AND chemin=f.r2_key) WHERE concession_id=p_concession AND chemin=f.r2_key;
 UPDATE public.documents_ia_file SET statut='indexe',hash_contenu=h,erreur_message=NULL WHERE id=p_id;
 END IF;
 DELETE FROM public.documents_ia_pages WHERE file_id=p_id AND concession_id=p_concession;
 END IF;
 RETURN true; END $$;
CREATE FUNCTION public.ia_file_control(p_concession uuid,p_action text) RETURNS bigint LANGUAGE plpgsql SET search_path=public AS $$ DECLARE r bigint; BEGIN
 INSERT INTO public.documents_ia_pilotage(concession_id,pause,revision) VALUES(p_concession,p_action='pause',1) ON CONFLICT(concession_id) DO UPDATE SET pause=excluded.pause,revision=documents_ia_pilotage.revision+1 RETURNING revision INTO r;
 IF p_action='erreurs' THEN UPDATE public.documents_ia_file SET statut='en_attente',nb_tentatives=0,erreur_message=NULL WHERE concession_id=p_concession AND statut='erreur'; END IF; RETURN r; END $$;
REVOKE ALL ON FUNCTION public.ia_file_claim(uuid,uuid),public.ia_file_fail(uuid,uuid,uuid,text),public.ia_file_save(uuid,uuid,uuid,integer,jsonb),public.ia_file_control(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ia_file_claim(uuid,uuid),public.ia_file_fail(uuid,uuid,uuid,text),public.ia_file_save(uuid,uuid,uuid,integer,jsonb),public.ia_file_control(uuid,text) TO service_role;

CREATE FUNCTION public.ia_file_enqueue(p_concession uuid,p_lignes jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE x jsonb; f public.documents_ia_file; nouveau uuid; BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(p_concession::text,0));
 FOR x IN SELECT value FROM jsonb_array_elements(p_lignes) LOOP
 SELECT * INTO f FROM public.documents_ia_file WHERE concession_id=p_concession AND r2_key=x->>'r2_key' FOR UPDATE;
 IF f.id IS NOT NULL THEN
 IF f.statut='en_cours' OR (NOT (x->>'selectionne')::boolean AND f.statut='indexe') THEN CONTINUE; END IF;
 IF f.etag_r2=x->>'etag_r2' AND f.taille_octets=(x->>'taille_octets')::bigint AND NOT (x->>'forcer')::boolean AND (f.statut='indexe' OR (f.statut='en_attente' AND (x->>'selectionne')::boolean)) THEN CONTINUE; END IF;
 END IF;
 INSERT INTO public.documents_ia_file(concession_id,r2_key,nom_fichier,dossier,etag_r2,taille_octets,famille_doc,annee_detectee,statut,erreur_message)
 VALUES(p_concession,x->>'r2_key',x->>'nom_fichier',x->>'dossier',x->>'etag_r2',(x->>'taille_octets')::bigint,x->>'famille_doc',(x->>'annee_detectee')::int,CASE WHEN (x->>'selectionne')::boolean THEN 'en_attente' ELSE 'ignore' END,x->>'motif')
 ON CONFLICT(concession_id,r2_key) DO UPDATE SET nom_fichier=excluded.nom_fichier,dossier=excluded.dossier,etag_r2=excluded.etag_r2,taille_octets=excluded.taille_octets,famille_doc=excluded.famille_doc,annee_detectee=excluded.annee_detectee,statut=excluded.statut,erreur_message=excluded.erreur_message,nb_tentatives=0,derniere_page_traitee=0,pages_totales=0,pages_indexees=0,hash_contenu=NULL,lease_token=NULL,lease_until=NULL RETURNING id INTO nouveau;
 DELETE FROM public.documents_ia_pages WHERE file_id=nouveau AND concession_id=p_concession;
 END LOOP; END $$;
REVOKE ALL ON FUNCTION public.ia_file_enqueue(uuid,jsonb),public.ia_file_updated() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ia_file_enqueue(uuid,jsonb) TO service_role;

COMMIT;
