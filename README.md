# Udderly Organized Service

Crée une application web progressive (PWA) en français nommée "TraiteTrack", dédiée au suivi des interventions techniques sur robots de traite et matériel d'élevage.

Design & Ergonomie :
- Interface "Mobile-First" pensée pour des techniciens sur le terrain (gros boutons tactiles faciles à cliquer avec des gants, fort contraste lisible dans un bâtiment sombre, palette bleu marine / ardoise / blanc avec touches orange pour les actions rapides et rouge pour les alertes).
- Parfaitement responsive avec une vue bureau (PC) optimisée pour le secrétariat.

Structure des écrans à créer avec des données de démonstration réalistes (2 fermes, 4 équipements comme "Robot 1", "Robot 2", "Système vapeur", "Tank à lait", et quelques interventions passées) :

1. Écran Accueil (Technicien) :
- Barre de recherche rapide par nom de ferme.
- Gros bouton flottant très visible "Scanner un QR Code" (ouvre une modale de simulation pour l'instant).
- Liste des fermes avec le nombre d'équipements et la date de dernière intervention.

2. Fiche Ferme :
- Infos de la ferme (nom, commune, téléphone cliquable, note d'accès).
- Liste des équipements de la ferme avec bouton "+ Ajouter un équipement".

3. Fiche Équipement :
- En-tête : Nom de l'équipement, catégorie (Robot de traite, Système de désinfection, Groupe de vide, Tank, Compresseur, Autre), numéro de série, bouton "QR Code".
- Bandeau rouge d'alerte "Panne récurrente" en haut (exemple statique pour l'instant : "Alerte : la pièce ref 98765432 a été changée 2 fois ces 90 derniers jours").
- Gros bouton "+ Nouvelle intervention".
- 2 onglets :
  * "Historique" : liste chronologique des interventions passées (date, type, technicien, problème résumé, pièces changées).
  * "Notes entre techs" : zone de texte privée réservée à l'équipe (avec mention visible "Privé équipe - jamais imprimé sur le rapport").

4. Formulaire "Nouvelle intervention" :
- Sélecteur bien visible en haut entre 2 modes : "Dépannage" et "Maintenance préventive".
  * Si "Dépannage" : afficher le champ "Temps passé (heures / minutes)" et les champs "Problème constaté" + "Travaux effectués".
  * Si "Maintenance préventive" : masquer le champ "Temps passé" et afficher un champ "Remarques spéciales maintenance" en plus des travaux effectués.
- Champ Date (pré-rempli à aujourd'hui) et Nom du technicien.
- Section "Pièces changées" : liste dynamique où l'on peut ajouter autant de lignes que voulu, chaque ligne ayant : Référence pièce, Désignation (optionnelle), Quantité (défaut 1), et une case à cocher "À recommander".
- Sauvegarde automatique du brouillon dans le localStorage pour ne rien perdre si le réseau coupe.

5. Vue "Secrétariat" (accessible depuis le menu) :
- Tableau propre pensé pour un écran PC listant toutes les interventions récentes : Date, Ferme, Équipement, Type, Temps (ou "Préventif"), Technicien, nombre de pièces, badge rouge si au moins une pièce est "À recommander", et une case à cocher "Saisi dans Codial".

N'utilise pas encore de base de données externe : mets tout en état local avec les données de démo pour que je valide l'interface d'abord.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/2c29f5c7-779b-4199-a146-e06abce0e44e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
