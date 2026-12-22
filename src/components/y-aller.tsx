import { Navigation } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePreferences } from "@/lib/preferences";
import { APPLIS_GPS, destinationFerme, lienGps, type AppliGps, type Ferme } from "@/lib/traite";

const STYLE: Record<AppliGps, string> = { google: "tap-primary", waze: "tap-action", plans: "tap-outline" };

/**
 * Bouton « Y aller » : lance l'itinéraire vers la ferme (adresse, sinon nom + commune).
 * La première fois, il demande quelle application utiliser (Google Maps, Waze ou Plans) et retient la réponse sur
 * l'appareil ; ensuite un seul appui ouvre directement cette application. Le choix se change dans Paramètres.
 */
export function BoutonYAller({ ferme, className = "tap tap-primary min-h-16 w-full text-2xl", icone = "size-7" }: { ferme: Ferme; className?: string; icone?: string }) {
  const { preferences, regler } = usePreferences();
  const [ouvert, setOuvert] = useState(false);
  const libelle = (
    <>
      <Navigation className={icone + " shrink-0"} aria-hidden />
      Y aller
    </>
  );
  if (preferences.gps) {
    return (
      <a href={lienGps(preferences.gps, ferme)} target="_blank" rel="noopener noreferrer" className={className} aria-label={`Y aller — ${ferme.nom}`}>
        {libelle}
      </a>
    );
  }
  return (
    <>
      <button type="button" className={className} aria-label={`Y aller — ${ferme.nom}`} onClick={() => setOuvert(true)}>
        {libelle}
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Quelle application GPS ?</DialogTitle>
            <DialogDescription className="text-base">
              Pour aller à {ferme.nom} ({destinationFerme(ferme)}). Votre choix est retenu sur cet appareil : la prochaine fois, « Y aller » l'ouvrira directement. Il se change dans Paramètres.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {APPLIS_GPS.map((a) => (
              <a
                key={a.id}
                href={lienGps(a.id, ferme)}
                target="_blank"
                rel="noopener noreferrer"
                className={"tap min-h-16 w-full text-xl " + STYLE[a.id]}
                onClick={() => {
                  regler({ gps: a.id });
                  setOuvert(false);
                }}
              >
                {a.nom}
              </a>
            ))}
            {!ferme.adresse && <p className="text-sm text-muted-foreground">Sans adresse complète, la recherche se fait sur le nom et la commune de la ferme.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
