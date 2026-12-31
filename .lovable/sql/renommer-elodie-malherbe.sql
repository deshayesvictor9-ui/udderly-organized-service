-- Changement de nom de famille : « Elodie Renouf » devient « Élodie Malherbe ».
-- À lancer par le propriétaire dans l'éditeur SQL de Supabase. Sans risque de le relancer : la mise à jour
-- ne touche qu'un compte précis, et seulement s'il porte encore l'ancien nom.

-- 1) VÉRIFICATION (ne modifie rien) : une seule ligne attendue, « Elodie Renouf ».
SELECT id, full_name, actif FROM public.profiles WHERE id = '771e70f0-e85a-4066-9e13-7dce3b4a8c77';

-- 2) MISE À JOUR de son seul compte.
UPDATE public.profiles
   SET full_name = 'Élodie Malherbe'
 WHERE id = '771e70f0-e85a-4066-9e13-7dce3b4a8c77'
   AND full_name = 'Elodie Renouf';

-- 3) CONTRÔLE : la ligne doit afficher « Élodie Malherbe ».
SELECT id, full_name, actif FROM public.profiles WHERE id = '771e70f0-e85a-4066-9e13-7dce3b4a8c77';

-- AUTRES TABLES : rien à mettre à jour. Vérifié le 31/12/2026, son nom n'est recopié dans aucune fiche
-- d'intervention, feuille d'astreinte, rappel, contrôle Optitraite ou compresseur, planning, relais, prêt de
-- pièce ni liste de dépannage. L'ancien nom reste seulement dans les informations de connexion (auth.users),
-- que l'application n'affiche jamais : aucune action nécessaire, son e-mail et son mot de passe ne changent pas.
