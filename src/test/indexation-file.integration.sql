SET ROLE service_role;
SELECT public.ia_file_enqueue('11111111-1111-4111-8111-111111111111','[{"r2_key":"a/a.pdf","nom_fichier":"a.pdf","dossier":"","etag_r2":"v1","taille_octets":100,"famille_doc":"a","selectionne":true,"forcer":false}]');
DO $$ DECLARE f jsonb; BEGIN
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
IF public.ia_file_save('22222222-2222-4222-8222-222222222222',(f->>'id')::uuid,(f->>'lease_token')::uuid,2,'[{"page":1,"texte":"Bonjour"}]') THEN RAISE EXCEPTION 'tenant leak'; END IF;
PERFORM public.ia_file_save('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,2,'[{"page":1,"texte":"Bonjour"}]');
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
IF (f->>'derniere_page_traitee')::int<>1 THEN RAISE EXCEPTION 'progress lost'; END IF;
PERFORM public.ia_file_fail('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,'échec');
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
PERFORM public.ia_file_save('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,2,'[{"page":2,"texte":"Vérifier le vérin"}]');
IF (SELECT statut FROM documents_ia_file WHERE id=(f->>'id')::uuid)<>'indexe' THEN RAISE EXCEPTION 'not indexed'; END IF;
IF (SELECT hash_contenu FROM documents_ia_file WHERE id=(f->>'id')::uuid)<>encode(extensions.digest(convert_to(E'Bonjour\nVérifier le vérin','UTF8'),'sha256'),'hex') THEN RAISE EXCEPTION 'bad hash'; END IF;
END $$;
SELECT public.ia_file_enqueue('11111111-1111-4111-8111-111111111111','[{"r2_key":"a/b.pdf","nom_fichier":"b.pdf","dossier":"","etag_r2":"v1","taille_octets":100,"famille_doc":"b","selectionne":true,"forcer":false}]');
DO $$ DECLARE f jsonb; BEGIN
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
PERFORM public.ia_file_save('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,2,'[{"page":1,"texte":"Bonjour"},{"page":2,"texte":"Vérifier le vérin"}]');
IF (SELECT statut FROM documents_ia_file WHERE id=(f->>'id')::uuid)<>'ignore' THEN RAISE EXCEPTION 'duplicate accepted'; END IF;
IF (SELECT count(*) FROM documents_ia_chunks)<>2 THEN RAISE EXCEPTION 'other chunks destroyed'; END IF;
END $$;
SELECT public.ia_file_enqueue('11111111-1111-4111-8111-111111111111','[{"r2_key":"a/a.pdf","nom_fichier":"a.pdf","dossier":"","etag_r2":"v2","taille_octets":100,"famille_doc":"a","selectionne":true,"forcer":true}]');
DO $$ DECLARE f jsonb; BEGIN
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
PERFORM public.ia_file_save('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,2,'[{"page":1,"texte":"Nouvelle version"}]');
IF (SELECT contenu FROM documents_ia_chunks WHERE chemin='a/a.pdf' AND page=1)<>'Bonjour' THEN RAISE EXCEPTION 'old version deleted early'; END IF;
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
PERFORM public.ia_file_fail('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,'erreur');
f:=public.ia_file_claim('11111111-1111-4111-8111-111111111111');
PERFORM public.ia_file_fail('11111111-1111-4111-8111-111111111111',(f->>'id')::uuid,(f->>'lease_token')::uuid,'erreur');
IF (SELECT statut FROM documents_ia_file WHERE id=(f->>'id')::uuid)<>'erreur' THEN RAISE EXCEPTION 'retry limit'; END IF;
END $$;
RESET ROLE; SET ROLE authenticated; SET test.admin='true'; SET test.concession='22222222-2222-4222-8222-222222222222';
DO $$ BEGIN IF EXISTS(SELECT 1 FROM documents_ia_file) THEN RAISE EXCEPTION 'RLS leak'; END IF; IF has_function_privilege(current_user,'public.ia_file_claim(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'public worker'; END IF; END $$;
RESET ROLE;
SELECT 'Hash, reprise, ancien index conservé, limite de 2 erreurs, RLS et accès RPC : OK' AS resultat;
