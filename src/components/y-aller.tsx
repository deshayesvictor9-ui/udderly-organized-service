import { Navigation } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { destinationFerme, lienGoogleMaps, lienPlans, lienWaze, type Ferme } from "@/lib/traite";

/** Bouton « Y aller » : lance l'itinéraire vers la ferme dans Google Maps, Waze ou Plans (adresse, sinon nom + commune). */
export function BoutonYAller({ ferme, className = "tap tap-primary min-h-16 w-full text-2xl", icone = "size-7" }: { ferme: Ferme; className?: string; icone?: string }) {
  const [ouvert, setOuvert] = useState(false);
  const lien = "tap min-h-16 w-full text-xl";
  return (
    <>
      <button type="button" className={className} aria-label={`Y aller — ${ferme.nom}`} onClick={() => setOuvert(true)}>
        <Navigation className={icone + " shrink-0"} aria-hidden />
        Y aller
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Y aller — {ferme.nom}</DialogTitle>
            <DialogDescription className="text-base">{destinationFerme(ferme)}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <a href={lienGoogleMaps(ferme)} target="_blank" rel="noopener noreferrer" className={lien + " tap-primary"} onClick={() => setOuvert(false)}>
              Google Maps
            </a>
            <a href={lienWaze(ferme)} target="_blank" rel="noopener noreferrer" className={lien + " tap-action"} onClick={() => setOuvert(false)}>
              Waze
            </a>
            <a href={lienPlans(ferme)} target="_blank" rel="noopener noreferrer" className={lien + " tap-outline"} onClick={() => setOuvert(false)}>
              Plans (iPhone)
            </a>
            {!ferme.adresse && <p className="text-sm text-muted-foreground">Sans adresse complète, la recherche se fait sur le nom et la commune de la ferme.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
