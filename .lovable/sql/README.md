# Scripts SQL Lait's Track

## Import du planning PDF dans l'Agenda (2 janvier 2027)

Exécuter `planning-pdf.sql` en entier dans l'éditeur SQL Supabase. Transactionnel et réexécutable ; aucune donnée existante n'est modifiée. Il crée les créneaux de l'agenda, les bandeaux et le journal des imports, et un plafond de 30 analyses par jour et par concession. Tant qu'il n'est pas lancé, le bouton d'import est grisé et le reste de l'Agenda est inchangé.

## Facturation des pièces et de la main-d'œuvre (30 décembre 2026)

Exécuter `facturation.sql` en entier dans l'éditeur SQL Supabase, après `rpc-modifier-intervention.sql`. Transactionnel et réexécutable ; aucune donnée n'est modifiée. Il ajoute deux colonnes à `intervention_parts`, quatre à `interventions`, et met à jour `modifier_intervention`. Tant qu'il n'est pas lancé, les écrans restent comme avant. Si `rpc-modifier-intervention.sql` est relancé un jour, relancer ensuite ce fichier.

## Plafonds journaliers dictée et mails (29 décembre 2026)

Exécuter `quotas-dictee-mail.sql` en entier dans l'éditeur SQL Supabase, après `durcissement-final.sql`. Transactionnel et réexécutable ; aucune donnée n'est modifiée. Il crée deux compteurs réservés au serveur (40 dictées par jour et par utilisateur, 50 mails de rapport par jour et par concession, jour à l'heure de Paris) et ferme `push_subscriptions` aux navigateurs. Tant qu'il n'est pas lancé, aucun plafond ne s'applique. Si `durcissement-final.sql` est relancé un jour, relancer ensuite ce fichier.

## Durcissement final (29 décembre 2026)

Exécuter `durcissement-final.sql` en entier dans l'éditeur SQL Supabase, **en dernier** (après `corrections-critiques-v3.sql`). Transactionnel et réexécutable ; aucune donnée n'est modifiée ni supprimée. Si `corrections-critiques-v3.sql` est relancé un jour, relancer ensuite ce fichier. Il resserre les règles d'accès de huit tables, retire aux navigateurs des droits inutiles, garde le nom de la ferme sur la feuille d'astreinte des interventions « Autre équipement », ajoute un index et autorise les photos PNG et WebP.

## Modification d'une intervention tout ou rien (29 décembre 2026)

Exécuter `rpc-modifier-intervention.sql` en entier dans l'éditeur SQL Supabase, après `corrections-critiques-v3.sql`. Transactionnel et réexécutable ; aucune donnée n'est modifiée. Il ajoute deux colonnes à `interventions` et la fonction `modifier_intervention`, réservée au serveur. Tant qu'il n'est pas lancé, la modification fonctionne comme avant, en plusieurs étapes.

## Messagerie : règles d'accès durcies (29 décembre 2026)

Exécuter `fix-rls-chat.sql` en entier dans l'éditeur SQL Supabase, après `corrections-critiques-v3.sql`. Transactionnel et réexécutable ; aucune donnée n'est modifiée. Un message privé n'est lisible que par ses membres, le canal Techniciens que par les techniciens et le Super-Admin, et les navigateurs perdent tout droit sur les trois tables (la messagerie passe par le serveur).

## Rapport complété après une coupure (29 décembre 2026)

Relancer `corrections-critiques-v3.sql` en entier. Il signale désormais à l'application quel rapport est déjà enregistré quand un renvoi contient un ajout. Il peut être relancé après `six-ameliorations.sql` : le blocage des concessions « en attente » est conservé.

## Six améliorations (29 décembre 2026)

Exécuter `six-ameliorations.sql` en entier dans l'éditeur SQL Supabase, **après** `corrections-critiques-v3.sql`. Transactionnel et réexécutable ; aucune donnée n'est supprimée.

Il ajoute le rôle `conseiller_performance`, le type d'intervention `conseil_performance` et ses droits (modifiables par le Super-Admin seul), le statut des concessions (`en_attente` pour les nouvelles inscriptions, `active` pour les existantes), le suivi des comptes-rendus envoyés, les avis sur l'IA et le journal / l'alerte du relais d'astreinte. Tant qu'il n'est pas lancé, ces fonctions restent masquées ou indiquent qu'elles ne sont pas activées ; le reste de l'application fonctionne comme avant. La restauration d'un robot et l'alerte « pièce déjà posée » ne dépendent pas de ce script.

L'alerte automatique du relais est un passage horaire (App Workflows), actif sur le site publié.

## Avant publication des correctifs prioritaires du 29 décembre 2026

Exécuter `corrections-critiques-v3.sql` en entier dans l'éditeur SQL Supabase du projet. Le script est transactionnel et réexécutable. Il est testé sur une base PostgreSQL jetable, jamais appliqué automatiquement aux données de production.

Il protège les coordonnées du Super-Admin sans autoriser sa suppression ou désactivation, optimise la vérification des comptes actifs, remplace les gardes avant désactivation et ajoute `interventions.revision_brouillon`. Cette révision est invalidée avant une correction volontaire : un ancien envoi ne peut plus remettre son texte, ses robots ou ses garanties à la place d'un rapport corrigé. Un renvoi d'enregistrement n'est pas une modification ; utiliser le formulaire de modification pour corriger un rapport déjà enregistré.

Après exécution, vérifier les actions Équipe et le renvoi sur le téléphone MacroDroid réel. En cas d'absence de réponse du relais, utiliser « Forcer la bascule maintenant » et vérifier le numéro réellement renvoyé.

## Messagerie plus rapide (29 décembre 2026)

Exécuter `messagerie-liste-conversations.sql` en entier dans l'éditeur SQL Supabase. Il ajoute une seule fonction, réservée au serveur, qui renvoie la liste des conversations avec leur dernier message et leurs non lus en une requête. Aucune table n'est modifiée. Tant qu'il n'est pas lancé, la messagerie fonctionne comme avant.

## Nouveau nom d'Élodie Malherbe (31 décembre 2026)

Exécuter `renommer-elodie-malherbe.sql` dans l'éditeur SQL Supabase : il vérifie puis renomme son seul compte.

## Archives — ne pas réexécuter pour cette mise à jour

- `assistant-ia-depannage.sql` : tables et fonctions de l'assistant IA.
- `indexation-pdf-file.sql` : file d'indexation durable.
- `contact-prive-super-admin.sql` : messagerie privée de contact.
- `messagerie-acces-serveur.sql` : droits serveur des tables de chat existantes.

Les archives conservent les scripts fournis précédemment, sans modifier le schéma actuel.

## Vérifications

`bun run test --maxWorkers=2` comprend les tests du script SQL avec PostgreSQL jetable. Le test utilise le paquet PostgreSQL complet de Nix quand disponible ; il ne lit aucune configuration de connexion ni aucun secret de l'application.
