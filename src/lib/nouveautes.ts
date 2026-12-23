// Fenêtre « Dernière mise à jour » montrée une fois à l'ouverture de l'application après chaque mise à jour.
// Pour une mise à jour IMPORTANTE seulement (jamais pour une petite correction ou un ajustement, demandé le 22/12/2026) :
// augmenter `version` (dernier chiffre, puis 2.9.0 après 2.8.99), mettre la date du jour et REMPLACER `points` par les
// nouveautés de cette mise à jour, en phrases courtes pour le terrain.
// Seule la dernière mise à jour est gardée : quelqu'un qui en a manqué plusieurs ne voit que celle-ci.
export const MISE_A_JOUR = {
  version: "2.9.1",
  date: "2026-12-23",
  // « Thème : détail » — le thème avant « : » est affiché en gras dans la fenêtre.
  points: [
    "Intervention : formulaire plus compact, bouton « Valider » flottant, plusieurs robots sur une même fiche ou « Autre (hors robot) ».",
    "Pièces : choix du robot pour chaque pièce et alerte automatique « Pièce < 1 an » (garantie).",
    "Catalogue : recherche instantanée, modification rapide au crayon et import Codial.",
    "Liste dépannage : couleur par technicien, ferme reconnue, rappels « Tant que tu y es », tournée GPS et création de fiche en 1 clic.",
    "Pièces à redonner : nouvel onglet pour les pièces empruntées entre collègues.",
    "Secrétariat : résumé ouvert directement et « Valider Codial » en première position.",
    "Statistiques : bilans détaillés par client et nouveaux PDF.",
    "Photos : compression automatique, et mode hors ligne renforcé.",
    "Téléphone : barre du bas réglable par chacun.",
    "À propos : nouvel onglet dans Paramètres, avec le résumé de l'application.",
  ],
} as const;

const cle = (userId: string) => `laitsfix:nouveautes:${userId}`;

/** La fenêtre s'affiche tant que cette version n'a pas été vue sur cet appareil par ce compte. */
export function nouveautesAVoir(vue: string | null, version: string = MISE_A_JOUR.version): boolean {
  return vue !== version;
}

export function lireVersionVue(userId: string): string | null {
  try {
    return window.localStorage.getItem(cle(userId));
  } catch {
    return null;
  }
}

export function marquerVersionVue(userId: string, version: string = MISE_A_JOUR.version): void {
  try {
    window.localStorage.setItem(cle(userId), version);
  } catch {
    // Stockage indisponible : la fenêtre reviendra à la prochaine ouverture.
  }
}
