import { KitIntervention } from "@/components/contenu-kit";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Wrench } from "lucide-react";
import { useEffect, useState } from "react";
import { BadgeAstreinte } from "@/components/astreinte";
import { BadgeGarantie } from "@/components/garantie";
import { BadgeType, StatutMailConseil } from "@/components/badge-type";
import { useHistoriqueDe } from "@/lib/store";
import { aPieceMoinsUnAn, compteRendu, estConseil, formatDate, formatTemps, interventionSousGarantie, nomEquipementDe, trierParDateDesc, type Equipement, type Intervention } from "@/lib/traite";

const PAS = 20;

/** Historique complet d'une ferme : les interventions de tous ses équipements et celles « hors robot » de la ferme, récentes en premier. */
export function HistoriqueFerme({ fermeId, equipements, onOuvrir }: { fermeId: string; equipements: Equipement[]; /** Ouvre le détail de l'intervention, sans quitter la fiche. */ onOuvrir: (interventionId: string) => void }) {
  // Les fiches gardent tout l'historique : les archives de plus de 12 mois sont lues pour cette ferme seulement.
  const { interventions, chargement, erreur } = useHistoriqueDe(equipements.map((e) => e.id), true, fermeId);
  const [visibles, setVisibles] = useState(PAS);
  useEffect(() => setVisibles(PAS), [fermeId]);
  const noms = new Map(equipements.map((e) => [e.id, e.nom]));
  const nomDe = (i: Intervention) => nomEquipementDe(i, null, (id) => noms.get(id)).replace(/^—$/, "l'équipement");
  const historique = trierParDateDesc(interventions);

  return (
    <section className="mt-7" aria-labelledby="historique-ferme">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="historique-ferme" className="text-3xl font-bold">
          Historique {chargement || erreur ? "" : `(${historique.length})`}
        </h2>
        {historique.length > 0 && (
          <Link to="/chronologie" search={{ ferme: fermeId }} className="flex min-h-12 items-center gap-1 font-semibold text-primary-text underline underline-offset-4">
            Filtrer dans la Chronologie
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        )}
      </div>
      {chargement && (
        <p role="status" className="mt-2 text-muted-foreground">
          Chargement de l’historique des interventions…
        </p>
      )}
      {erreur && (
        <p role="alert" className="mt-2 font-semibold text-destructive">
          L’historique des interventions n’a pas pu être chargé. Vérifiez le réseau.
        </p>
      )}
      {historique.length === 0 ? (
        <p className="panel mt-3 p-6 text-center text-lg">{chargement ? "Chargement de l'historique…" : erreur ? "Historique indisponible." : "Aucune intervention enregistrée sur cette ferme."}</p>
      ) : (
        <ol className="mt-3 flex flex-col gap-3">
          {historique.slice(0, visibles).map((i) => {
            const depannage = i.type === "depannage";
            const cr = compteRendu(i);
            const equipement = equipements.find((e) => e.id === i.equipementId);
            const garantie = interventionSousGarantie(i, equipement) || aPieceMoinsUnAn(i);
            return (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => onOuvrir(i.id)}
                  aria-label={`Ouvrir le détail de l'intervention du ${formatDate(i.date)} sur ${nomDe(i)}`}
                  className="panel block w-full p-4 text-left hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
                >
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
                    <BadgeType intervention={i} />
                    <BadgeAstreinte intervention={i} />
                    {garantie && <BadgeGarantie />}
                    {(depannage || (estConseil(i) && i.dureeMinutes)) && <span className="font-semibold">{formatTemps(i)}</span>}
                    <StatutMailConseil intervention={i} />
                  </span>
                  <KitIntervention intervention={i} />
                  <span className="mt-1 flex flex-wrap items-center gap-x-3 text-muted-foreground">
                    <span className="font-semibold text-foreground">{nomDe(i)}</span>
                    <span className="flex items-center gap-1.5">
                      <Wrench className="size-4 shrink-0" aria-hidden />
                      {i.technicien}
                    </span>
                  </span>
                  {cr.principal && (
                    <span className="mt-2 block whitespace-pre-line leading-snug">
                      {estConseil(i) && <span className="font-bold">Conseils effectués : </span>}
                      {cr.principal}
                    </span>
                  )}
                  {cr.complement && (
                    <span className="mt-1 block whitespace-pre-line leading-snug">
                      <span className="font-bold">Travaux effectués : </span>
                      {cr.complement}
                    </span>
                  )}
                  {i.remarques && <span className="mt-1 block italic text-muted-foreground">Remarque : {i.remarques}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {historique.length > visibles && (
        <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS)}>
          Afficher plus ({historique.length - visibles} restantes)
        </button>
      )}
    </section>
  );
}
