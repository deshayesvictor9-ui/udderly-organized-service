# Roadmap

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
- [ ] (attend l'autorisation de modifier la base) Date de mise en route et garantie constructeur 1 an : colonnes `equipements.commissioning_date` et `intervention_parts.under_warranty`, saisie, bandeau vert, case « Garantie (à conserver) », PDF, badge et filtre au secrétariat
- [ ] (attend l'autorisation de modifier la base) Date/heure de validation Codial (`interventions.processed_erp_at`, remplie par un déclencheur) affichée à côté de « Saisi ✓ »
- [ ] (attend l'autorisation de modifier la base, et le choix du compte propriétaire) Espace Super-Admin `/super-admin` : `concessions.is_active`, liste protégée `super_admins` (avec concession inspectée), `current_concession_id()` qui suit la concession inspectée et coupe l'accès d'une concession suspendue, fonctions serveur (liste, création avec premier admin, modification, suspension, suppression, équipe), bandeau « Mode Super-Admin », écran « accès suspendu »
