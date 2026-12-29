import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { estNouvelleVersion, mettreAJour, versionEnLigne, VERSION_ACTUELLE } from "@/lib/nouvelle-version";

/** Une vérification au plus par minute : les retours au premier plan peuvent s'enchaîner. */
const DELAI_ENTRE_VERIFICATIONS = 60_000;

/**
 * Bandeau discret et non bloquant, affiché quand une nouvelle version a été publiée. La vérification a lieu au retour
 * sur l'application ; rien n'est rechargé sans un appui.
 */
export function BandeauMiseAJour({ version = VERSION_ACTUELLE }: { version?: string }) {
  const [disponible, setDisponible] = useState(false);
  const [motif, setMotif] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!version) return;
    let actif = true;
    let derniere = 0;
    const verifier = async () => {
      if (document.visibilityState !== "visible" || Date.now() - derniere < DELAI_ENTRE_VERIFICATIONS) return;
      derniere = Date.now();
      const enLigne = await versionEnLigne();
      if (actif && estNouvelleVersion(version, enLigne)) setDisponible(true);
    };
    const ecouter = () => void verifier();
    document.addEventListener("visibilitychange", ecouter);
    window.addEventListener("focus", ecouter);
    window.addEventListener("pageshow", ecouter);
    return () => {
      actif = false;
      document.removeEventListener("visibilitychange", ecouter);
      window.removeEventListener("focus", ecouter);
      window.removeEventListener("pageshow", ecouter);
    };
  }, [version]);

  if (!disponible) return null;

  async function appliquer() {
    setEnCours(true);
    setMotif("");
    const refus = await mettreAJour();
    if (refus) {
      setMotif(refus);
      setEnCours(false);
    }
  }

  return (
    <div role="status" className="border-b border-border bg-card px-3 py-2 text-card-foreground">
      <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <p className="min-w-0 text-sm font-semibold">Une nouvelle version de Lait's Track est disponible</p>
        <button type="button" className="tap tap-outline shrink-0 px-4" disabled={enCours} aria-busy={enCours} onClick={() => void appliquer()}>
          <RefreshCw className={`size-5 shrink-0 ${enCours ? "animate-spin" : ""}`} aria-hidden />
          Mettre à jour
        </button>
        {motif && <p className="col-span-2 text-sm font-semibold text-destructive-text">{motif}</p>}
      </div>
    </div>
  );
}
