import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { analyserDictee, attendreAnalyse, demarrerEnregistrement, ErreurDictee, MESSAGE_CONNEXION, type Enregistrement } from "@/lib/dictee";
import { analyserAudioIntervention } from "@/lib/dictee.functions";
import type { ChampsDictes } from "@/lib/traite";

const DUREE_MAX_S = 300;

type Etat = "repos" | "demarrage" | "ecoute" | "analyse";

const chrono = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function DicteeVocale({ onChamps }: { onChamps: (champs: ChampsDictes) => void }) {
  const envoyer = useServerFn(analyserAudioIntervention);
  const [etat, setEtat] = useState<Etat>("repos");
  const [secondes, setSecondes] = useState(0);
  const [erreur, setErreur] = useState("");
  const enregistrement = useRef<Enregistrement | null>(null);
  const analyse = useRef<AbortController | null>(null);

  // Coupe le micro si l'on quitte l'écran en cours de dictée.
  useEffect(() => () => { enregistrement.current?.annuler(); analyse.current?.abort(); }, []);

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
      enregistrement.current = await demarrerEnregistrement();
      setEtat("ecoute");
    } catch (e) {
      setErreur(e instanceof ErreurDictee ? e.message : "Impossible de démarrer le micro sur cet appareil.");
      setEtat("repos");
    }
  }

  async function arreter() {
    const enCours = enregistrement.current;
    if (!enCours) return;
    enregistrement.current = null;
    const controle = new AbortController();
    analyse.current = controle;
    setEtat("analyse");
    try {
      const champs = await attendreAnalyse(async () => analyserDictee(await enCours.arreter(), envoyer), controle.signal);
      if (!controle.signal.aborted) onChamps(champs);
    } catch (e) {
      if (!controle.signal.aborted) setErreur(e instanceof ErreurDictee ? e.message : MESSAGE_CONNEXION);
    } finally {
      if (analyse.current === controle) { analyse.current = null; setEtat("repos"); }
    }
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
    </section>
  );
}
