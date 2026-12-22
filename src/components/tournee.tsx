import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, Navigation, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePreferences } from "@/lib/preferences";
import { ARRETS_MAX_TOURNEE, destinationFerme, lienGoogleMaps, lienGps, lienTournee, lienWaze, ordonnerTournee, type Tournee } from "@/lib/traite";

const PETIT = "inline-flex min-h-11 items-center rounded-lg border-2 border-input px-3 text-sm font-bold text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring";
const FLECHE = "flex size-11 items-center justify-center rounded-lg border-2 border-input hover:bg-secondary disabled:opacity-30 focus-visible:outline-3 focus-visible:outline-ring";

/**
 * Bouton « Y aller — Ma tournée (X) » : une seule ferme, l'itinéraire s'ouvre directement ; plusieurs, une fenêtre
 * permet d'ordonner les étapes, d'en écarter et de lancer le trajet complet dans Google Maps.
 */
export function BoutonTournee({ tournee, couleur }: { tournee: Tournee; /** Couleur du technicien (pastille). */ couleur: string }) {
  const { preferences } = usePreferences();
  const [ouvert, setOuvert] = useState(false);
  const [ordre, setOrdre] = useState<string[]>([]);
  const [ecartees, setEcartees] = useState<string[]>([]);
  if (tournee.etapes.length === 0) return null;

  const libelle = (
    <>
      <span aria-hidden className="size-3.5 shrink-0 rounded-full border-2 border-white" style={{ backgroundColor: couleur }} />
      <Navigation className="size-6 shrink-0" aria-hidden />
      Y aller — Ma tournée ({tournee.etapes.length})
    </>
  );
  const classe = "tap tap-primary mt-3 w-full text-xl";
  const seule = tournee.etapes.length === 1 ? tournee.etapes[0] : undefined;
  if (seule) {
    // Une seule ferme : l'application GPS préférée du technicien ; le trajet à plusieurs étapes reste dans Google Maps.
    return (
      <a href={preferences.gps && preferences.gps !== "google" ? lienGps(preferences.gps, seule.ferme) : (lienTournee([destinationFerme(seule.ferme)]) ?? lienGoogleMaps(seule.ferme))} target="_blank" rel="noopener noreferrer" className={classe}>
        {libelle}
      </a>
    );
  }

  const etapes = ordonnerTournee(tournee.etapes, ordre);
  const retenues = etapes.filter((e) => !ecartees.includes(e.ferme.id));
  const trajet = lienTournee(retenues.map((e) => destinationFerme(e.ferme)));
  const deplacer = (rang: number, sens: -1 | 1) => {
    const ids = etapes.map((e) => e.ferme.id);
    const a = ids[rang];
    const b = ids[rang + sens];
    if (a === undefined || b === undefined) return;
    ids[rang] = b;
    ids[rang + sens] = a;
    setOrdre(ids);
  };
  const basculer = (id: string) => setEcartees((avant) => (avant.includes(id) ? avant.filter((x) => x !== id) : [...avant, id]));

  return (
    <>
      <button type="button" className={classe} onClick={() => setOuvert(true)}>
        {libelle}
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Ma tournée GPS</DialogTitle>
            <DialogDescription className="text-base">Les fermes de mes dépannages en cours, dans l'ordre du trajet. Départ : ma position.</DialogDescription>
          </DialogHeader>

          <ol className="flex flex-col gap-2">
            {etapes.map((e, rang) => {
              const retenue = !ecartees.includes(e.ferme.id);
              return (
                <li key={e.ferme.id} className={"panel p-2.5 " + (retenue ? "" : "opacity-60")}>
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                    <input type="checkbox" className="size-7 shrink-0 accent-primary" checked={retenue} onChange={() => basculer(e.ferme.id)} aria-label={`Inclure ${e.ferme.nom} dans le trajet`} />
                    <div className="min-w-0">
                      <p className="truncate font-display text-lg font-bold leading-tight">
                        {retenue ? `${retenues.indexOf(e) + 1}. ` : ""}
                        {e.ferme.nom}
                      </p>
                      <p className="break-words text-sm text-muted-foreground">
                        {destinationFerme(e.ferme)}
                        {e.depannages > 1 ? ` · ${e.depannages} dépannages` : ""}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" className={FLECHE} disabled={rang === 0} onClick={() => deplacer(rang, -1)} aria-label={`Monter ${e.ferme.nom}`}>
                        <ArrowUp className="size-5" aria-hidden />
                      </button>
                      <button type="button" className={FLECHE} disabled={rang === etapes.length - 1} onClick={() => deplacer(rang, 1)} aria-label={`Descendre ${e.ferme.nom}`}>
                        <ArrowDown className="size-5" aria-hidden />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a href={lienGoogleMaps(e.ferme)} target="_blank" rel="noopener noreferrer" className={PETIT} aria-label={`Maps — ${e.ferme.nom} seulement`}>
                      Maps
                    </a>
                    <a href={lienWaze(e.ferme)} target="_blank" rel="noopener noreferrer" className={PETIT} aria-label={`Waze — ${e.ferme.nom} seulement`}>
                      Waze
                    </a>
                  </div>
                </li>
              );
            })}
          </ol>

          {(tournee.sansFerme > 0 || tournee.sansAdresse.length > 0) && (
            <div className="flex gap-2 rounded-lg bg-secondary px-3 py-2.5 text-sm text-secondary-foreground">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
              <div className="min-w-0">
                {tournee.sansFerme > 0 && (
                  <p>
                    {tournee.sansFerme > 1 ? `${tournee.sansFerme} de mes dépannages n'ont pas de ferme reconnue` : "Un de mes dépannages n'a pas de ferme reconnue"} : associez-la avec le repère de la ligne pour l'ajouter au trajet.
                  </p>
                )}
                {tournee.sansAdresse.length > 0 && (
                  <p>
                    Adresse manquante, à compléter sur la fiche :{" "}
                    {tournee.sansAdresse.map((f, n) => (
                      <span key={f.id}>
                        {n > 0 && ", "}
                        <Link to="/fermes/$fermeId" params={{ fermeId: f.id }} className="font-bold text-primary-text underline underline-offset-4">
                          {f.nom}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            </div>
          )}

          {retenues.length > ARRETS_MAX_TOURNEE && (
            <p role="status" className="rounded-lg border-2 border-destructive px-3 py-2 text-sm font-semibold text-destructive-text">
              Google Maps accepte {ARRETS_MAX_TOURNEE} arrêts au plus : seuls les {ARRETS_MAX_TOURNEE} premiers seront envoyés. Décochez des étapes ou lancez la suite après.
            </p>
          )}

          {trajet ? (
            <a href={trajet} target="_blank" rel="noopener noreferrer" className="tap tap-primary min-h-16 w-full text-xl" onClick={() => setOuvert(false)}>
              <Navigation className="size-7 shrink-0" aria-hidden />
              Lancer le trajet complet (Google Maps)
            </a>
          ) : (
            <p className="panel p-3 text-center font-semibold">Cochez au moins une étape pour lancer le trajet.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
