import { Check } from "lucide-react";

/**
 * Étape 1 de la validation Codial, toujours en tête de ligne : « Valider Codial », puis badge vert « Validé Codial »
 * (cliquable pour annuler). Le clic ouvre toujours une confirmation, jamais de bascule directe, et n'ouvre pas le résumé.
 */
export function ActionCodial({ saisi, onDemander, compact, lectureSeule }: { saisi: boolean; onDemander: () => void; compact?: boolean; lectureSeule?: boolean }) {
  const taille = compact ? "min-h-11 px-3 text-base" : "min-h-12 px-4 text-lg";
  if (lectureSeule) {
    return (
      <span className={"inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 font-bold " + taille + (saisi ? " border-success text-success" : " border-warning text-foreground")}>
        {saisi && <Check className="size-5" aria-hidden />}
        {saisi ? "Validé Codial" : "À saisir dans Codial"}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onDemander();
      }}
      title={saisi ? "Annuler la saisie Codial" : "Marquer ce rapport comme saisi dans Codial"}
      aria-label={saisi ? "Validé Codial — annuler la saisie" : "Valider Codial"}
      className={
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring " +
        taille +
        (saisi ? " border-success bg-success text-white hover:brightness-110" : " border-primary bg-card text-primary-text hover:bg-secondary")
      }
    >
      <Check className={compact ? "size-5" : "size-6"} strokeWidth={saisi ? 3 : 2} aria-hidden />
      {saisi ? "Validé Codial" : "Valider Codial"}
    </button>
  );
}
