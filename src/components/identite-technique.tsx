import type { ReactNode } from "react";
import {
  generationDepuisDate,
  generationDuRobot,
  generationPourModele,
  generationsDuModele,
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

/**
 * Menu des tranches d'années, adapté au modèle choisi. Sans choix à la main, il montre la tranche calculée d'après la
 * mise en route (rien n'est enregistré : elle suit la date).
 */
export function ChoixGeneration({ modele, valeur, onChange, label, miseEnRoute }: { modele: Modele; valeur: Generation | null; onChange: (g: Generation | null) => void; label: string; miseEnRoute?: string | undefined }) {
  const tranches = generationsDuModele(modele);
  const choisie = generationPourModele(modele, valeur);
  const calculee = generationDepuisDate(modele, miseEnRoute);
  const auto = calculee?.generation ?? null;
  return (
    <div className="flex flex-col gap-1">
      <select className="field font-normal" aria-label={label} value={choisie ?? auto ?? ""} onChange={(e) => onChange(tranches.find((g) => g === e.target.value) ?? null)}>
        {!auto && <option value="">Année non renseignée</option>}
        {tranches.map((g) => (
          <option key={g}>{g}</option>
        ))}
      </select>
      {!choisie && auto && <p className="text-sm text-muted-foreground">Calculée d'après mise en route</p>}
      {!choisie && calculee?.aConfirmer && <p className="text-sm font-semibold">{calculee.aConfirmer}</p>}
      {choisie && auto && (
        <p className="text-sm text-muted-foreground">
          Choisie à la main.{" "}
          <button type="button" className="min-h-11 font-semibold text-primary-text underline underline-offset-4" onClick={() => onChange(null)}>
            Revenir au calcul d'après mise en route
          </button>
        </p>
      )}
    </div>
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
export function ChampsIdentite({ valeur, onChange, miseEnRoute, onModele, ancienneGeneration }: { valeur: IdentiteTechnique; onChange: (v: IdentiteTechnique) => void; miseEnRoute?: string; /** Le modèle a été touché : la date ne le propose plus. */ onModele?: () => void; /** Valeur de la fiche incompatible avec son modèle, conservée. */ ancienneGeneration?: Generation | null }) {
  const modele = valeur.modele ?? "VMS V300";
  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
      <legend className="px-1 font-display text-xl font-bold">Carte d'identité technique</legend>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Modèle</span>
        <ChoixModele valeur={modele} onChange={(m) => { onModele?.(); onChange({ ...valeur, modele: m, generation: generationPourModele(m, valeur.generation) }); }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">Année / Génération</span>
        <ChoixGeneration modele={modele} valeur={valeur.generation} onChange={(generation) => onChange({ ...valeur, modele, generation })} label="Année / Génération" miseEnRoute={miseEnRoute} />
        {ancienneGeneration && !generationPourModele(modele, valeur.generation) && (
          <p className="text-sm text-muted-foreground">Ancienne valeur sur la fiche : « {ancienneGeneration} » (ne correspond pas au modèle). Elle reste enregistrée tant que vous ne choisissez pas une autre tranche.</p>
        )}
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

type RobotBadge = Pick<Equipement, "modele" | "generation"> & { miseEnRoute?: string | null };

/** Badge de génération d'un robot (tranche de schémas), pour les cartes et les en-têtes d'intervention. */
export function BadgeGeneration({ equipement, nom }: { equipement: RobotBadge; nom?: string | undefined }) {
  const g = generationDuRobot(equipement);
  if (!g) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={FONCE}>
        {nom ? `${nom} : ` : ""}
        {g.libelle}
      </span>
      {g.aConfirmer && <span className="text-sm font-semibold text-foreground">{g.aConfirmer}</span>}
      {g.autreValeurFiche && <span className="text-sm text-muted-foreground">Fiche : {g.autreValeurFiche}</span>}
    </span>
  );
}

/** Badges de la carte d'identité technique : modèle et génération en bleu foncé, orientation, puis chaque option. */
export function BadgesIdentite({ equipement }: { equipement: RobotBadge & Pick<Equipement, "orientation" | "options"> }) {
  const { orientation, options, modele } = equipement;
  const g = generationDuRobot(equipement);
  const principal = g?.libelle ?? modele;
  if (!principal && !orientation && options.length === 0) return <p className="text-muted-foreground">Carte d'identité technique non renseignée.</p>;
  return (
    <ul aria-label="Carte d'identité technique" className="flex flex-wrap gap-1.5">
      {principal && <li className={FONCE}>{principal}</li>}
      {g?.aConfirmer && <li className={NEUTRE}>{g.aConfirmer}</li>}
      {g?.autreValeurFiche && <li className={NEUTRE}>Fiche : {g.autreValeurFiche}</li>}
      {!g && modele && <li className={NEUTRE}>Génération non renseignée</li>}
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
