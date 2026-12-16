import type { ReactNode } from "react";
import {
  generationPourModele,
  generationsDuModele,
  libelleModele,
  MODELES,
  OPTIONS_EQUIPEMENT,
  ORIENTATIONS,
  type DocTechnique,
  type Equipement,
  type Generation,
  type IdentiteTechnique,
  type Modele,
  type OptionEquipement,
} from "@/lib/traite";

const BADGE = "inline-flex items-center rounded-full px-3 py-1 text-sm font-bold leading-tight";
const BLEU = BADGE + " bg-primary text-primary-foreground";
const FONCE = BADGE + " bg-primary-strong text-primary-foreground";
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

/** Choix du modèle de robot : VMS V300 ou VMS Classic. */
export function ChoixModele({ valeur, onChange }: { valeur: Modele; onChange: (m: Modele) => void }) {
  return (
    <div role="group" aria-label="Modèle" className="grid grid-cols-2 gap-2">
      {MODELES.map((m) => (
        <Pastille key={m} actif={valeur === m} onClick={() => onChange(m)}>
          {m}
        </Pastille>
      ))}
    </div>
  );
}

/** Menu des tranches d'années, adapté au modèle choisi. */
export function ChoixGeneration({ modele, valeur, onChange, label }: { modele: Modele; valeur: Generation | null; onChange: (g: Generation | null) => void; label: string }) {
  const tranches = generationsDuModele(modele);
  return (
    <select className="field font-normal" aria-label={label} value={generationPourModele(modele, valeur) ?? ""} onChange={(e) => onChange(tranches.find((g) => g === e.target.value) ?? null)}>
      <option value="">Année non renseignée</option>
      {tranches.map((g) => (
        <option key={g}>{g}</option>
      ))}
    </select>
  );
}

export function ChoixOrientation({ valeur, onChange }: { valeur: IdentiteTechnique["orientation"]; onChange: (o: IdentiteTechnique["orientation"]) => void }) {
  return (
    <div role="group" aria-label="Orientation" className="grid grid-cols-2 gap-2">
      {ORIENTATIONS.map((o) => (
        <Pastille key={o} actif={valeur === o} onClick={() => onChange(valeur === o ? null : o)}>
          {o}
        </Pastille>
      ))}
    </div>
  );
}

/** Badges tactiles à cocher : options d'un robot ou d'une ferme. */
export function ChoixOptions({ valeur, onChange, label }: { valeur: OptionEquipement[]; onChange: (o: OptionEquipement[]) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {OPTIONS_EQUIPEMENT.map((o) => {
        const actif = valeur.includes(o);
        return (
          <Pastille key={o} actif={actif} onClick={() => onChange(actif ? valeur.filter((x) => x !== o) : [...valeur, o])}>
            {o}
          </Pastille>
        );
      })}
    </div>
  );
}

/** Saisie de la carte d'identité technique d'une station de traite : modèle, année, orientation, options. */
export function ChampsIdentite({ valeur, onChange }: { valeur: IdentiteTechnique; onChange: (v: IdentiteTechnique) => void }) {
  const modele = valeur.modele ?? "VMS V300";
  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
      <legend className="px-1 font-display text-xl font-bold">Carte d'identité technique</legend>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Modèle</span>
        <ChoixModele valeur={modele} onChange={(m) => onChange({ ...valeur, modele: m, generation: generationPourModele(m, valeur.generation) })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Année / Génération</span>
        <ChoixGeneration modele={modele} valeur={valeur.generation} onChange={(generation) => onChange({ ...valeur, modele, generation })} label="Année / Génération" />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Orientation</span>
        <ChoixOrientation valeur={valeur.orientation} onChange={(orientation) => onChange({ ...valeur, orientation })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Options de ce robot</span>
        <ChoixOptions valeur={valeur.options} onChange={(options) => onChange({ ...valeur, options })} label="Options de ce robot" />
      </div>
    </fieldset>
  );
}

/** Badges de la carte d'identité technique : modèle et année en bleu foncé, orientation, puis chaque option. */
export function BadgesIdentite({ equipement }: { equipement: Pick<Equipement, "modele" | "generation" | "orientation" | "options"> }) {
  const { orientation, options } = equipement;
  const modele = libelleModele(equipement);
  if (!modele && !orientation && options.length === 0) return <p className="text-muted-foreground">Carte d'identité technique non renseignée.</p>;
  return (
    <ul aria-label="Carte d'identité technique" className="flex flex-wrap gap-1.5">
      {modele && <li className={FONCE}>{modele}</li>}
      {orientation && <li className={CLAIR}>{orientation}</li>}
      {options.map((o) => (
        <li key={o} className={NEUTRE}>
          {o}
        </li>
      ))}
    </ul>
  );
}

/** Résumé d'une ferme en badges : parc de robots en bleu foncé, puis portes et options. */
export function BadgesFerme({ badges }: { badges: string[] }) {
  if (badges.length === 0) return null;
  return (
    <ul aria-label="Équipement de la ferme" className="flex flex-wrap gap-1.5">
      {badges.map((b) => (
        <li key={b} className={/^\d+x /.test(b) ? FONCE + " ring-1 ring-primary-foreground/40" : BADGE + " bg-primary-foreground text-primary-strong"}>
          {b}
        </li>
      ))}
    </ul>
  );
}

/** Badges d'assignation d'un document : à quels équipements il s'adresse. */
export function BadgesDoc({ doc }: { doc: Pick<DocTechnique, "categorieCible" | "modeleCible" | "generations" | "optionRequise"> }) {
  return (
    <ul aria-label="Équipements concernés" className="flex flex-wrap gap-1.5">
      <li className={BLEU}>{doc.categorieCible === "Toutes" ? "Toutes catégories" : doc.categorieCible}</li>
      <li className={FONCE}>{doc.modeleCible === "Tous" ? "Tous modèles" : doc.modeleCible}</li>
      {doc.generations.length === 0 ? <li className={NEUTRE}>Toutes les années</li> : doc.generations.map((g) => <li key={g} className={CLAIR}>{g}</li>)}
      {doc.optionRequise && <li className={NEUTRE}>Option : {doc.optionRequise}</li>}
    </ul>
  );
}
