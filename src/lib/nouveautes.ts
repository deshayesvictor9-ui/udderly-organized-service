// Fenêtre « Dernière mise à jour » montrée une fois à l'ouverture de l'application après chaque mise à jour.
// À CHAQUE modification visible de l'application : augmenter `version` (dernier chiffre, puis 2.9.0 après 2.8.99),
// mettre la date du jour et REMPLACER `points` par les nouveautés de cette mise à jour, en phrases courtes pour le terrain.
// Seule la dernière mise à jour est gardée : quelqu'un qui en a manqué plusieurs ne voit que celle-ci.
export const MISE_A_JOUR = {
  version: "2.8.9",
  date: "2026-12-22",
  points: [
    "Pièces : bouton « Valider la pièce », qui la replie sur une petite ligne ; la recherche sert à la suivante.",
    "Une même pièce peut être posée sur plusieurs robots à la fois (VMS 1 + VMS 2).",
    "« À commander » est coché d'office sur chaque nouvelle pièce.",
    "« Dicter le rapport » : petit bouton tout en haut de la fiche.",
    "Photos allégées automatiquement sur le téléphone avant l'envoi.",
    "Encart « Tant que tu y es » : rappels des robots dans la Liste dépannage et la fiche d'intervention.",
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
