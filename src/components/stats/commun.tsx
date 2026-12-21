import { ArrowDown, ArrowDownRight, ArrowUpRight, Download, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { Bornes, Indicateurs, LigneClassement, Situee } from "@/lib/stats";
import { signe } from "@/lib/stats";
import { telechargerBlob } from "@/lib/telechargement";
import type { Intervention } from "@/lib/traite";

/** Tout ce que les deux vues partagent : même période, mêmes filtres, mêmes interventions. */
export type ContexteStats = {
  jour: string;
  bornes: Bornes;
  /** Période de comparaison ; null quand la comparaison est coupée ou impossible (« Tout l'historique »). */
  precedente: Bornes | null;
  archives: boolean;
  situees: Situee<Intervention>[];
  situeesPrecedentes: Situee<Intervention>[] | null;
  classement: LigneClassement[];
  moyennes: { robots: number; heuresRobotAn: number | null; depannagesRobotAn: number | null };
};

export const TABLE = "w-full border-collapse text-left";
export const TH = "whitespace-nowrap px-3 py-2.5 font-display text-lg font-bold";
export const TD = "px-3 py-2.5";
export const VIDE = "panel mt-3 p-4 text-muted-foreground";

export function Section({ titre, aide, action, children }: { titre: string; aide?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="grid grid-cols-[minmax(0,1fr)] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold">{titre}</h2>
          {aide && <p className="mt-0.5 text-muted-foreground">{aide}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Évolution par rapport à la période précédente : `undefined` = comparaison coupée, `null` = rien à comparer. */
export function Evolution({ valeur }: { valeur: number | null | undefined }) {
  if (valeur === undefined) return null;
  if (valeur === null) return <span className="text-sm text-muted-foreground">Pas de donnée sur la période précédente</span>;
  const Icone = valeur > 0 ? ArrowUpRight : valeur < 0 ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-sm font-bold text-secondary-foreground">
      <Icone className="size-4" aria-hidden />
      {signe(valeur)} <span className="font-normal">vs période préc.</span>
    </span>
  );
}

export function Kpi({ titre, valeur, detail, evolution, badge }: { titre: string; valeur: string; detail?: ReactNode; evolution?: number | null | undefined; badge?: ReactNode }) {
  return (
    <div className="panel flex flex-col gap-1.5 p-4">
      <p className="text-sm font-semibold text-muted-foreground">{titre}</p>
      <p className="font-display text-4xl font-bold leading-none text-primary-text">{valeur}</p>
      {detail && <p className="text-sm">{detail}</p>}
      {(evolution !== undefined || badge) && (
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
          <Evolution valeur={evolution} />
          {badge}
        </div>
      )}
    </div>
  );
}

/** Badge « Dans la moyenne » / « +X % vs moyenne parc ». */
export function BadgeParc({ comparaison }: { comparaison: { libelle: string; ecart: number } | null }) {
  if (!comparaison) return null;
  const dansLaMoyenne = comparaison.libelle === "Dans la moyenne";
  return (
    <span className={"inline-flex items-center rounded-full border-2 px-2 py-0.5 text-sm font-bold " + (dansLaMoyenne ? "border-success text-success" : comparaison.ecart > 0 ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-primary text-primary-text")}>
      {comparaison.libelle}
    </span>
  );
}

export function BoutonCsv({ nom, contenu, children }: { nom: string; contenu: () => string; children: ReactNode }) {
  function exporter() {
    try {
      telechargerBlob(new Blob([contenu()], { type: "text/csv;charset=utf-8" }), nom);
    } catch {
      toast.error("L'export n'a pas pu être créé. Réessayez.");
    }
  }
  return (
    <button type="button" className="tap tap-outline min-h-12 px-4 text-base" onClick={exporter}>
      <Download className="size-5 shrink-0" aria-hidden />
      {children}
    </button>
  );
}

/** En-tête de colonne triable (tri décroissant). */
export function EnTeteTri({ libelle, actif, onTri, droite }: { libelle: string; actif: boolean; onTri: () => void; droite?: boolean }) {
  return (
    <th scope="col" aria-sort={actif ? "descending" : "none"} className={TH + (droite ? " text-right" : "")}>
      <button type="button" onClick={onTri} className={"inline-flex items-center gap-1 rounded-sm underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white " + (actif ? "underline" : "")}>
        {libelle}
        {actif && <ArrowDown className="size-4" aria-hidden />}
      </button>
    </th>
  );
}

/** Barres horizontales simples (répartition par technicien, top des pannes). */
export function Barres({ lignes, couleur = "bg-primary" }: { lignes: { cle: string; libelle: string; valeur: string; part: number }[]; couleur?: string }) {
  return (
    <ul className="panel mt-3 flex flex-col gap-3 p-4">
      {lignes.map((l) => (
        <li key={l.cle}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 font-semibold">
            <span className="truncate">{l.libelle}</span>
            <span className="whitespace-nowrap tabular-nums">{l.valeur}</span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-secondary" aria-hidden>
            <div className={"h-full rounded-full " + couleur} style={{ width: `${Math.max(0, Math.min(100, l.part))}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? "s" : ""}`;
export type { Indicateurs };
