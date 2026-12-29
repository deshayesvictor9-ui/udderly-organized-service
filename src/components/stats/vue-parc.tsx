import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Barres, BoutonCsv, EnTeteTri, Kpi, pluriel, Section, TABLE, TD, TH, VIDE, type ContexteStats } from "@/components/stats/commun";
import { GraphiqueHeures, GraphiqueInterventions, Repartition } from "@/components/stats/graphiques";
import { ValeurPiecesParc } from "@/components/stats/valeur-pieces";
import {
  comparerSeries,
  csvClassement,
  csvPieces,
  evolution,
  indicateurs,
  nombreFr,
  parTechnicien,
  piecesPosees,
  repartitionJours,
  repartitionTypes,
  serieMensuelle,
  trierClassement,
  trierPieces,
  TRIS_CLASSEMENT,
  type TriClassement,
  type TriPieces,
} from "@/lib/stats";
import { useStore } from "@/lib/store";
import { compteursCompresseurs, formatDateCourte, formatDuree, horsConseil, listeCompresseurs, topPannes } from "@/lib/traite";

const TOP = 20;

export function VueParc({ contexte, onFerme }: { contexte: ContexteStats; onFerme: (id: string) => void }) {
  const { fermes, interventions: chargees } = useStore();
  const interventions = useMemo(() => horsConseil(chargees), [chargees]);
  const { bornes, precedente, situees, situeesPrecedentes, classement, moyennes, jour } = contexte;
  const [tri, setTri] = useState<TriClassement>("interventions");
  const [triPieces, setTriPieces] = useState<TriPieces>("quantite");
  const [toutesFermes, setToutesFermes] = useState(false);
  const [toutesPieces, setToutesPieces] = useState(false);

  const liste = useMemo(() => situees.map((s) => s.i), [situees]);
  const listeAvant = useMemo(() => (situeesPrecedentes ? situeesPrecedentes.map((s) => s.i) : null), [situeesPrecedentes]);
  const pieces = useMemo(() => piecesPosees(situees), [situees]);
  const pannes = useMemo(() => topPannes(liste), [liste]);

  const k = indicateurs(liste, bornes, moyennes.robots);
  const avant = listeAvant && precedente ? indicateurs(listeAvant, precedente, moyennes.robots) : null;
  const evo = (actuel: number, precedent: number | undefined) => (avant && precedent !== undefined ? evolution(actuel, precedent) : undefined);
  const points = comparerSeries(serieMensuelle(liste, bornes), listeAvant && precedente ? serieMensuelle(listeAvant, precedente) : null);
  const fermesTriees = trierClassement(classement, tri);
  const fermesActives = fermesTriees.filter((l) => l.interventions > 0).length;
  const piecesTriees = trierPieces(pieces, triPieces);
  const techniciens = parTechnicien(liste);
  const maxTech = Math.max(1, ...techniciens.map((t) => t.visites));
  const maxPannes = Math.max(1, ...pannes.map((p) => p.nombre));
  const compresseurs = compteursCompresseurs(listeCompresseurs(fermes, jour));
  const enAttenteCodial = interventions.filter((i) => !i.saisiCodial).length;
  const suffixe = `${bornes.debut}-${bornes.fin}`;

  return (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titre="Interventions" valeur={String(k.total)} detail={`${pluriel(k.depannages, "dépannage")} · ${pluriel(k.preventifs, "préventif")} · ${k.autres} hors robot`} evolution={evo(k.total, avant?.total)} />
        <Kpi titre="Astreintes" valeur={String(k.astreintes)} detail={`${k.partAstreinte} % des interventions`} evolution={evo(k.astreintes, avant?.astreintes)} />
        <Kpi titre="Temps total passé" valeur={formatDuree(k.minutes)} detail={`Moyenne ${k.dureeMoyenne ? formatDuree(k.dureeMoyenne) : "—"} par intervention · ${formatDuree(k.minutesParMois)} par mois`} evolution={evo(k.minutes, avant?.minutes)} />
        <Kpi titre="Pièces remplacées" valeur={String(k.pieces)} detail={`${pluriel(k.references, "référence")} · ${k.piecesGarantie} sous garantie (${pluriel(k.interventionsGarantie, "intervention")})`} evolution={evo(k.pieces, avant?.pieces)} />
        <Kpi
          titre="Moyenne par robot et par an"
          valeur={moyennes.heuresRobotAn === null ? "—" : `${nombreFr(moyennes.heuresRobotAn)} h`}
          detail={moyennes.depannagesRobotAn === null ? "Aucun robot enregistré." : `${nombreFr(moyennes.depannagesRobotAn)} dépannage(s) / robot / an · ${pluriel(moyennes.robots, "robot")}`}
        />
        <Kpi titre="Fermes suivies" valeur={`${fermesActives} / ${fermes.length}`} detail="Fermes avec au moins une intervention sur la période" />
        <Kpi titre="En attente de saisie Codial" valeur={String(enAttenteCodial)} detail="Tous les rapports pas encore saisis" />
        <Kpi titre="Compresseurs à jour" valeur={`${compresseurs["a-jour"]} / ${fermes.length}`} detail={`${compresseurs.retard} en retard · ${compresseurs["a-faire"]} à faire`} />
      </div>

      <Section titre="Interventions par mois" aide={precedente ? `Courbe rouge : total du ${formatDateCourte(precedente.debut)} au ${formatDateCourte(precedente.fin)}.` : undefined}>
        <div className="panel mt-3 p-3">
          <GraphiqueInterventions points={points} />
        </div>
      </Section>
      <Section titre="Heures passées par mois">
        <div className="panel mt-3 p-3">
          <GraphiqueHeures points={points} />
        </div>
      </Section>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <Repartition titre="Répartition par type" parts={repartitionTypes(liste)} />
        <Repartition titre="Semaine, astreinte, week-end" parts={repartitionJours(liste)} />
      </div>

      <Section
        titre="Classement des fermes"
        aide="Cliquez sur une ferme pour ouvrir son bilan client sur la même période."
        action={
          <BoutonCsv nom={`classement-fermes-${suffixe}.csv`} contenu={() => csvClassement(fermesTriees)}>
            Exporter CSV
          </BoutonCsv>
        }
      >
        <div className="panel mt-3 overflow-x-auto">
          <table className={TABLE}>
            <thead className="bg-primary text-primary-foreground">
              <tr>
                <th scope="col" className={TH}>Ferme</th>
                <th scope="col" className={TH + " text-right"}>Robots</th>
                {TRIS_CLASSEMENT.map((t) => (
                  <EnTeteTri key={t.id} libelle={t.label} actif={tri === t.id} onTri={() => setTri(t.id)} droite />
                ))}
              </tr>
            </thead>
            <tbody>
              {(toutesFermes ? fermesTriees : fermesTriees.slice(0, TOP)).map((l) => (
                <tr key={l.fermeId} className="cursor-pointer border-t border-border hover:bg-secondary/60" onClick={() => onFerme(l.fermeId)}>
                  <td className={TD + " font-semibold"}>
                    <button type="button" className="inline-flex items-center gap-1 rounded-sm text-left underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring" onClick={() => onFerme(l.fermeId)}>
                      {l.nom}
                      <ChevronRight className="size-4 shrink-0" aria-hidden />
                    </button>
                  </td>
                  <td className={TD + " text-right tabular-nums"}>{l.robots}</td>
                  <td className={TD + " text-right font-semibold tabular-nums"}>{l.interventions}</td>
                  <td className={TD + " whitespace-nowrap text-right tabular-nums"}>{formatDuree(l.minutes)}</td>
                  <td className={TD + " text-right tabular-nums"}>{l.astreintes}</td>
                  <td className={TD + " text-right tabular-nums"}>{l.pieces}</td>
                  <td className={TD + " text-right tabular-nums"}>{l.heuresRobotAn === null ? "—" : nombreFr(l.heuresRobotAn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {fermesTriees.length > TOP && (
          <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setToutesFermes((v) => !v)}>
            {toutesFermes ? `Réduire aux ${TOP} premières` : `Afficher les ${fermesTriees.length} fermes`}
          </button>
        )}
      </Section>

      <ValeurPiecesParc contexte={contexte} onFerme={onFerme} />

      <Section
        titre="Top pièces globales"
        aide="Toute la concession : pour anticiper les stocks du magasin et des camions."
        action={
          pieces.length > 0 ? (
            <BoutonCsv nom={`top-pieces-${suffixe}.csv`} contenu={() => csvPieces(piecesTriees, true)}>
              Exporter CSV
            </BoutonCsv>
          ) : undefined
        }
      >
        {pieces.length === 0 ? (
          <p className={VIDE}>Aucune pièce posée sur la période.</p>
        ) : (
          <>
            <div className="panel mt-3 overflow-x-auto">
              <table className={TABLE}>
                <thead className="bg-primary text-primary-foreground">
                  <tr>
                    <th scope="col" className={TH}>Référence</th>
                    <th scope="col" className={TH}>Désignation</th>
                    <EnTeteTri libelle="Quantité totale" actif={triPieces === "quantite"} onTri={() => setTriPieces("quantite")} droite />
                    <EnTeteTri libelle="Fermes touchées" actif={triPieces === "fermes"} onTri={() => setTriPieces("fermes")} droite />
                    <EnTeteTri libelle="Interventions" actif={triPieces === "interventions"} onTri={() => setTriPieces("interventions")} droite />
                    <EnTeteTri libelle="Garantie" actif={triPieces === "garantie"} onTri={() => setTriPieces("garantie")} droite />
                  </tr>
                </thead>
                <tbody>
                  {(toutesPieces ? piecesTriees : piecesTriees.slice(0, TOP)).map((p) => (
                    <tr key={p.reference} className="border-t border-border">
                      <td className={TD + " font-mono font-semibold"}>{p.reference}</td>
                      <td className={TD}>{p.designation || "—"}</td>
                      <td className={TD + " text-right font-semibold tabular-nums"}>{p.quantite}</td>
                      <td className={TD + " text-right tabular-nums"}>{p.fermes}</td>
                      <td className={TD + " text-right tabular-nums"}>{p.interventions}</td>
                      <td className={TD + " text-right tabular-nums"}>{p.garanties || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {piecesTriees.length > TOP && (
              <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setToutesPieces((v) => !v)}>
                {toutesPieces ? `Réduire aux ${TOP} premières` : `Afficher les ${piecesTriees.length} références`}
              </button>
            )}
          </>
        )}
      </Section>

      <Section titre="Par technicien" aide="Visites et heures sur la période.">
        {techniciens.length === 0 ? (
          <p className={VIDE}>Aucune intervention sur la période.</p>
        ) : (
          <Barres couleur="bg-accent" lignes={techniciens.map((t) => ({ cle: t.technicien, libelle: t.technicien, valeur: `${pluriel(t.visites, "visite")} · ${formatDuree(t.minutes)}`, part: (t.visites / maxTech) * 100 }))} />
        )}
      </Section>

      <Section titre="Top des pannes" aide="Dépannages regroupés par mots-clés de la description (« PB LAVAGE VMS1 » et « Pb lavage V300 » comptent ensemble).">
        {pannes.length === 0 ? (
          <p className={VIDE}>Aucun dépannage sur la période.</p>
        ) : (
          <Barres lignes={pannes.map((p) => ({ cle: p.panne, libelle: p.panne, valeur: `${p.nombre} · ${p.part} %${p.minutes > 0 ? ` · ${formatDuree(p.minutes)}` : ""}`, part: (p.nombre / maxPannes) * 100 }))} />
        )}
      </Section>
    </>
  );
}
