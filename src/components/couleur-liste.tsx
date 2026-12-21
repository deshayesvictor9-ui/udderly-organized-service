import { Check } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { useAFaire } from "@/lib/a-faire";
import { useStore } from "@/lib/store";
import { PALETTE_LISTE, teinteDe, type TeinteListe } from "@/lib/traite";

/** Variables de couleur d'un membre, à poser avec la classe `teinte` (clair et sombre). */
export const styleTeinte = (t: TeinteListe): CSSProperties => ({ "--teinte": t.hex, "--teinte-sombre": t.sombre }) as CSSProperties;

/** « Ma couleur dans la Liste dépannage » : réglage discret, enregistré sur le compte (visible par toute l'équipe). */
export function ChoixCouleurListe() {
  const { profil } = useStore();
  const { disponible, couleurs, maCouleur, choisirCouleur } = useAFaire();
  const [enCours, setEnCours] = useState(false);
  if (!disponible) return null;
  const actuelle = teinteDe(profil.id, couleurs);

  async function choisir(couleur: string | null) {
    setEnCours(true);
    try {
      await choisirCouleur(couleur);
      toast.success(couleur ? "Couleur enregistrée" : "Couleur automatique rétablie");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "La couleur n'a pas pu être enregistrée. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="panel flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-2xl font-bold">Ma couleur dans la Liste dépannage</h2>
        <p className="text-muted-foreground">
          Les dépannages que vous prenez s'affichent dans cette couleur pour toute l'équipe.{" "}
          {maCouleur ? "Couleur choisie par vous." : `Couleur attribuée automatiquement : ${actuelle.nom}.`}
        </p>
      </div>
      <div role="radiogroup" aria-label="Ma couleur" className="flex flex-wrap gap-2">
        {PALETTE_LISTE.map((c) => {
          const choisie = actuelle.hex === c.hex;
          return (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={choisie}
              aria-label={c.nom}
              title={c.nom}
              disabled={enCours}
              onClick={() => void choisir(c.hex)}
              style={styleTeinte(c)}
              className={"teinte teinte-point flex size-12 items-center justify-center rounded-full text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 " + (choisie ? "ring-4 ring-ring ring-offset-2 ring-offset-card" : "")}
            >
              {choisie && <Check className="size-6" strokeWidth={3} aria-hidden />}
            </button>
          );
        })}
      </div>
      {maCouleur && (
        <button type="button" className="self-start rounded-lg px-1 py-2 font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring" disabled={enCours} onClick={() => void choisir(null)}>
          Revenir à la couleur automatique
        </button>
      )}
    </div>
  );
}
