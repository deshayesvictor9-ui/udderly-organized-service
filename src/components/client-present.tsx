import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Question « Client présent durant l'intervention ? » : deux gros boutons Oui / Non, sans réponse par défaut
 * (la réponse figure sur le rapport PDF : elle doit être donnée exprès).
 */
export function ChoixClientPresent({ id, valeur, onChange, invalide = false, optionnel = false, compact = false }: { id: string; valeur: boolean | null; onChange: (present: boolean) => void; invalide?: boolean; optionnel?: boolean; /** Formulaire compact : boutons plus fins, sans note. */ compact?: boolean }) {
  return (
    <fieldset>
      <legend className={compact ? "text-xs font-semibold text-muted-foreground" : "font-semibold"}>
        Client présent durant l'intervention ?{optionnel && <span className="font-normal text-muted-foreground"> (optionnel)</span>}
      </legend>
      <div
        id={id}
        tabIndex={-1}
        role="radiogroup"
        aria-label="Client présent durant l'intervention"
        aria-required={!optionnel}
        aria-invalid={invalide}
        className={(compact ? "mt-0.5 grid grid-cols-2 gap-1 rounded-lg border-2 bg-card p-1 " : "mt-1.5 grid grid-cols-2 gap-2 rounded-2xl border-2 bg-card p-1.5 ") + "focus-visible:outline-3 focus-visible:outline-ring " + (invalide ? "border-destructive bg-destructive/10" : "border-input")}
      >
        {([true, false] as const).map((present) => (
          <button
            key={String(present)}
            type="button"
            role="radio"
            aria-checked={valeur === present}
            onClick={() => onChange(present)}
            className={(compact ? "tap-sm min-h-9 " : "tap min-h-14 text-xl ") + (valeur === present ? "tap-primary" : "text-primary-text hover:bg-secondary")}
          >
            {present ? "Oui" : "Non"}
          </button>
        ))}
      </div>
      {!compact && <p className="mt-1 text-sm text-muted-foreground">La réponse est inscrite sur le rapport PDF.</p>}
    </fieldset>
  );
}

/**
 * Posée après l'appui sur « Valider l'intervention » : la réponse (Oui / Non) enregistre le rapport.
 * Fermer la fenêtre sans répondre n'envoie rien.
 */
export function QuestionClientPresent({ open, onOpenChange, onReponse }: { open: boolean; onOpenChange: (open: boolean) => void; onReponse: (present: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-2 border-primary sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl leading-tight">Client présent durant l'intervention ?</DialogTitle>
          <DialogDescription className="text-base text-foreground">Votre réponse est inscrite sur le rapport PDF, puis l'intervention est enregistrée.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="tap tap-primary min-h-20 text-2xl" onClick={() => onReponse(true)}>
            Oui
          </button>
          <button type="button" className="tap tap-outline min-h-20 text-2xl" onClick={() => onReponse(false)}>
            Non
          </button>
        </div>
        <button type="button" className="tap w-full text-muted-foreground underline underline-offset-4" onClick={() => onOpenChange(false)}>
          Revenir au rapport
        </button>
      </DialogContent>
    </Dialog>
  );
}
