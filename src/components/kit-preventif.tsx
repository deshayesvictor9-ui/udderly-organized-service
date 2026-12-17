import { ClipboardCheck, PackageOpen, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { kitDeVisite, libelleKit, libelleModele, LIBELLE_STATUT, pointsSpecifiques, type Equipement, type Ferme, type StatutEcheance } from "@/lib/traite";

const STATUT: Record<StatutEcheance, string> = {
  retard: "bg-destructive text-destructive-foreground",
  "ce-mois": "bg-warning text-warning-foreground",
  "mois-prochain": "bg-accent text-accent-foreground",
  "a-venir": "border border-border bg-secondary text-secondary-foreground",
};

export function BadgeStatut({ statut }: { statut: StatutEcheance }) {
  return <span className={"inline-flex shrink-0 items-center rounded-full px-3 py-1 text-sm font-bold leading-tight " + STATUT[statut]}>{LIBELLE_STATUT[statut]}</span>;
}

/** Badge cliquable du prochain kit ("Kit 4 — 2150025309") : ouvre l'aperçu de la visite. */
export function BoutonKit({ visite, equipement, ferme }: { visite: number; equipement: Equipement; ferme: Pick<Ferme, "options"> | undefined }) {
  const [ouvert, setOuvert] = useState(false);
  const kit = kitDeVisite(equipement.modele, visite);
  const points = kit ? pointsSpecifiques(visite, equipement, ferme) : [];
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        aria-label={`Aperçu de la visite ${visite} — ${equipement.nom}`}
        className="inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-primary bg-card px-4 py-1.5 font-mono font-bold leading-tight text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <PackageOpen className="size-5 shrink-0" aria-hidden />
        {libelleKit(equipement.modele, visite)}
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Aperçu Visite {visite}</DialogTitle>
            <DialogDescription className="text-base">
              {equipement.nom}
              {libelleModele(equipement) && ` · ${libelleModele(equipement)}`}
            </DialogDescription>
          </DialogHeader>
          {kit ? (
            <div className="flex flex-col gap-4">
              <p className="rounded-lg bg-primary px-3 py-2.5 font-semibold text-primary-foreground">
                Kit {visite} — réf. <span className="font-mono">{kit.reference}</span>
              </p>
              <div>
                <h3 className="font-display text-xl font-bold">L'essentiel à changer</h3>
                <ul className="mt-2 flex flex-col gap-2">
                  {kit.elements.map((e) => (
                    <li key={e} className="rounded-lg border border-border bg-background px-3 py-2 leading-snug">
                      {e}
                    </li>
                  ))}
                </ul>
              </div>
              {kit.horsKit && (
                <p className="rounded-lg border-2 border-dashed border-primary px-3 py-2.5 leading-snug">
                  <span className="font-bold">Hors kit : </span>
                  {kit.horsKit}
                </p>
              )}
              <p className={"flex items-start gap-2 rounded-lg px-3 py-2.5 leading-snug " + (kit.controleImportant ? "bg-accent/15 font-bold" : "bg-secondary font-semibold")}>
                <ClipboardCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span>
                  {kit.controleImportant ? "Contrôle important : " : "Contrôle : "}
                  {kit.controle}
                </span>
              </p>
              {points.length > 0 && (
                <div className="rounded-xl border-2 border-warning bg-warning-soft p-3 text-warning-soft-foreground">
                  <h3 className="flex items-center gap-2 font-display text-xl font-bold">
                    <TriangleAlert className="size-5 shrink-0" aria-hidden />
                    Points spécifiques à ce robot / cette ferme
                  </h3>
                  <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 font-medium leading-snug">
                    {points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="panel p-4 text-lg leading-snug">
              {equipement.modele === "VMS Classic"
                ? "Prochaine visite préventive — contenu spécifique Classic."
                : "Le modèle de ce robot n'est pas renseigné : l'aperçu du kit n'existe que pour les VMS V300."}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
