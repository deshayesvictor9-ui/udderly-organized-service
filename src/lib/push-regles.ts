// Règles des notifications push de la messagerie, sans accès au navigateur ni à la base (testées dans src/test/push.test.ts).
import { prenomDe, TITRE_CANAL_GENERAL, TITRE_CANAL_TECHNICIENS, type TypeSalon } from "./traite";

/** Services de notification des navigateurs : le serveur n'envoie jamais ailleurs. */
const HOTES_PUSH = ["fcm.googleapis.com", "android.googleapis.com", ".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

/** L'adresse d'abonnement d'un appareil doit être en https et appartenir à un service de notification connu. */
export function endpointPushAccepte(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) return false;
    const hote = url.hostname.toLowerCase();
    return HOTES_PUSH.some((h) => (h.startsWith(".") ? hote.endsWith(h) : hote === h));
  } catch {
    return false;
  }
}

/** Clé publique VAPID (base64url) en octets, pour `pushManager.subscribe`. Lève une erreur si la clé n'est pas lisible. */
export function octetsBase64Url(texte: string): Uint8Array<ArrayBuffer> {
  const propre = texte.trim().replace(/=+$/, "");
  if (!propre || !/^[A-Za-z0-9_-]+$/.test(propre)) throw new Error("cle_illisible");
  const base64 = propre.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (propre.length % 4)) % 4);
  const brut = atob(base64);
  const octets = new Uint8Array(new ArrayBuffer(brut.length));
  for (let i = 0; i < brut.length; i += 1) octets[i] = brut.charCodeAt(i);
  return octets;
}

export type EtatPush = "actives" | "coupees" | "non-inscrit" | "non-activees" | "bloquees" | "indisponible";

/** État réel de l'appareil, affiché dans Paramètres. */
export function etatPush(c: { supporte: boolean; permission: string | null; inscrit: boolean; coupe?: boolean }): EtatPush {
  if (!c.supporte || c.permission === null) return "indisponible";
  // Coupées par l'utilisateur dans Paramètres : l'appareil est retiré du compte.
  if (c.coupe) return "coupees";
  if (c.permission === "denied") return "bloquees";
  if (c.permission !== "granted") return "non-activees";
  return c.inscrit ? "actives" : "non-inscrit";
}

export const LIBELLE_ETAT_PUSH: Record<EtatPush, string> = {
  actives: "Notifications push actives",
  coupees: "Désactivées sur cet appareil",
  "non-inscrit": "Autorisées mais appareil non inscrit",
  "non-activees": "Non activées",
  bloquees: "Bloquées dans le navigateur",
  indisponible: "Non disponibles sur ce navigateur",
};

export const AIDE_IPHONE = "Sur iPhone, ajoutez d'abord Lait's Track à l'écran d'accueil (bouton Partager, puis « Sur l'écran d'accueil »), ouvrez-la depuis cette icône et réessayez.";

/** `force` : affichée et sonore quoi qu'il arrive (essai) ; `delai` : attente en millisecondes faite par le téléphone avant l'affichage. */
export type ChargePush = { title: string; body: string; url: string; tag: string; force?: boolean; delai?: number };

/** Notification d'un nouveau message : prénom de l'expéditeur en titre, aperçu court, lien direct vers le fil. */
export function chargeMessage(salon: { id: string; type: TypeSalon }, auteurNom: string, apercu: string): ChargePush {
  const prenom = prenomDe(auteurNom) || "Nouveau message";
  const canal = salon.type === "general" ? TITRE_CANAL_GENERAL : salon.type === "technicians" ? TITRE_CANAL_TECHNICIENS : null;
  const court = apercu.trim().replace(/\s+/g, " ");
  return {
    title: canal ? `${prenom} · ${canal}` : prenom,
    body: court.length > 120 ? `${court.slice(0, 119)}…` : court || "Nouveau message",
    url: `/messages?fil=${salon.id}`,
    tag: salon.id,
  };
}

/** Bandeau discret dans l'application : message d'un autre, application à l'écran, et ce fil pas déjà ouvert. */
export function doitAfficherBandeau(c: { auteurId: string; moi: string; salonId: string; filOuvert: string | null; pageVisible: boolean }): boolean {
  return c.auteurId !== c.moi && c.pageVisible && c.filOuvert !== c.salonId;
}

/**
 * Message reçu pendant que l'application est à l'écran. Elle sonne et vibre elle-même (si le réglage le permet), y compris dans
 * la conversation ouverte ; le bandeau ne sert que si l'appareil ne reçoit pas de vraie notification.
 */
export function alerteDansAppli(c: { auteurId: string; moi: string; salonId: string; filOuvert: string | null; pageVisible: boolean; son: boolean; pushActif: boolean }): { son: boolean; bandeau: boolean } {
  const recu = c.auteurId !== c.moi && c.pageVisible;
  return { son: recu && c.son, bandeau: !c.pushActif && doitAfficherBandeau(c) };
}

/** Fil visé par le lien d'une notification (« /messages?fil=… »), sinon null. */
export function filDuLien(url: string): string | null {
  try {
    const u = new URL(url, "https://app.invalid");
    return u.pathname === "/messages" ? u.searchParams.get("fil") || null : null;
  } catch {
    return null;
  }
}
