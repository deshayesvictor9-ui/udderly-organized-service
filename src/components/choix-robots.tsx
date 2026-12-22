import { Check } from "lucide-react";
import { AUTRE_EQUIPEMENT, AUTRE_LIBELLE_MAX, type Equipement } from "@/lib/traite";

const PASTILLE =
  "flex min-h-10 cursor-pointer select-none items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-bold leading-tight has-focus-visible:outline-3 has-focus-visible:outline-ring has-disabled:cursor-not-allowed has-disabled:opacity-60 ";
const style = (coche: boolean) => PASTILLE + (coche ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-secondary");

/**
 * Robots concernés par une intervention : une pastille à cocher par robot de la ferme, plus « Autre (hors robot) »,
 * librement combinables. Sert à la création comme à la modification, quelle que soit la page d'où l'on vient.
 */
export function ChoixRobots({
  id,
  robots,
  coches,
  autre,
  autreLibelle,
  onChange,
  onLibelle,
  invalide = false,
  disabled = false,
}: {
  id: string;
  robots: readonly Pick<Equipement, "id" | "nom">[];
  coches: readonly string[];
  autre: boolean;
  autreLibelle: string;
  onChange: (choix: { coches: string[]; autre: boolean }) => void;
  onLibelle: (libelle: string) => void;
  invalide?: boolean;
  disabled?: boolean;
}) {
  // L'ordre enregistré suit toujours celui de la ferme : le premier robot coché est le robot principal de la fiche.
  const basculer = (robotId: string, coche: boolean) => onChange({ coches: robots.map((r) => r.id).filter((x) => (x === robotId ? coche : coches.includes(x))), autre });
  const tous = robots.length > 0 && robots.every((r) => coches.includes(r.id));
  return (
    <fieldset id={id} tabIndex={-1} aria-invalid={invalide} className={"rounded-lg focus-visible:outline-3 focus-visible:outline-ring " + (invalide ? "bg-destructive/10 p-1.5 outline-2 outline-destructive" : "")}>
      <legend className="flex w-full items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        Robot(s) concerné(s)
        {robots.length > 1 && (
          <button type="button" className="rounded px-1 text-xs font-semibold normal-case tracking-normal text-primary underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-ring" disabled={disabled} onClick={() => onChange({ coches: tous ? [] : robots.map((r) => r.id), autre })}>
            {tous ? "Tout décocher" : "Tout cocher"}
          </button>
        )}
      </legend>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {robots.map((robot) => {
          const coche = coches.includes(robot.id);
          return (
            <label key={robot.id} className={style(coche)}>
              <input type="checkbox" className="sr-only" checked={coche} disabled={disabled} onChange={(e) => basculer(robot.id, e.target.checked)} />
              {coche && <Check className="size-4 shrink-0" aria-hidden />}
              {robot.nom}
            </label>
          );
        })}
        <label className={style(autre) + (autre ? "" : " border-dashed")}>
          <input type="checkbox" className="sr-only" checked={autre} disabled={disabled} onChange={(e) => onChange({ coches: [...coches], autre: e.target.checked })} />
          {autre && <Check className="size-4 shrink-0" aria-hidden />}
          {AUTRE_EQUIPEMENT}
        </label>
      </div>
      {invalide && <p className="mt-1 text-sm font-semibold text-destructive">Cochez au moins un robot ou « Autre (hors robot) ».</p>}
      {autre && (
        <input
          className="field-sm mt-1.5"
          value={autreLibelle}
          onChange={(e) => onLibelle(e.target.value)}
          maxLength={AUTRE_LIBELLE_MAX}
          aria-label="Précision hors robot (facultatif)"
          placeholder="Précision (facultatif) : compresseur, tank, lavage…"
        />
      )}
    </fieldset>
  );
}
