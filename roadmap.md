# Roadmap

## Agenda : lecture vectorielle du PDF et nouvel écran
- [x] Lecture exacte des couleurs et des colonnes (sans IA), rôles jour par jour ; vérifiée sur le vrai PDF du 4 janvier 2027 (20 créneaux, 6 rôles).
- [x] Écran Agenda refait : en-tête compact, grille Équipe, liste Moi, onglet Astreinte (avec feuille d'heures et relais), créneaux manuels « + ».
- [x] 857 tests, compilation, essai sur téléphone et ordinateur avec le vrai planning.
- [ ] (à faire par le propriétaire, après publication) Réimporter le PDF de la semaine du 4 janvier : l'import déjà enregistré vient de l'ancienne lecture par l'IA.

- [x] Import du planning PDF (bouton Agenda et webhook), bandeaux et créneaux ; lecture testée sur un faux planning.
- [x] `planning-pdf.sql` en place et webhook réglé (un premier import reçu le 02/01/2027).

- [x] Génération du robot déduite de la mise en route, et options de ferme agrégées depuis les robots ; 834 tests, compilation, essai téléphone avec données fictives.
- [ ] (à vérifier par le propriétaire) Fiches FOSSEY, MARTI, AMAND SYLVAIN et Classic mis en route après 2018 ; options hors robot de FOSSEY à reporter.
- [x] Liste des techniciens, dictée non destructive, textes plus longs, nom d'Élodie Malherbe dans les tests.
- [ ] (à lancer par le propriétaire) `renommer-elodie-malherbe.sql` dans Supabase.
- [ ] (accès connecté indisponible) Vérifier liste des techniciens et dictée réelle sur un compte de la concession.

- [x] Référentiel officiel des 12 kits V300/V310, résumés historique/préventifs et contenus détaillés avec options ; 818 tests et compilation réussis, aperçu vérifié sur téléphone/ordinateur avec données de test.
- [ ] (accès connecté indisponible pour Supabase externe) Vérifier les kits sur les historiques et résumés réels de la concession.

- [x] Retirer le premier interrupteur « 100 % à facturer » ; conserver l’ajout hors robot du bas et les anciens rapports.
- [x] Trajet facultatif ajouté au temps sur place : saisie, sauvegarde, correction, reprise après coupure et feuille d’astreinte ; tests ciblés et contrôle du champ sur téléphone/ordinateur.
- [ ] (accès connecté indisponible) Vérifier une sauvegarde avec trajet sur un vrai compte de la concession.

- [x] Facturation « Garantie / À facturer » (seuil 50 € HT), main-d'œuvre et hors robot : formulaire, fiche, Secrétariat, PDF ; préventifs compris ; prix des pièces à facturer visibles du secrétariat.
- [ ] (à lancer par le propriétaire) Script `facturation.sql` : sans lui la facturation reste masquée.

- [x] Validation Optitraite ouverte à tous les membres, sans changer les droits de correction/suppression ni le mode inspection.
- [x] Secrétariat sur ordinateur : Codial, PDF, Copier les pièces, Résumé à gauche ; actions secondaires à droite.

- [x] PDF du secrétariat : compléter les désignations absentes depuis le catalogue avant génération, sans changer les références enregistrées ; même correction pour les PDF joints aux mails.
- [x] Références des électrovannes corrigées dans les quatre lignes existantes : grise 24 V = 85277280 ; eau V300 = 96516208. Aucun numéro ajouté pour Peradis 20 l, sur instruction du propriétaire.
- [x] Référence des deux débitmètres corrigée : 2150049340, désignation V300 Débimètre G¾ DN15.
- [ ] (attend confirmation auprès de l'auteur de la fiche) Référence du Modem 4G.

- [x] Tables Supabase cloisonnées par concession (RLS)
- [x] Connexion / inscription avec création automatique de la concession
- [x] Tous les écrans branchés sur Supabase
- [x] Base : catalogue de pièces, réglages de concession, dossier des logos
- [x] Page Paramètres en 4 onglets (pièces, concession, alertes & app, équipe & compte)
- [x] Formulaire d'intervention : scan de sachet, code inconnu, auto-complétion, dictée complétée par le catalogue
- [x] Alertes réglables, logo/adresse/téléphone dans le PDF, bouton Mail secrétariat
- [x] 2 catégories, carte d'identité technique, bloc réseau ferme, bibliothèque de docs PDF
- [x] Cycle des 12 visites, rappels « À prévoir », photos d'intervention ; bloc réseau retiré
- [x] Modèles VMS Classic / V300, configurateur de ferme, tri des docs par modèle et options
- [x] Échéancier des préventifs à 4 mois, aperçu des kits V300, duplication vers un autre robot, anciennes références, accès rapide ferme
- [x] Chronologie globale, feuille d’astreinte avec PDF, bilan annuel ferme et Stats admin
- [ ] (accès de test indisponible pour Supabase externe) Vérification des écrans connectés et des téléchargements sur téléphone
- [x] Équipe : ajout de membre réparé (rattachement explicite à la concession), rôle Admin, changement de rôle, retrait d'un membre
- [x] Date de mise en route et garantie constructeur 1 an : colonnes `equipements.commissioning_date` et `intervention_parts.under_warranty`, saisie, bandeau vert, case « Garantie (à conserver) », PDF, badge et filtre au secrétariat
- [ ] (attend l'autorisation de modifier la base) Date/heure de validation Codial (`interventions.processed_erp_at`, remplie par un déclencheur) affichée à côté de « Saisi ✓ »
- [x] Espace Super-Admin `/super-admin` (base préparée par le script exécuté par l'utilisateur) : liste et compteurs, création avec premier admin, modification, suspension, suppression en retapant le nom, équipe, bandeau « Mode Super-Admin », écran « accès suspendu »
- [ ] (connexion de test indisponible) Vérification de l'espace Super-Admin en étant connecté
- [x] Section Optitraite (contrôle annuel) : liste par priorité, compteurs, filtres, recherche, regroupement par ferme, validation simple ou par ferme, historique, correction et suppression, ligne sur la fiche équipement
- [ ] (connexion de test indisponible) Vérification de la section Optitraite en étant connecté
- [x] Préventifs par ferme : une carte par ferme, vues En retard / mois / Toutes / Sans échéance, « Marquer fait », « Modifier kit & date », synchronisation depuis une intervention préventive
- [ ] (connexion de test indisponible) Vérification de la page Préventifs par ferme en étant connecté
- [x] Messagerie : page Messages (canal « Chat Techniciens » pour techniciens, admins et Super-Admin ; messages directs entre membres), signal temps réel, pastille des non lus, invitation aux notifications posée une seule fois, réglage dans Paramètres
- [ ] (attend l'autorisation en base : l'outil de modification de la base est désactivé dans les préférences) Donner au serveur l'accès aux tables `chat_rooms`, `chat_members`, `chat_messages`, puis vérifier la messagerie en étant connecté
- [x] File d'attente locale (aucun mode hors ligne n'existait) : actions rapides compresseur et secteur gardées sur l'appareil sans réseau, badge En ligne / Hors ligne / En attente / Synchronisé
- [x] Optitraite : « Grouper par secteur » (Sans secteur en repli, priorité conservée) et édition rapide du secteur depuis la carte et la fiche ferme
- [x] Compresseurs : page `/compresseurs` (toutes les fermes, échéance = dernier + périodicité, bouton « Fait », périodicité et notes), onglets Préventifs / Compresseurs
- [x] Stats : compteurs de période, part astreinte / journée, compresseurs à jour, top des pannes, option « Inclure l'archive Codial »
- [x] « Marquer fait » : choix des robots concernés par le rapport (tous cochés ou un seul), travaux, pièces hors kit et durée sur le robot choisi
- [ ] (attend l'autorisation en base, outil de modification désactivé) Accès du serveur à `compressor_service_checks` pour écrire l'historique des entretiens compresseur ; vérification des nouveaux écrans en étant connecté
- [x] Renommage en « Lait's Track » (en-tête, connexion, titres, manifeste, PDF, mails)
- [x] Ajout d'équipement regroupé dans « Gérer » avec contrôle anti-doublon ; suppression d'équipement (Admin / Super-Admin, saisie du nom ou SUPPRIMER), de ferme (Super-Admin, double confirmation) et d'intervention (Admin / Super-Admin)
- [x] Fiche ferme : bouton flottant « + » (Nouvelle intervention) ; Chronologie et historique de ferme : panneau de détail de l'intervention
- [ ] (connexion de test indisponible) Vérification connectée des suppressions, du « + » et du panneau de détail
- [x] Droits Super-Admin (Stats, Paramètres, équipe), Secrétariat masqué aux techniciens, nettoyage des contrôles avant suppression, alerte garantie visible
- [x] Interventions chargées sur 12 mois avec « Charger l'historique complet » ; barre basse mobile avec « + » ; « Y aller » sur les Préventifs ; « Récapitulatif commandes » au Secrétariat
- [ ] (connexion de test indisponible) Vérification connectée de la barre basse, de l'historique à la demande et du récapitulatif commandes
- [x] Second audit : recherche multi-critères et filtre secteur (Accueil, Préventifs), bouton Scanner compact sur téléphone, rapports en attente sur l'appareil, filtre robot retiré de la Chronologie, fermeture du détail après suppression
- [x] Validation Codial groupée protégée (mode à activer, cases, nombre à retaper) ; suivi des entretiens dans le bilan annuel ; encart Compresseur sur la fiche ferme
- [ ] (connexion de test indisponible) Vérification connectée de la validation groupée, du bandeau des rapports en attente et du nouvel accueil sur téléphone
- [x] Compte-rendu unique « Compte-rendu / Travaux effectués » (formulaire, PDF, mail, écrans) ; résumé d'un rapport dans le Secrétariat sans PDF ; bouton « Modifier » réservé à l'auteur d'une intervention ; entretien compresseur à 1 an par défaut
- [ ] (connexion de test indisponible) Vérification connectée de la modification d'une intervention, du résumé Secrétariat et du rangement du compte-rendu d'un préventif
- [x] Onglet « À faire » (liste de dépannage partagée, une note cachée par concession, mise à jour en direct) et barre du bas réglable par utilisateur (Paramètres → Ma barre mobile)
- [ ] (connexion de test indisponible) Vérification de « À faire » et de la barre réglable en étant connecté


- [x] Photos dans les chats : compression, stockage privé limité au fil, aperçu et envoi, tests de sécurité et de l'interface.
- [ ] (connexion de test indisponible pour Supabase externe) Vérification de l'envoi réel des photos dans une conversation connectée.
- [x] Pièces empruntées à un collègue : icône discrète sur chaque pièce d'une intervention, onglet « Pièces à redonner » (filtres, ajout manuel, restitution en 2 temps, historique), pastille dans les menus et la barre du bas.
- [ ] (attend l'utilisateur : `GRANT SELECT, INSERT, UPDATE, DELETE ON public.parts_to_return TO service_role;` à lancer dans Supabase) Ouverture de « Pièces à redonner », puis vérification en étant connecté.

- [x] Confirmation en quittant une intervention : garder le brouillon sur l’accueil ou supprimer texte et photos, sans gêner la validation.
- [x] Fenêtre des dix dernières mises à jour et annonce intitulée « Ajout d’un émulateur PS5 » (titre uniquement).
- [ ] (connexion de test indisponible pour Supabase externe) Vérification sur téléphone connecté du choix à la sortie et de la fenêtre des dix dernières mises à jour ; parcours de conservation/reprise/suppression testé avec le vrai routeur.

- [x] Dictée rapide : Flash-Lite, réflexion minimale, délais maximum et annulation sans réponse tardive ; 226 tests dédiés et de non-régression réussis.

- [x] Correctifs ciblés du 26/12 : réseau faible et hors ligne, économie d'appels, suivi « Modifié après saisie », confirmations et nettoyages ; 373 tests réussis. Limite d'appels mails/dictée : refusée par le propriétaire.
- [x] Badge « Modifié après saisie » : colonne ajoutée dans la base

- [x] Onglet Agenda (Mon agenda, Équipe, Astreintes) : roulement cyclique, remplacements, garde jour par jour, emplacement Alobees côté serveur ; tests du roulement.
- [ ] (connexion de test indisponible) Vérification du planning d'astreinte en étant connecté
- [x] Dictée fiabilisée (température 0, lexique métier, rien d'inventé) et temps passé séparé du travail effectué
- [x] Stats : valeur en € HT des pièces posées par robot, accès restreint (admins, Super-Admin, techniciens autorisés), case « Voir valeur des pièces » dans Équipe
- [x] Agenda → Astreintes : carte « Transfert d'appel » en un clic, prioritaire sur le planning pour le téléphone relais
- [ ] (connexion de test indisponible) Vérification connectée de « Voir valeur des pièces » et du transfert d'appel
- [x] Onglet Documents (manuels et schémas du stockage Cloudflare R2, recherche, dossiers, raccourcis SharePoint, dossier par concession) ; essayé avec un faux stockage local.
- [x] Vrai stockage Cloudflare : liste des 479 fichiers et ouverture signée d’un schéma vérifiées
- [ ] (connexion de test indisponible) Vérification des Documents depuis une fiche robot connectée.
- [x] Fiche robot : documents triés par modèle et année de mise en route (noms des dossiers et fichiers)
- [x] Tri vérifié sur les vrais noms de schémas V300 et Classic du stockage

## Demande du 28 décembre
- [x] Fusionner Documents dans les Docs techniques, conserver la fiche lavage Classic et naviguer par dossiers sur les robots.
- [x] Mettre les rappels de la Liste dépannage en rouge vif.
- [x] Ajouter les fils privés Idées, questions & bugs et leur script de protection ; confidentialité et réponse vérifiées sur une base locale jetable.
- [x] Vérifier compilation et 464 tests ; dossiers, recherche, rappel rouge et contact lisible vérifiés sur PC/téléphone avec des données de test ; relecture de sécurité sans défaut majeur.

- [ ] (attend le propriétaire : modifications Supabase désactivées) Exécuter contact-prive-super-admin.sql pour activer les conversations privées.
- [ ] (connexion de test indisponible pour Supabase externe) Vérifier Paramètres → Docs techniques et un échange privé réel ; dossiers/rappels/contact testés dans le navigateur avec des données de test.

## Optimisation du démarrage
- [x] Profil en parallèle, accueil débloqué avec états de chargement et dernières dates en un passage.
- [x] Catalogue et Optitraite à la demande, cache de 5 minutes, inscription push évitée si déjà confirmée.
- [x] TypeScript sans erreur et 474 tests réussis ; navigateur PC/téléphone avec réponses de test (accueil avant interventions, recherche sans catalogue complet, erreur et réessai).
- [ ] (connexion de test indisponible) Mesurer le gain réel au démarrage avec un compte de la concession et scanner un sachet avec la caméra du téléphone.
- [ ] (attend le propriétaire : modifications SQL désactivées) Exécuter optimisation-demarrage-index.sql.

## Assistant IA Dépannage (28 décembre)
- [x] Onglet IA Dépannage, indexation des PDF, quota, historique, réglages Super-Admin (e-mails clients, quota) ; tests et script vérifié sur une base jetable.
- [ ] (attend le propriétaire) Exécuter assistant-ia-depannage.sql dans Supabase, puis publier et indexer les documents.
- [ ] (connexion de test indisponible pour Supabase externe) Poser une vraie question et indexer un dossier avec un compte connecté.
- [ ] (attend le propriétaire) Passer la clé Gemini en offre payante : recherche web refusée aujourd'hui, réponses d'environ 15 s.

## Tant que tu y es : préventifs et agenda (28 décembre)
- [x] Liste dépannage : retour à l'alerte orangée d'origine.
- [x] Préventifs : points ouverts par ferme, clôture avec confirmation.
- [x] Agenda : règles d'injection dans les rendez-vous préventifs, aperçu à copier, tests ; essayé dans le navigateur avec des données de test.
- [ ] (attend le propriétaire : aucun agenda externe relié) Brancher `agendaExterne()` sur Google ou Outlook.

## Refonte indexation PDF
- [ ] File persistante, publication atomique et déduplication : script à exécuter (modifications Supabase désactivées).
- [x] Préparation avec dernière année présélectionnée, suivi et commandes pause/reprise/erreurs ; essai PC/téléphone avec données simulées.
- [x] Traitement durable autonome sans embeddings séquentiels ; 510 tests et SQL de reprise/déduplication/RLS vérifiés sur base jetable, lecture réelle de 25 pages du PDF 104 Mo en 1,9 s.
- [ ] (attend le script SQL et la publication) Vérifier un dossier complet en arrière-plan sur le site publié ; pas de cron ni de travail côté navigateur.

## Corrections critiques du 28 décembre
- [x] Relais : vrai numéro confirmé, relève nocturne configurable, jetons HMAC distincts par concession ; tests du passage minuit et de l’isolation.
- [x] Rapports rejoués : mise à jour transactionnelle du contenu, horaires et pièces, test sur base jetable ; aucune double déduction du camion.
- [x] Pièces incomplètes bloquées, pièces retirées avec les robots décochés, onze jours fériés nationaux, brouillons vides ignorés, import strict code ou nom + commune.
- [x] Désactivation sans suppression d’historique, protection Super-Admin serveur et SQL ; réinitialisation de mot de passe sur connexion, Équipe et Super-Admin.
- [x] Session locale immédiate, rafraîchissement au retour du réseau et délai Supabase de 10 secondes, sans réduire les délais Gemini.
- [x] Prix via RPC protégé, suppression catalogue réservée aux gestionnaires, index room_id/date, retrait TRUNCATE et anciens RPC ; script testé sur base jetable.
- [x] 539 tests Vitest, compilation verte, relecture sans défaut critique/élevé ; parcours mot de passe essayé PC/téléphone avec Supabase simulé.
- [ ] Activation en base : exécuter corrections-critiques-v3.sql (outil de migration désactivé), puis publier.
- [ ] MacroDroid : remplacer les deux adresses par celles de la concession dans le réglage du relais ; confirmez l’heure de relève (08:00 provisoire).
- [ ] Supabase Auth : autoriser /reinitialiser-mot-de-passe sur le site publié et l’aperçu dans Authentication → URL Configuration → Redirect URLs ; envoi et réception d’un vrai e-mail non vérifiés.
- [ ] Vérifier les parcours connectés réels des interventions, relais et désactivations après application SQL ; essais actuels unitaires et base jetable, pas avec le compte du propriétaire.

## Correctifs prioritaires du 29/12/2026
- [x] Corriger le script SQL de sécurité et archiver les scripts IA/indexation/messagerie sans les appliquer en production.
- [x] Proposer les deux fins de transfert, afficher leur échéance exacte.
- [x] Protéger le retrait d'un technicien programmé avec remplacement et notification du relais.
- [x] Réactiver les membres désactivés sans recréer leur compte.
- [x] Borner les envois jusqu'au corps complet et relire l'historique sans bloquer.
- [x] Réessayer « Marquer fait » avec le même identifiant ; tests et relecture.

- [ ] (attend l’exécution par le propriétaire dans Supabase) Appliquer le script SQL prioritaire corrigé avant publication, puis vérifier le renvoi sur le téléphone MacroDroid réel.

## Correctifs moyens du 29/12/2026
- [x] Relais et import : relève indépendante, téléphone normalisé, refus sans numéro, repli nom/commune.
- [x] Sauvegardes : horaires longs, actions obsolètes, Codial protégé, Optitraite, rappels idempotents.
- [x] Saisie : quantités par robot, confirmations, erreurs françaises, libération micro, destinataires actifs.
- [x] Stats et anonymisation de toutes les questions IA.
- [x] TypeScript et 610 tests réussis ; point de droits relevé par la relecture corrigé sans migration, navigateur /auth vérifié.

## Performance et maintenabilité (29/12/2026)
- [x] Liste des conversations en une requête (avec repli), polices auto-hébergées, `traite.ts` découpé par domaine, bandeau « Mettre à jour » sans perte de brouillon.
- [ ] (attend l'exécution par le propriétaire dans Supabase) `.lovable/sql/messagerie-liste-conversations.sql`.

## Six améliorations (29/12/2026)
- [x] Relais (journal, test, alerte Super-Admin), avis IA et rapport pré-rempli, restauration de robot, alerte pièce < 12 mois, concessions en attente, module « Conseil de performance » ; tests et script SQL essayé sur base jetable.
- [ ] (attend l'exécution par le propriétaire dans Supabase) `.lovable/sql/six-ameliorations.sql`, puis publier.
- [ ] (connexion de test indisponible pour Supabase externe) Vérification des nouveaux écrans en étant connecté, et d'un appel réel du téléphone MacroDroid.

## Sécurité messagerie et clés (29/12/2026)
- [x] Script `fix-rls-chat.sql` (règles par opération, droits navigateurs retirés), contrôle automatique de l'import du client d'administration, `.env.example` ; 668 tests réussis.
- [x] `.lovable/sql/fix-rls-chat.sql` en place dans la base (vérifié le 29/12).
- [x] `.env` conservé dans Git, au choix du propriétaire (29/12/2026) : valeurs publiques seulement, nécessaires à la construction du site.

## Modification tout ou rien (29/12/2026)
- [x] Fonction SQL unique, contrôle de version, repli tant que le script manque ; 680 tests réussis.
- [x] `.lovable/sql/rpc-modifier-intervention.sql` en place dans la base (vérifié le 29/12).

## Six correctifs de durcissement (29/12/2026)
- [x] Concessions en attente bloquées (notifications, liste de dépannage et services liés), recherche web sur `GEMINI_WEB_SEARCH=true`, « Copier réf. », adresse du relais stricte ; 701 tests réussis.
- [ ] (attend l'exécution par le propriétaire dans Supabase) `.lovable/sql/durcissement-final.sql`.
- [ ] (impossible ici) Retrait de `.env` de Git : `.gitignore` est géré par Lovable et non modifiable.
- [x] Ouverture à froid sans réseau (mode Avion) : parc, historique récent et saisie en brouillon ; essayé en navigateur avec des données fictives.
- [ ] (connexion de test indisponible) Vérification du hors ligne sur un vrai téléphone connecté

## Agenda simplifié (02/01/2027)
- [x] Équipe en premier, Dorian Hamel hors planning, « Astreinte + Dépannage » d'après le roulement, onglet Astreinte allégé, Alobees retiré.
