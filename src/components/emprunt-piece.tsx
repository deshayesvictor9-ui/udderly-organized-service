import { ArrowLeftRight, Check, Undo2 } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useARedonner } from "@/lib/a-redonner";
import { useStore } from "@/lib/store";
import { colleguesPret, prenomDe, type PreteurPiece } from "@/lib/traite";

/**
 * « Pièce empruntée à un collègue » : une petite icône grise sur la ligne d'une pièce ; un collègue choisi, elle devient
 * le badge « Prêt : Prénom » (cliquable pour changer ou retirer). Info strictement interne à l'équipe : jamais sur le PDF
 * ni le mail. Masquée tant que « Pièces à redonner » n'est pas disponible, sauf si la pièce porte déjà un emprunt.
 */
export function EmpruntPiece({ no, preteur, onChange }: { no: number; preteur: PreteurPiece | null; onChange: (preteur: PreteurPiece | null) => void }) {
  const { profil } = useStore();
  const { disponible, equipe } = useARedonner();
  const [ouvert, setOuvert] = useState(false);
  if (!disponible && !preteur) return null;
  const collegues = colleguesPret(equipe, profil.id);
  const choisir = (p: PreteurPiece | null) => {
    onChange(p);
    setOuvert(false);
  };

  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        {preteur ? (
          <button
            type="button"
            title="Pièce empruntée à un collègue — changer ou retirer"
            aria-label={`Pièce ${no} empruntée à ${preteur.nom} : changer ou retirer`}
            className="flex min-h-9 max-w-28 shrink items-center gap-1 rounded-full border border-accent bg-accent/15 px-2 text-[0.7rem] font-bold leading-none text-primary-text focus-visible:outline-3 focus-visible:outline-ring"
          >
            <ArrowLeftRight className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">Prêt : {prenomDe(preteur.nom) || preteur.nom}</span>
          </button>
        ) : (
          <button
            type="button"
            title="Pièce empruntée à un collègue"
            aria-label={`Pièce ${no} empruntée à un collègue`}
            className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground/60 hover:bg-secondary hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring"
          >
            <ArrowLeftRight className="size-4" aria-hidden />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="px-1 pb-1.5 text-sm font-bold">Empruntée à quel collègue ?</p>
        {collegues.length === 0 ? (
          <p className="px-1 pb-1.5 text-sm text-muted-foreground">{disponible ? "Aucun collègue dans l'équipe pour l'instant." : "Liste de l'équipe indisponible (pas de réseau)."}</p>
        ) : (
          <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
            {collegues.map((c) => {
              const choisi = preteur?.id === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={choisi}
                    onClick={() => choisir({ id: c.id, nom: c.nom })}
                    className={"flex min-h-11 w-full items-center gap-2 rounded-lg border-2 px-2.5 text-left text-sm font-semibold focus-visible:outline-3 focus-visible:outline-ring " + (choisi ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")}
                  >
                    <span className="min-w-0 flex-1 truncate">{c.nom}</span>
                    {c.role !== "tech" && <span className="shrink-0 text-xs font-normal opacity-80">{c.role === "admin" ? "Admin" : c.role === "secretaire" ? "Secrétariat" : c.role === "conseiller_performance" ? "Conseiller" : ""}</span>}
                    {choisi && <Check className="size-4 shrink-0" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" onClick={() => choisir(null)} className="mt-1.5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring">
          <Undo2 className="size-4 shrink-0" aria-hidden />
          Annuler / Ma propre pièce
        </button>
      </PopoverContent>
    </Popover>
  );
}
