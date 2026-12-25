// File d'attente locale : les actions rapides (compresseur fait, réglage compresseur, secteur) partent tout de suite
// quand le réseau est là ; sinon elles sont gardées sur l'appareil et renvoyées dès que la connexion revient.
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { reglerCompresseur, reglerSecteur, validerCompresseur, type ResultatCompresseur } from "./compresseurs.functions";
import { ESSAIS_MAX_FILE, etatReseau, lireFileAttente, type ActionFile, type EntreeFile, type EtatReseau } from "./traite";

const cle = (userId: string) => `laitsfix:file-attente:${userId}`;

type Valeur = {
  etat: EtatReseau;
  enAttente: EntreeFile[];
  /** "envoye" : enregistré ; "en-attente" : gardé sur l'appareil. Lève une erreur si le serveur refuse l'action. */
  soumettre: (action: ActionFile) => Promise<"envoye" | "en-attente">;
  /** Relance l'envoi de la file tout de suite. */
  synchroniser: () => void;
};

const Contexte = createContext<Valeur | null>(null);

/** Fiche à jour mais ligne d'historique manquante : le même avertissement à l'envoi direct et au renvoi de la file. */
function avertirHistorique(r: ResultatCompresseur): void {
  if (r.ok && r.historique === false) toast.warning("La fiche est à jour, mais la ligne d'historique n'a pas pu être écrite (accès à la base manquant).");
}

function lire(userId: string): EntreeFile[] {
  try {
    return lireFileAttente(window.localStorage.getItem(cle(userId)));
  } catch {
    return [];
  }
}

/** Monté sur les pages connectées (rendues dans le navigateur). */
export function FileAttenteProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const qc = useQueryClient();
  const valider = useServerFn(validerCompresseur);
  const regler = useServerFn(reglerCompresseur);
  const secteur = useServerFn(reglerSecteur);
  const [file, setFile] = useState<EntreeFile[]>([]);
  const [enLigne, setEnLigne] = useState(true);
  const [synchronise, setSynchronise] = useState(false);
  const fileRef = useRef<EntreeFile[]>([]);
  const envoiEnCours = useRef(false);

  const ecrire = useCallback(
    (suivante: EntreeFile[]) => {
      fileRef.current = suivante;
      setFile(suivante);
      try {
        window.localStorage.setItem(cle(userId), JSON.stringify(suivante));
      } catch {
        // Sans stockage, la file ne vit que le temps de la session.
      }
    },
    [userId],
  );

  const envoyer = useCallback(
    (action: ActionFile): Promise<ResultatCompresseur> => {
      if (action.type === "compresseur-fait") return valider({ data: { fermeId: action.fermeId, date: action.date, notes: action.notes } });
      if (action.type === "compresseur-reglage") return regler({ data: { fermeId: action.fermeId, intervalle: action.intervalle, notes: action.notes, dernier: action.dernier } });
      return secteur({ data: { fermeId: action.fermeId, secteur: action.secteur } });
    },
    [valider, regler, secteur],
  );

  const rafraichir = useCallback(() => qc.invalidateQueries({ queryKey: ["fermes", userId] }), [qc, userId]);

  // Vide la file dans l'ordre. Un refus du serveur retire l'action ; une panne de réseau arrête l'envoi jusqu'au prochain essai.
  const synchroniser = useCallback(async () => {
    if (envoiEnCours.current || fileRef.current.length === 0 || !navigator.onLine) return;
    envoiEnCours.current = true;
    let envoyees = 0;
    try {
      while (fileRef.current.length > 0) {
        const entree = fileRef.current[0];
        if (!entree) break;
        try {
          const r = await envoyer(entree.action);
          ecrire(fileRef.current.filter((e) => e.id !== entree.id));
          if (r.ok) {
            envoyees++;
            avertirHistorique(r);
          } else toast.error(`Action en attente refusée : ${r.erreur}`);
        } catch {
          const essais = entree.essais + 1;
          if (essais >= ESSAIS_MAX_FILE) {
            ecrire(fileRef.current.filter((e) => e.id !== entree.id));
            toast.error("Une action en attente n'a pas pu être envoyée après plusieurs essais : elle a été retirée, refaites-la.");
            continue;
          }
          ecrire(fileRef.current.map((e) => (e.id === entree.id ? { ...e, essais } : e)));
          break;
        }
      }
    } finally {
      envoiEnCours.current = false;
    }
    if (envoyees > 0) {
      await rafraichir();
      if (fileRef.current.length === 0) {
        setSynchronise(true);
        toast.success(envoyees > 1 ? `${envoyees} actions en attente synchronisées` : "Action en attente synchronisée");
      }
    }
  }, [envoyer, ecrire, rafraichir]);

  // À l'ouverture : la file laissée sur l'appareil, puis un essai d'envoi ; ensuite à chaque retour du réseau et toutes les 30 s.
  useEffect(() => {
    fileRef.current = lire(userId);
    setFile(fileRef.current);
    setEnLigne(navigator.onLine);
    const retour = () => {
      setEnLigne(true);
      void synchroniser();
    };
    const coupure = () => setEnLigne(false);
    window.addEventListener("online", retour);
    window.addEventListener("offline", coupure);
    void synchroniser();
    const minuterie = window.setInterval(() => void synchroniser(), 30_000);
    return () => {
      window.removeEventListener("online", retour);
      window.removeEventListener("offline", coupure);
      window.clearInterval(minuterie);
    };
  }, [userId, synchroniser]);

  // « Synchronisé » reste affiché quelques secondes avant de revenir à « En ligne ».
  useEffect(() => {
    if (!synchronise) return;
    const minuterie = window.setTimeout(() => setSynchronise(false), 8000);
    return () => window.clearTimeout(minuterie);
  }, [synchronise]);

  const soumettre = useCallback(
    async (action: ActionFile): Promise<"envoye" | "en-attente"> => {
      const garder = () => {
        ecrire([...fileRef.current, { id: crypto.randomUUID(), creeLe: new Date().toISOString(), essais: 0, action }]);
        return "en-attente" as const;
      };
      if (!navigator.onLine) return garder();
      let r: ResultatCompresseur;
      try {
        r = await envoyer(action);
      } catch {
        // Le serveur n'a pas répondu (réseau coupé en route) : l'action attend sur l'appareil.
        return garder();
      }
      if (!r.ok) throw new Error(r.erreur);
      await rafraichir();
      avertirHistorique(r);
      return "envoye";
    },
    [envoyer, ecrire, rafraichir],
  );

  const valeur = useMemo<Valeur>(
    () => ({ etat: etatReseau(enLigne, file.length, synchronise), enAttente: file, soumettre, synchroniser: () => void synchroniser() }),
    [enLigne, file, synchronise, soumettre, synchroniser],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useFileAttente(): Valeur {
  const valeur = useContext(Contexte);
  if (!valeur) throw new Error("useFileAttente doit être utilisé sous FileAttenteProvider");
  return valeur;
}
