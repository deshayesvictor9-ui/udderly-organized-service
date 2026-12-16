import type { ReactNode } from "react";
import { GENERATIONS, OPTIONS_EQUIPEMENT, ORIENTATIONS, type DocTechnique, type Equipement, type IdentiteTechnique } from "@/lib/traite";

const BADGE = "inline-flex items-center rounded-full px-3 py-1 text-sm font-bold leading-tight";
const BLEU = BADGE + " bg-primary text-primary-foreground";
const CLAIR = BADGE + " bg-accent text-accent-foreground";
const NEUTRE = BADGE + " border border-border bg-secondary text-secondary-foreground";

/** Gros bouton à bascule (choix unique ou multiple), utilisable avec des gants. */
export function Pastille({ actif, onClick, children, disabled }: { actif: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      disabled={disabled}
      onClick={onClick}
      className={
        "min-h-12 rounded-full border-2 px-4 py-1.5 font-display text-lg font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 " +
        (actif ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-secondary")
      }
    >
      {children}
    </button>
  );
}

/** Saisie de la carte d'identité technique d'une station de traite. */
export function ChampsIdentite({ valeur, onChange }: { valeur: IdentiteTechnique; onChange: (v: IdentiteTechnique) => void }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
      <legend className="px-1 font-display text-xl font-bold">Carte d'identité technique</legend>
      <label className="flex flex-col gap-1.5 font-semibold">
        Génération / Année schéma
        <select
          className="field font-normal"
          value={valeur.generation ?? ""}
          onChange={(e) => onChange({ ...valeur, generation: GENERATIONS.find((g) => g === e.target.value) ?? null })}
        >
          <option value="">Non renseignée</option>
          {GENERATIONS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <div role="group" aria-label="Orientation" className="flex flex-col gap-1.5">
        <span className="font-semibold">Orientation</span>
        <div className="grid grid-cols-2 gap-2">
          {ORIENTATIONS.map((o) => (
            <Pastille key={o} actif={valeur.orientation === o} onClick={() => onChange({ ...valeur, orientation: valeur.orientation === o ? null : o })}>
              {o}
            </Pastille>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Options actives" className="flex flex-col gap-1.5">
        <span className="font-semibold">Options actives</span>
        <div className="flex flex-wrap gap-2">
          {OPTIONS_EQUIPEMENT.map((o) => {
            const actif = valeur.options.includes(o);
            return (
              <Pastille key={o} actif={actif} onClick={() => onChange({ ...valeur, options: actif ? valeur.options.filter((x) => x !== o) : [...valeur.options, o] })}>
                {o}
              </Pastille>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

/** Badges de la carte d'identité technique (génération en bleu, orientation, puis chaque option). */
export function BadgesIdentite({ equipement }: { equipement: Pick<Equipement, "generation" | "orientation" | "options"> }) {
  const { generation, orientation, options } = equipement;
  if (!generation && !orientation && options.length === 0) return <p className="text-muted-foreground">Carte d'identité technique non renseignée.</p>;
  return (
    <ul aria-label="Carte d'identité technique" className="flex flex-wrap gap-1.5">
      {generation && <li className={BLEU}>{generation}</li>}
      {orientation && <li className={CLAIR}>{orientation}</li>}
      {options.map((o) => (
        <li key={o} className={NEUTRE}>
          {o}
        </li>
      ))}
    </ul>
  );
}

/** Badges d'assignation d'un document : à quels équipements il s'adresse. */
export function BadgesDoc({ doc }: { doc: Pick<DocTechnique, "categorieCible" | "generations" | "optionRequise"> }) {
  return (
    <ul aria-label="Équipements concernés" className="flex flex-wrap gap-1.5">
      <li className={BLEU}>{doc.categorieCible === "Toutes" ? "Toutes catégories" : doc.categorieCible}</li>
      {doc.generations.length === 0 ? <li className={NEUTRE}>Toutes les années</li> : doc.generations.map((g) => <li key={g} className={CLAIR}>{g}</li>)}
      {doc.optionRequise && <li className={NEUTRE}>Option : {doc.optionRequise}</li>}
    </ul>
  );
}
