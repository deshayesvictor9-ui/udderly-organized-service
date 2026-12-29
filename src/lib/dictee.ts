// Dictée vocale côté téléphone : enregistrement du micro et préparation de l'envoi.
import type { ResultatDictee } from "@/lib/dictee.functions";
import { LIMITE_DICTEE } from "@/lib/quotas";
import { dicteeExploitable, type ChampsDictes } from "@/lib/traite";

/** Erreur dont le message peut être montré tel quel au technicien. */
export class ErreurDictee extends Error {}
/** Renvoyer le même enregistrement ne servirait à rien (trop court, trop long, rien d'audible). */
export class DicteeSansSuite extends ErreurDictee {}

const FORMATS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

const MESSAGES: Record<string, string> = {
  cle_manquante: "La dictée n'est pas encore activée : la clé Gemini n'est pas renseignée.",
  ia_saturee: "L'analyse est momentanément saturée. Réessayez dans une minute.",
  ia_trop_longue: "L'analyse prend trop de temps. Réessayez avec une dictée plus courte, ou saisissez le rapport à la main.",
  [LIMITE_DICTEE]: LIMITE_DICTEE,
};
export const MESSAGE_CONNEXION = "Connexion impossible : l'enregistrement n'a pas pu être analysé. Vérifiez le réseau puis réessayez.";
const MESSAGE_ANALYSE = "L'analyse de la dictée a échoué. Réessayez, ou saisissez le rapport à la main.";
const MESSAGE_MICRO = "Impossible de démarrer le micro sur cet appareil.";

export function messageMicro(e: unknown): string {
  const nom = e instanceof DOMException ? e.name : "";
  if (nom === "NotAllowedError" || nom === "SecurityError")
    return "Micro refusé. Autorisez l'accès au micro dans les réglages du navigateur, puis réessayez.";
  if (nom === "NotFoundError" || nom === "OverconstrainedError") return "Aucun micro détecté sur cet appareil.";
  if (nom === "NotReadableError") return "Le micro est déjà utilisé par une autre application.";
  return MESSAGE_MICRO;
}

export type Enregistrement = { arreter: () => Promise<Blob>; annuler: () => void };

export async function demarrerEnregistrement(signal?: AbortSignal): Promise<Enregistrement> {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new ErreurDictee("Ce navigateur ne permet pas d'enregistrer le micro.");
  }
  let flux: MediaStream;
  try {
    flux = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw new ErreurDictee(messageMicro(e));
  }
  const couper = () => { flux.getTracks().forEach((t) => t.stop()); signal?.removeEventListener("abort", couper); };
  if (signal?.aborted) { couper(); throw new ErreurDictee("Enregistrement annulé."); }
  signal?.addEventListener("abort", couper, { once: true });
  const format = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
  let enregistreur: MediaRecorder;
  try {
    // Débit réduit : la voix reste nette et l'envoi passe sur un réseau faible.
    enregistreur = new MediaRecorder(flux, format ? { mimeType: format, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 });
    enregistreur.start(1000);
  } catch {
    couper();
    throw new ErreurDictee(MESSAGE_MICRO);
  }
  const morceaux: Blob[] = [];
  enregistreur.ondataavailable = (e) => {
    if (e.data.size > 0) morceaux.push(e.data);
  };

  return {
    arreter: () =>
      new Promise<Blob>((resolve, reject) => {
        const minuteur = setTimeout(() => {
          enregistreur.onstop = null;
          couper();
          reject(new ErreurDictee("Le micro n'a pas terminé l'enregistrement. Recommencez la dictée."));
        }, 5_000);
        const finir = () => {
          clearTimeout(minuteur);
          couper();
          resolve(new Blob(morceaux, { type: enregistreur.mimeType || format || "audio/webm" }));
        };
        if (enregistreur.state === "inactive") return finir();
        enregistreur.onstop = finir;
        try { enregistreur.stop(); } catch {
          clearTimeout(minuteur);
          couper();
          reject(new ErreurDictee(MESSAGE_MICRO));
        }
      }),
    annuler: () => {
      enregistreur.onstop = null;
      try { if (enregistreur.state !== "inactive") enregistreur.stop(); } finally { couper(); }
    },
  };
}

function enBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.onload = () => resolve(String(lecteur.result).split(",")[1] ?? "");
    lecteur.readAsDataURL(blob);
  });
}

type Envoi = (o: { data: { audio: string; mimeType: string } }) => Promise<ResultatDictee>;

/** Limite toute l'attente côté appareil ; une réponse annulée ne remplit jamais le formulaire. */
export function attendreAnalyse<T>(action: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new ErreurDictee("Analyse annulée.")); return; }
    const annuler = () => { nettoyer(); reject(new ErreurDictee("Analyse annulée.")); };
    const minuteur = setTimeout(() => {
      nettoyer();
      reject(new ErreurDictee(MESSAGES["ia_trop_longue"]));
    }, 50_000);
    const nettoyer = () => { clearTimeout(minuteur); signal.removeEventListener("abort", annuler); };
    signal.addEventListener("abort", annuler, { once: true });
    Promise.resolve().then(action).then(
      (valeur) => { nettoyer(); resolve(valeur); },
      (erreur: unknown) => { nettoyer(); reject(erreur); },
    );
  });
}

/** Envoie l'enregistrement à l'analyse et renvoie les champs du formulaire. */
export async function analyserDictee(audio: Blob, envoyer: Envoi): Promise<ChampsDictes> {
  if (audio.size < 1024) throw new DicteeSansSuite("Enregistrement trop court. Recommencez en parlant quelques secondes.");
  if (audio.size > 5_500_000) throw new DicteeSansSuite("L'enregistrement est trop long. Dictez le rapport en moins de 5 minutes.");
  let resultat: ResultatDictee;
  try {
    resultat = await envoyer({ data: { audio: await enBase64(audio), mimeType: audio.type || "audio/webm" } });
  } catch {
    throw new ErreurDictee(MESSAGE_CONNEXION);
  }
  if (!resultat.ok) throw new ErreurDictee(MESSAGES[resultat.erreur] ?? MESSAGE_ANALYSE);
  const c = resultat.champs;
  if (!dicteeExploitable(c)) {
    throw new DicteeSansSuite("Rien d'exploitable dans l'enregistrement. Rapprochez-vous du micro et recommencez.");
  }
  return c;
}
