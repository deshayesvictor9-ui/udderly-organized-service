import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, RefreshCw, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { analyserDictee, attendreAnalyse, demarrerEnregistrement, DicteeSansSuite, ErreurDictee, MESSAGE_CONNEXION, type Enregistrement } from "@/lib/dictee";
import { analyserAudioIntervention } from "@/lib/dictee.functions";
import { garderPhotosBrouillon, lirePhotosBrouillon, type PhotoGardee } from "@/lib/photos-brouillon";
import type { ChampsDictes } from "@/lib/traite";

const DUREE_MAX_S = 300;

type Etat = "repos" | "demarrage" | "ecoute" | "analyse";

const chrono = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Les enregistrements pas encore transcrits sont rangés sur l'appareil, à côté des photos du brouillon. */
const cleEnregistrements = (cleBrouillon: string) => `${cleBrouillon}:dictee`;
export const oublierDictee = (cleBrouillon: string) => garderPhotosBrouillon(cleEnregistrements(cleBrouillon), []);
/** Enregistrements réellement gardés sur l'appareil pour ce brouillon. */
export const audiosGardes = (cleBrouillon: string) => lirePhotosBrouillon(cleEnregistrements(cleBrouillon));

export type EtatDictee = { occupee: boolean; enAttente: number; /** Identifiants des enregistrements en attente. */ audios: string[] };

export function DicteeVocale({ onChamps, cleAudio, onEtat }: { onChamps: (champs: ChampsDictes) => void; /** Brouillon auquel rattacher l'audio : il survit à une fermeture de l'écran. */ cleAudio?: string; onEtat?: (etat: EtatDictee) => void }) {
  const envoyer = useServerFn(analyserAudioIntervention);
  const [etat, setEtat] = useState<Etat>("repos");
  const [secondes, setSecondes] = useState(0);
  const [erreur, setErreur] = useState("");
  // Audio gardé jusqu'à une transcription réussie, du plus ancien au plus récent.
  const [attente, setAttente] = useState<PhotoGardee[]>([]);
  const file = useRef<PhotoGardee[]>([]);
  const enregistrement = useRef<Enregistrement | null>(null);
  const analyse = useRef<AbortController | null>(null);
  const remplir = useRef(onChamps);
  remplir.current = onChamps;

  function changerAttente(liste: PhotoGardee[]) {
    file.current = liste;
    setAttente(liste);
    if (cleAudio) void garderPhotosBrouillon(cleEnregistrements(cleAudio), liste);
  }

  useEffect(() => {
    if (!cleAudio) return;
    let actif = true;
    void lirePhotosBrouillon(cleEnregistrements(cleAudio)).then((gardes) => {
      if (actif && gardes.length > 0) changerAttente([...gardes.filter((g) => !file.current.some((a) => a.id === g.id)), ...file.current]);
    });
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleAudio]);

  useEffect(() => onEtat?.({ occupee: etat !== "repos", enAttente: attente.length, audios: attente.map((a) => a.id) }), [etat, attente, onEtat]);

  // Coupe le micro si l'on quitte l'écran en cours de dictée.
  const autorisation = useRef<AbortController | null>(null);
  useEffect(() => () => { autorisation.current?.abort(); try { enregistrement.current?.annuler(); } finally { analyse.current?.abort(); } }, []);

  useEffect(() => {
    if (etat !== "ecoute") return;
    const minuteur = window.setInterval(() => setSecondes((s) => s + 1), 1000);
    return () => window.clearInterval(minuteur);
  }, [etat]);

  async function demarrer() {
    setErreur("");
    setSecondes(0);
    setEtat("demarrage");
    try {
      const controle = new AbortController();
      autorisation.current = controle;
      const recu = await demarrerEnregistrement(controle.signal);
      if (controle.signal.aborted) { recu.annuler(); return; }
      enregistrement.current = recu;
      setEtat("ecoute");
    } catch (e) {
      setErreur(e instanceof ErreurDictee ? e.message : "Impossible de démarrer le micro sur cet appareil.");
      setEtat("repos");
    }
  }

  /** Transcrit les enregistrements en attente, dans l'ordre ; chacun n'est effacé qu'une fois son texte reçu. */
  async function transcrire(preparer?: () => Promise<Blob>) {
    const controle = new AbortController();
    analyse.current = controle;
    setErreur("");
    setEtat("analyse");
    try {
      if (preparer) changerAttente([...file.current, { id: crypto.randomUUID(), image: await preparer() }]);
      for (let suivant = file.current[0]; suivant && !controle.signal.aborted; suivant = file.current[0]) {
        const { id, image } = suivant;
        try {
          const champs = await attendreAnalyse(() => analyserDictee(image, envoyer), controle.signal);
          if (controle.signal.aborted) return;
          changerAttente(file.current.filter((a) => a.id !== id));
          remplir.current(champs);
        } catch (e) {
          if (e instanceof DicteeSansSuite && !controle.signal.aborted) changerAttente(file.current.filter((a) => a.id !== id));
          throw e;
        }
      }
    } catch (e) {
      if (!controle.signal.aborted) setErreur(e instanceof ErreurDictee ? e.message : MESSAGE_CONNEXION);
    } finally {
      if (analyse.current === controle) { analyse.current = null; setEtat("repos"); }
    }
  }

  async function arreter() {
    const enCours = enregistrement.current;
    if (!enCours) return;
    enregistrement.current = null;
    await transcrire(() => enCours.arreter());
  }

  function annulerAnalyse() {
    analyse.current?.abort();
    analyse.current = null;
    setErreur("");
    setEtat("repos");
  }

  // Arrêt automatique à la durée maximale.
  useEffect(() => {
    if (etat === "ecoute" && secondes >= DUREE_MAX_S) void arreter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondes, etat]);

  // Compact : un petit bouton tout en haut du formulaire, sans panneau ni texte d'aide permanent.
  return (
    <section className="flex flex-col gap-1.5" aria-label="Dictée vocale">
      {etat === "ecoute" ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-destructive" role="status">
            <span className="relative flex size-3 shrink-0" aria-hidden>
              <span className="absolute inline-flex size-full rounded-full bg-destructive opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-3 rounded-full bg-destructive" />
            </span>
            <span className="truncate">Enregistrement en cours</span>
            <span className="font-mono tabular-nums">{chrono(secondes)}</span>
          </p>
          <button type="button" className="tap-sm bg-destructive text-destructive-foreground" onClick={() => void arreter()}>
            <Square className="size-4 fill-current" aria-hidden />
            Arrêter et analyser
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="tap-sm w-full border-2 border-primary bg-card text-primary hover:bg-secondary"
          title="Dites le type d'intervention, le temps passé, le problème, les travaux et les pièces changées. Vous relisez avant d'enregistrer."
          onClick={() => void demarrer()}
          disabled={etat !== "repos"}
        >
          {etat === "analyse" ? <Loader2 className="size-5 motion-safe:animate-spin" aria-hidden /> : <Mic className="size-5" aria-hidden />}
          {etat === "analyse" ? "Analyse de la dictée…" : "Dicter le rapport"}
        </button>
      )}
      {etat === "analyse" && <button type="button" className="tap-sm border-2 border-border bg-card text-foreground" onClick={annulerAnalyse}>Annuler l’analyse</button>}
      {erreur && (
        <p role="alert" className="flex items-start gap-1.5 rounded-lg border-2 border-destructive bg-destructive/10 px-2 py-1.5 text-sm font-semibold text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {erreur}
        </p>
      )}
      {etat === "repos" && attente.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-lg border-2 border-warning bg-warning-soft p-2 text-warning-soft-foreground">
          <p role="status" className="text-sm font-semibold">
            {attente.length > 1 ? `${attente.length} dictées gardées sur cet appareil, pas encore transcrites.` : "Dictée gardée sur cet appareil, pas encore transcrite."}
          </p>
          <button type="button" className="tap-sm tap-primary w-full" onClick={() => void transcrire()}>
            <RefreshCw className="size-4" aria-hidden />
            Réessayer la transcription
          </button>
          <button type="button" className="min-h-9 text-sm underline underline-offset-4" onClick={() => { setErreur(""); changerAttente([]); }}>
            {attente.length > 1 ? "Supprimer ces enregistrements" : "Supprimer cet enregistrement"}
          </button>
        </div>
      )}
    </section>
  );
}
