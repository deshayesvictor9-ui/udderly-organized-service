import { kitPourEquipement, optionKitEquipee, type KitV300 } from "@/lib/kits-v300";
import { useStore } from "@/lib/store";
import { robotsDe, type Intervention } from "@/lib/traite";

/** Présentation pure : le contenu du carnet ne remplace jamais le compte-rendu saisi. */
export function ContenuKitV300({ kit, options = [], apercu = false }: { kit: KitV300; options?: readonly string[]; apercu?: boolean }) {
  const contenu = <>
    <p className="mt-2 font-semibold leading-snug">{kit.titreCourt}</p>
    <span className="mt-2 inline-block rounded-full bg-secondary px-3 py-1 text-sm font-bold text-secondary-foreground">
      {kit.testVms.type === "complet" ? "Test VMS complet + calibration" : "Test VMS court"}
    </span>
    <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-snug">{kit.pointsCles.map((p) => <li key={p}>{p}</li>)}</ul>
    {kit.options.length > 0 && <div className="mt-3 space-y-2">
      <p className="text-sm font-semibold text-muted-foreground">Selon les options de l'équipement</p>
      {kit.options.map((o) => {
        const equipe = optionKitEquipee(o.option, options);
        return <p key={o.option} className={"rounded-lg border p-2 text-sm leading-snug " + (equipe ? "border-primary bg-secondary font-semibold" : "border-border text-muted-foreground")}>
          <span className="font-bold">{o.libelle}{equipe ? " · Équipé" : " · Si équipé"} : </span>{o.pointsCles.join(" ; ")}
        </p>;
      })}
    </div>}
    <p className="mt-3 text-xs text-muted-foreground">Référentiel du carnet VMS V300/V310 — le compte-rendu précise les opérations réellement effectuées.</p>
  </>;
  const titre = `Contenu du Kit ${kit.numero} (réf. ${kit.refKit})`;
  if (apercu) return <details className="min-w-0 rounded-xl border border-border bg-card p-3">
    <summary className="min-h-14 cursor-pointer font-semibold leading-snug focus-visible:outline-3 focus-visible:outline-ring">
      {titre}<span className="mt-1 block text-sm font-normal">{kit.titreCourt}</span>
    </summary>{contenu}
  </details>;
  return <section aria-label={titre} className="min-w-0 rounded-xl border border-border bg-card p-3">
    <h3 className="font-display text-xl font-bold leading-snug">{titre}</h3>{contenu}
  </section>;
}

export function ResumeKitV300({ modele, numero }: { modele: string | null | undefined; numero: number | null | undefined }) {
  const kit = kitPourEquipement(modele, numero);
  return kit ? <span className="mt-1 block text-sm font-semibold leading-snug text-primary-text">Kit {kit.numero} : {kit.titreCourt}</span> : null;
}

/** Tous les robots concernés, y compris un V300 secondaire d'une intervention mixte. */
export function KitIntervention({ intervention: i, detail = false }: { intervention: Intervention; detail?: boolean }) {
  const { tousEquipements, equipements, fermes } = useStore();
  if (i.type !== "preventif") return null;
  const ids = robotsDe(i);
  const robots = (tousEquipements ?? equipements ?? []).filter((e) => ids.includes(e.id) && kitPourEquipement(e.modele, i.numeroVisite));
  const robot = robots[0];
  if (!robot) return null;
  const kit = kitPourEquipement(robot.modele, i.numeroVisite);
  if (!kit) return null;
  const ferme = (fermes ?? []).find((f) => f.id === robot.fermeId);
  return detail
    ? <ContenuKitV300 kit={kit} options={[...robots.flatMap((e) => e.options ?? []), ...(ferme?.options ?? [])]} />
    : <ResumeKitV300 modele={robot.modele} numero={i.numeroVisite} />;
}
