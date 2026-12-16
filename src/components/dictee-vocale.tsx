import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { analyserDictee, demarrerEnregistrement, ErreurDictee, MESSAGE_CONNEXION, type Enregistrement } from "@/lib/dictee";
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

  // Coupe le micro si l'on quitte l'écran en cours de dictée.
  useEffect(() => () => enregistrement.current?.annuler(), []);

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
    setEtat("analyse");
    try {
      onChamps(await analyserDictee(await enCours.arreter(), envoyer));
    } catch (e) {
      setErreur(e instanceof ErreurDictee ? e.message : MESSAGE_CONNEXION);
    }
    setEtat("repos");
  }

  // Arrêt automatique à la durée maximale.
  useEffect(() => {
    if (etat === "ecoute" && secondes >= DUREE_MAX_S) void arreter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondes, etat]);

  return (
    <section className="panel mt-4 flex flex-col gap-3 p-4" aria-label="Dictée vocale">
      {etat === "ecoute" ? (
        <>
          <p className="flex items-center gap-3 text-xl font-bold text-destructive" role="status">
            <span className="relative flex size-5 shrink-0" aria-hidden>
              <span className="absolute inline-flex size-full rounded-full bg-destructive opacity-75 motion-safe:animate-ping" />
              <span className="relative inline-flex size-5 rounded-full bg-destructive" />
            </span>
            Enregistrement en cours
            <span className="ml-auto font-mono tabular-nums">{chrono(secondes)}</span>
          </p>
          <button type="button" className="tap min-h-18 w-full bg-destructive text-xl text-destructive-foreground" onClick={() => void arreter()}>
            <Square className="size-7 fill-current" aria-hidden />
            Arrêter et analyser
          </button>
        </>
      ) : (
        <button type="button" className="tap tap-primary min-h-18 w-full text-2xl" onClick={() => void demarrer()} disabled={etat !== "repos"}>
          {etat === "analyse" ? <Loader2 className="size-8 motion-safe:animate-spin" aria-hidden /> : <Mic className="size-8" aria-hidden />}
          {etat === "analyse" ? "Analyse de la dictée…" : "Dicter le rapport"}
        </button>
      )}
      {etat !== "ecoute" && !erreur && (
        <p className="text-sm text-muted-foreground">
          Dites le type d'intervention, le temps passé, le problème, les travaux et les pièces changées. Vous relisez avant d'enregistrer.
        </p>
      )}
      {erreur && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-destructive bg-destructive/10 px-3 py-2 font-semibold text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {erreur}
        </p>
      )}
    </section>
  );
}
