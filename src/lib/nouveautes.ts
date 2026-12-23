import type { Role } from "@/lib/traite";

// Fenêtre « Dernière mise à jour » montrée une fois à l'ouverture de l'application après chaque mise à jour.
// Pour une mise à jour IMPORTANTE seulement (jamais pour une petite correction ou un ajustement, demandé le 22/12/2026) :
// augmenter `version` (dernier chiffre, puis 2.9.0 après 2.8.99), mettre la date du jour et REMPLACER `points` par les
// nouveautés de cette mise à jour, en phrases courtes pour le terrain.
// L'annonce automatique montre seulement la dernière ; l'historique se consulte à la demande.
export const MISE_A_JOUR = {
  version: "2.9.2",
  date: "2026-12-23",
  titre: "mise à jour temps",
  // « Thème : détail » — le thème avant « : » est affiché en gras dans la fenêtre.
  points: [
    "Brouillon : en quittant une intervention, choisissez de le conserver ou de le supprimer avec ses photos.",
    "Accueil : retrouvez les brouillons conservés dans les rapports en attente sur cet appareil.",
    "Nouveautés : consultez les dix dernières mises à jour depuis cette fenêtre ou Paramètres → À propos.",
  ],
} as const;

/** Variation du titre uniquement : les nouveautés et leur version restent identiques pour tous. */
export function titreMiseAJour(role: Role): string {
  return role === "tech" ? "émulateur PS5" : MISE_A_JOUR.titre;
}

/** Dix mises à jour fonctionnelles, de la plus récente à la plus ancienne (sans inventer de versions historiques). */
export const HISTORIQUE_MISES_A_JOUR = [
  { titre: MISE_A_JOUR.titre, resume: "Choix de garder ou supprimer le brouillon en quittant, et historique des nouveautés." },
  { titre: "Notifications push de la messagerie", resume: "Inscription de l’appareil, notifications en arrière-plan, diagnostic et bouton de test dans Paramètres." },
  { titre: "Modifier un dépannage", resume: "Un crayon pour compléter le texte d’une ligne de la Liste dépannage." },
  { titre: "À propos de Lait’s Track", resume: "Identité du créateur, fonctionnalités, mentions légales et accès aux nouveautés." },
  { titre: "Pièces à redonner", resume: "Emprunts entre collègues, liste partagée, filtres et restitution avec confirmation." },
  { titre: "Photos dans les chats", resume: "Jusqu’à trois photos compressées par message, avec aperçu et agrandissement." },
  { titre: "Une saisie référence / code-barres", resume: "Un champ commun lors de l’ajout d’une nouvelle pièce depuis une intervention." },
  { titre: "Un seul bouton + sur téléphone", resume: "Le bouton flottant de droite est masqué quand la barre basse propose déjà le +." },
  { titre: "Nouvelle intervention sans choix préalable du robot", resume: "Le formulaire s’ouvre sur le robot par défaut ; les autres robots se cochent directement dedans." },
  { titre: "Enregistrement, recherche et GPS", resume: "Un seul envoi pour enregistrer la fiche, résultats de pièces fusionnés, choix GPS et pièce validée rouvrable d’un appui." },
] as const;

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
