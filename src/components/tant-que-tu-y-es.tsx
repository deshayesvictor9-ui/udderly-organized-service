import { Check, ClipboardList } from "lucide-react";
import { resumeRappels, type EcheanceFerme, type RappelRobot, type TantQueTuYEs } from "@/lib/traite";

const BADGE = "inline-flex items-center whitespace-nowrap rounded-full border border-primary bg-card px-1.5 py-px text-[0.6875rem] font-bold leading-tight text-primary-text";

function Echeances({ echeances }: { echeances: readonly EcheanceFerme[] }) {
  if (echeances.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Échéances de la ferme">
      {echeances.map((e) => (
        <li key={e.type} className={BADGE}>
          {e.libelle}
        </li>
      ))}
    </ul>
  );
}

/**
 * Encart compact « Tant que tu y es » d'une ligne de la Liste dépannage : rappels « À prévoir » des robots de la ferme,
 * puis échéances en retard en petits badges. Lu en direct sur les robots : rien n'est recopié dans la liste.
 */
export function EncartTantQueTuYEs({ infos, className = "" }: { infos: TantQueTuYEs | undefined; className?: string }) {
  if (!infos || (infos.rappels.length === 0 && infos.echeances.length === 0)) return null;
  return (
    <div role="note" aria-label="Tant que tu y es" className={"rounded-md border border-warning bg-warning-soft px-2 py-1 text-warning-soft-foreground " + className}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="flex items-center gap-1 text-xs font-bold">
          <ClipboardList className="size-3.5 shrink-0" aria-hidden />
          Tant que tu y es :
        </p>
        <Echeances echeances={infos.echeances} />
      </div>
      {infos.rappels.length > 0 && (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {infos.rappels.map((r) => (
            <li key={r.id} className="line-clamp-2 break-words text-sm leading-snug">
              <span className="font-bold">{r.robot} : </span>
              {r.description}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Mini aperçu sous le champ d'ajout, dès qu'une ferme reconnue a un rappel ouvert sur un robot. */
export function ApercuRappels({ infos }: { infos: TantQueTuYEs | undefined }) {
  const resume = infos ? resumeRappels(infos.rappels) : "";
  if (!resume) return null;
  return (
    <p role="status" className="col-span-2 flex items-center gap-1 text-xs font-semibold text-warning-soft-foreground">
      <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-warning bg-warning-soft px-2 py-0.5">
        <ClipboardList className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{resume}</span>
      </span>
    </p>
  );
}

type PropsBandeau = {
  rappels: readonly RappelRobot[];
  /** Rappels cochés « Fait lors de cette visite ». */
  faits: readonly string[];
  onBasculer: (rappel: RappelRobot, fait: boolean) => void;
  disabled?: boolean;
};

/**
 * Bandeau « Tant que tu y es » du formulaire d'intervention : chaque rappel ouvert d'un robot de la ferme, avec
 * « Fait lors de cette visite ». Le rappel n'est clôturé qu'une fois l'intervention enregistrée.
 */
export function BandeauTantQueTuYEs({ rappels, faits, onBasculer, disabled }: PropsBandeau) {
  if (rappels.length === 0) return null;
  return (
    <section aria-labelledby="titre-tant-que" className="rounded-xl border-2 border-warning bg-warning-soft p-2.5 text-warning-soft-foreground">
      <h2 id="titre-tant-que" className="flex items-center gap-1.5 text-sm font-bold">
        <ClipboardList className="size-4 shrink-0" aria-hidden />
        Tant que tu y es
        <span className="font-sans text-xs font-normal">· à prévoir sur cette ferme</span>
      </h2>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {rappels.map((r) => {
          const fait = faits.includes(r.id);
          return (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-warning/50 pt-1.5">
              <p className={"min-w-0 break-words text-sm leading-snug " + (fait ? "line-through opacity-75" : "")}>
                <span className="font-bold">{r.robot} : </span>
                {r.description}
              </p>
              <button
                type="button"
                role="checkbox"
                aria-checked={fait}
                aria-label={`Fait lors de cette visite : ${r.robot}, ${r.description}`}
                disabled={disabled}
                onClick={() => onBasculer(r, !fait)}
                className={"tap-sm min-h-10 border-2 px-2 text-xs leading-tight " + (fait ? "border-primary bg-primary text-primary-foreground" : "border-primary bg-card text-primary-text hover:bg-secondary")}
              >
                <span aria-hidden className={"flex size-5 shrink-0 items-center justify-center rounded border-2 " + (fait ? "border-primary-foreground" : "border-primary")}>
                  {fait && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span className="max-w-24 text-left">Fait lors de cette visite</span>
              </button>
            </li>
          );
        })}
      </ul>
      {faits.length > 0 && <p className="mt-1.5 text-xs">Ajouté au compte-rendu. Le rappel sera retiré du robot à l'enregistrement de l'intervention.</p>}
    </section>
  );
}
