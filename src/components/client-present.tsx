/**
 * Question « Client présent durant l'intervention ? » : deux gros boutons Oui / Non, sans réponse par défaut
 * (la réponse figure sur le rapport PDF : elle doit être donnée exprès).
 */
export function ChoixClientPresent({ id, valeur, onChange, invalide = false, optionnel = false }: { id: string; valeur: boolean | null; onChange: (present: boolean) => void; invalide?: boolean; optionnel?: boolean }) {
  return (
    <fieldset>
      <legend className="font-semibold">
        Client présent durant l'intervention ?{optionnel && <span className="font-normal text-muted-foreground"> (optionnel)</span>}
      </legend>
      <div
        id={id}
        tabIndex={-1}
        role="radiogroup"
        aria-label="Client présent durant l'intervention"
        aria-required={!optionnel}
        aria-invalid={invalide}
        className={"mt-1.5 grid grid-cols-2 gap-2 rounded-2xl border-2 bg-card p-1.5 focus-visible:outline-3 focus-visible:outline-ring " + (invalide ? "border-destructive bg-destructive/10" : "border-input")}
      >
        {([true, false] as const).map((present) => (
          <button
            key={String(present)}
            type="button"
            role="radio"
            aria-checked={valeur === present}
            onClick={() => onChange(present)}
            className={"tap min-h-14 text-xl " + (valeur === present ? "tap-primary" : "text-primary-text hover:bg-secondary")}
          >
            {present ? "Oui" : "Non"}
          </button>
        ))}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">La réponse est inscrite sur le rapport PDF.</p>
    </fieldset>
  );
}
