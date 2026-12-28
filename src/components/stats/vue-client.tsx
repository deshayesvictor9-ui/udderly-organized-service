import { ChevronDown, FileDown, Repeat2, Search, ShieldCheck, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DetailIntervention } from "@/components/detail-intervention";
import { BadgeParc, BoutonCsv, Kpi, pluriel, Section, TABLE, TD, TH, VIDE, EnTeteTri, type ContexteStats } from "@/components/stats/commun";
import { GraphiqueHeures, GraphiqueInterventions, Repartition } from "@/components/stats/graphiques";
import { ValeurPiecesClient } from "@/components/stats/valeur-pieces";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  comparaisonParc,
  comparerSeries,
  csvInterventions,
  csvPieces,
  estRobot,
  evolution,
  indicateurs,
  nombreFr,
  nomDeFichier,
  parTechnicien,
  piecesPosees,
  presenceClient,
  repartitionJours,
  repartitionTypes,
  serieMensuelle,
  suiviPreventifs,
  TOP_PIECES_PDF,
  trierPieces,
  TRIS_PIECES,
  type DonneesBilanContrat,
  type PieceBilan,
  type TriPieces,
} from "@/lib/stats";
import { useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import { compteRendu, formatDateCourte, formatDuree, libelleIntervention, nomEquipementDe, sansAccents, suiviBilan } from "@/lib/traite";

const PAS = 50;

/** Choix du client : recherche instantanée sur le nom et la commune. */
export function ChoixFerme({ fermeId, onFerme }: { fermeId: string | null; onFerme: (id: string | null) => void }) {
  const { fermes, equipements } = useStore();
  const [texte, setTexte] = useState("");
  const choisie = fermes.find((f) => f.id === fermeId);
  if (choisie) {
    const eqs = equipements.filter((e) => e.fermeId === choisie.id);
    const robots = eqs.filter(estRobot).length;
    return (
      <div className="panel mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
        <div className="min-w-0">
          <h2 className="truncate text-3xl font-bold leading-tight">{choisie.nom}</h2>
          <p className="text-muted-foreground">
            {[choisie.commune, pluriel(robots, "robot"), eqs.length > robots ? pluriel(eqs.length - robots, "autre équipement").replace("autre équipements", "autres équipements") : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button type="button" className="tap tap-outline min-h-12 px-4 text-base" onClick={() => onFerme(null)}>
          <Repeat2 className="size-5 shrink-0" aria-hidden />
          Changer de client
        </button>
      </div>
    );
  }
  const mots = sansAccents(texte).toLowerCase().split(/\s+/).filter(Boolean);
  const trouvees = fermes.filter((f) => mots.every((m) => sansAccents(`${f.nom} ${f.commune}`).toLowerCase().includes(m))).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return (
    <div className="panel mt-4 p-4">
      <label className="relative block">
        <span className="sr-only">Rechercher un client</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" className="field pl-11" placeholder="Rechercher un client (ferme ou commune)…" value={texte} onChange={(e) => setTexte(e.target.value)} autoComplete="off" />
      </label>
      {trouvees.length === 0 ? (
        <p className="mt-3 text-muted-foreground">Aucune ferme ne correspond.</p>
      ) : (
        <ul className="mt-3 grid max-h-96 gap-2 overflow-y-auto sm:grid-cols-2">
          {trouvees.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onFerme(f.id)} className="flex min-h-14 w-full flex-col justify-center rounded-xl border-2 border-border bg-background px-3 py-1.5 text-left hover:border-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
                <span className="truncate text-lg font-semibold">{f.nom}</span>
                {f.commune && <span className="truncate text-sm text-muted-foreground">{f.commune}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function VueClient({ contexte, fermeId, onFerme }: { contexte: ContexteStats; fermeId: string | null; onFerme: (id: string | null) => void }) {
  const { fermes, equipements, tousEquipements, concession, logoUrl } = useStore();
  const { bornes, precedente, situees, situeesPrecedentes, moyennes, jour, archives } = contexte;
  const ferme = fermes.find((f) => f.id === fermeId) ?? null;
  const [tri, setTri] = useState<TriPieces>("quantite");
  const [recherchePiece, setRecherchePiece] = useState("");
  const [pieceOuverte, setPieceOuverte] = useState<PieceBilan | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [visibles, setVisibles] = useState(PAS);
  const [pdfEnCours, setPdfEnCours] = useState(false);

  const duClient = useMemo(() => situees.filter((s) => s.fermeId === fermeId), [situees, fermeId]);
  const liste = useMemo(() => duClient.map((s) => s.i).sort((a, b) => b.date.localeCompare(a.date)), [duClient]);
  const listeAvant = useMemo(() => (situeesPrecedentes ? situeesPrecedentes.filter((s) => s.fermeId === fermeId).map((s) => s.i) : null), [situeesPrecedentes, fermeId]);
  const pieces = useMemo(() => piecesPosees(duClient), [duClient]);

  if (!ferme) return <ChoixFerme fermeId={null} onFerme={onFerme} />;

  const eqs = equipements.filter((e) => e.fermeId === ferme.id);
  const robots = eqs.filter(estRobot);
  const k = indicateurs(liste, bornes, robots.length);
  const avant = listeAvant && precedente ? indicateurs(listeAvant, precedente, robots.length) : null;
  const evo = (actuel: number, precedent: number | undefined) => (avant && precedent !== undefined ? evolution(actuel, precedent) : undefined);
  const mois = serieMensuelle(liste, bornes);
  const points = comparerSeries(mois, listeAvant && precedente ? serieMensuelle(listeAvant, precedente) : null);
  const preventifs = suiviPreventifs(liste);
  const techniciens = parTechnicien(liste);
  const presence = presenceClient(liste);
  const suivi = suiviBilan(ferme, robots.map((e) => ({ nom: e.nom, dernierOptitraite: e.dernierOptitraite })), jour);
  const motsPiece = sansAccents(recherchePiece).toLowerCase().split(/\s+/).filter(Boolean);
  const piecesAffichees = trierPieces(pieces, tri).filter((p) => motsPiece.every((m) => sansAccents(`${p.reference} ${p.designation}`).toLowerCase().includes(m)));
  const nomFichier = `${nomDeFichier(ferme.nom)}-${bornes.debut}-${bornes.fin}`;
  const parId = new Map(liste.map((i) => [i.id, i]));

  async function exporterPdf() {
    if (!ferme) return;
    setPdfEnCours(true);
    try {
      const { genererBilanContratPdf, nomFichierBilanContrat } = await import("@/lib/bilan-contrat-pdf");
      const d: DonneesBilanContrat = {
        concession: concession.nom,
        adresse: concession.adresse,
        telephone: concession.telephone,
        ...(logoUrl ? { logo: logoUrl } : {}),
        ferme: ferme.nom,
        ville: ferme.commune,
        periode: bornes,
        archives,
        robots: robots.map((e) => e.nom),
        indicateurs: k,
        precedent: avant,
        parc: moyennes,
        mois,
        pieces: trierPieces(pieces, "quantite").slice(0, TOP_PIECES_PDF),
        preventifs,
        suivi,
        techniciens,
        presence,
      };
      await remettreFichier(genererBilanContratPdf(d), nomFichierBilanContrat(d));
    } catch {
      toast.error("Le bilan PDF n'a pas pu être créé. Réessayez.");
    } finally {
      setPdfEnCours(false);
    }
  }

  return (
    <>
      <ChoixFerme fermeId={ferme.id} onFerme={onFerme} />

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="tap tap-primary min-h-12 px-4 text-base" onClick={() => void exporterPdf()} disabled={pdfEnCours}>
          <FileDown className="size-5 shrink-0" aria-hidden />
          {pdfEnCours ? "Création du PDF…" : "Exporter bilan client (PDF)"}
        </button>
        <BoutonCsv nom={`pieces-${nomFichier}.csv`} contenu={() => csvPieces(trierPieces(pieces, "quantite"))}>
          Exporter CSV — pièces
        </BoutonCsv>
        <BoutonCsv nom={`interventions-${nomFichier}.csv`} contenu={() => csvInterventions(liste, tousEquipements)}>
          Exporter CSV — interventions
        </BoutonCsv>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi titre="Interventions" valeur={String(k.total)} detail={`${pluriel(k.depannages, "dépannage")} · ${pluriel(k.preventifs, "préventif")} · ${k.autres} autre${k.autres > 1 ? "s" : ""} & hors robot`} evolution={evo(k.total, avant?.total)} />
        <Kpi titre="Interventions en astreinte" valeur={`${k.astreintes}`} detail={`${k.partAstreinte} % des interventions`} evolution={evo(k.astreintes, avant?.astreintes)} />
        <Kpi
          titre="Temps total passé"
          valeur={formatDuree(k.minutes)}
          detail={`Moyenne ${k.dureeMoyenne ? formatDuree(k.dureeMoyenne) : "—"} par intervention · ${formatDuree(k.minutesParMois)} par mois`}
          evolution={evo(k.minutes, avant?.minutes)}
        />
        <Kpi titre="Pièces remplacées" valeur={String(k.pieces)} detail={pluriel(k.references, "référence") + (k.references > 1 ? " distinctes" : " distincte")} evolution={evo(k.pieces, avant?.pieces)} />
        <Kpi titre="Sous garantie" valeur={String(k.piecesGarantie)} detail={`${pluriel(k.piecesGarantie, "pièce")} sur ${pluriel(k.interventionsGarantie, "intervention")}`} />
        <Kpi
          titre="Par robot et par an"
          valeur={k.heuresRobotAn === null ? "—" : `${nombreFr(k.heuresRobotAn)} h`}
          detail={
            k.heuresRobotAn === null
              ? "Aucun robot enregistré sur cette ferme."
              : `${nombreFr(k.depannagesRobotAn ?? 0)} dépannage(s) / robot / an · parc : ${moyennes.heuresRobotAn === null ? "—" : `${nombreFr(moyennes.heuresRobotAn)} h`} et ${moyennes.depannagesRobotAn === null ? "—" : nombreFr(moyennes.depannagesRobotAn)} dépannage(s)`
          }
          badge={<BadgeParc comparaison={comparaisonParc(k.heuresRobotAn, moyennes.heuresRobotAn)} />}
        />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Chiffres regroupés pour toute la ferme : les anciennes fiches Excel n'indiquent pas toujours le bon robot.</p>

      <ValeurPiecesClient contexte={contexte} fermeId={ferme.id} />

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

      <Section titre="Pièces les plus remplacées" aide="Cliquez sur une pièce pour voir les dates et comptes-rendus des poses. « Récurrente » : posée 3 fois ou plus sur 12 mois glissants.">
        {pieces.length === 0 ? (
          <p className={VIDE}>Aucune pièce posée chez ce client sur la période.</p>
        ) : (
          <>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="relative block">
                <span className="sr-only">Rechercher une pièce</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input type="search" className="field pl-11" placeholder="Rechercher une référence ou une désignation…" value={recherchePiece} onChange={(e) => setRecherchePiece(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 font-semibold">
                Trier par
                <select className="field w-auto" value={tri} onChange={(e) => setTri(TRIS_PIECES.find((t) => t.id === e.target.value)?.id ?? "quantite")}>
                  {TRIS_PIECES.filter((t) => t.id !== "fermes").map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="panel mt-3 overflow-x-auto">
              <table className={TABLE}>
                <thead className="bg-primary text-primary-foreground">
                  <tr>
                    <th scope="col" className={TH}>Référence</th>
                    <th scope="col" className={TH}>Désignation</th>
                    <EnTeteTri libelle="Quantité" actif={tri === "quantite"} onTri={() => setTri("quantite")} droite />
                    <EnTeteTri libelle="Interventions" actif={tri === "interventions"} onTri={() => setTri("interventions")} droite />
                    <EnTeteTri libelle="Dernier changement" actif={tri === "derniere"} onTri={() => setTri("derniere")} />
                    <EnTeteTri libelle="Garantie" actif={tri === "garantie"} onTri={() => setTri("garantie")} droite />
                  </tr>
                </thead>
                <tbody>
                  {piecesAffichees.map((p) => (
                    <tr key={p.reference} className="cursor-pointer border-t border-border hover:bg-secondary/60" onClick={() => setPieceOuverte(p)}>
                      <td className={TD + " font-mono font-semibold"}>
                        <button type="button" className="rounded-sm text-left underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setPieceOuverte(p)}>
                          {p.reference}
                        </button>
                        {p.recurrente && <span className="ml-2 inline-block rounded-full bg-destructive px-2 py-0.5 font-sans text-xs font-bold text-white">Récurrente</span>}
                      </td>
                      <td className={TD}>{p.designation || "—"}</td>
                      <td className={TD + " text-right font-semibold tabular-nums"}>{p.quantite}</td>
                      <td className={TD + " text-right tabular-nums"}>{p.interventions}</td>
                      <td className={TD + " whitespace-nowrap"}>{p.dernierePose ? formatDateCourte(p.dernierePose) : "—"}</td>
                      <td className={TD + " text-right tabular-nums"}>{p.garanties || "—"}</td>
                    </tr>
                  ))}
                  {piecesAffichees.length === 0 && (
                    <tr>
                      <td colSpan={6} className={TD + " text-muted-foreground"}>
                        Aucune pièce ne correspond à la recherche.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>

      <Section titre="Suivi entretien & qualité contrat">
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="panel p-4">
            <h3 className="text-lg font-bold">Préventifs sur la période</h3>
            <p className="mt-1 font-display text-3xl font-bold text-primary-text">{pluriel(preventifs.journees, "journée")}</p>
            <p className="mt-1">{preventifs.kits.length > 0 ? `Kits validés : ${preventifs.kits.join(", ")}` : "Aucun numéro de kit noté sur ces préventifs."}</p>
            <p className="mt-1">
              {preventifs.ecartMoyenMois === null ? (
                "Écart entre deux préventifs : au moins deux préventifs sont nécessaires."
              ) : (
                <>
                  Écart moyen réel : <strong>{nombreFr(preventifs.ecartMoyenMois)} mois</strong> (cible {preventifs.cibleMois} mois)
                </>
              )}
            </p>
            {presence && (
              <p className="mt-3 flex items-center gap-2 border-t border-border pt-3">
                <ShieldCheck className="size-5 shrink-0 text-success" aria-hidden />
                Client présent : <strong>{presence.taux} %</strong> ({presence.presents} sur {pluriel(presence.renseignees, "fiche")} renseignée{presence.renseignees > 1 ? "s" : ""})
              </p>
            )}
          </div>
          <div className="panel overflow-x-auto">
            <table className={TABLE}>
              <thead className="bg-primary text-primary-foreground">
                <tr>
                  {["Suivi", "Dernier", "Prochaine échéance"].map((t) => (
                    <th key={t} scope="col" className={TH}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {suivi.map((l) => (
                  <tr key={l.libelle} className="border-t border-border">
                    <td className={TD + " font-semibold"}>{l.libelle}</td>
                    <td className={TD + " whitespace-nowrap"}>{l.dernier}</td>
                    <td className={TD + " whitespace-nowrap"}>{l.prochain}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <h3 className="mt-5 text-lg font-bold">Visites et heures par technicien</h3>
        {techniciens.length === 0 ? (
          <p className={VIDE}>Aucune intervention sur la période.</p>
        ) : (
          <div className="panel mt-2 overflow-x-auto">
            <table className={TABLE}>
              <thead className="bg-primary text-primary-foreground">
                <tr>
                  <th scope="col" className={TH}>Technicien</th>
                  <th scope="col" className={TH + " text-right"}>Visites</th>
                  <th scope="col" className={TH + " text-right"}>Heures</th>
                </tr>
              </thead>
              <tbody>
                {techniciens.map((t) => (
                  <tr key={t.technicien} className="border-t border-border">
                    <td className={TD + " font-semibold"}>{t.technicien}</td>
                    <td className={TD + " text-right tabular-nums"}>{t.visites}</td>
                    <td className={TD + " text-right tabular-nums"}>{formatDuree(t.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <details className="group mt-8">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 rounded-xl border-2 border-border bg-card px-4 text-2xl font-bold focus-visible:outline-3 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <ChevronDown className="size-7 shrink-0 -rotate-90 transition-transform group-open:rotate-0" aria-hidden />
          Interventions de la période ({liste.length})
        </summary>
        {liste.length === 0 ? (
          <p className={VIDE}>Aucune intervention chez ce client sur la période.</p>
        ) : (
          <>
            <div className="panel mt-3 overflow-x-auto">
              <table className={TABLE}>
                <thead className="bg-primary text-primary-foreground">
                  <tr>
                    {["Date", "Type", "Équipement", "Technicien", "Temps", "Compte-rendu"].map((t) => (
                      <th key={t} scope="col" className={TH}>
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {liste.slice(0, visibles).map((i) => (
                    <tr key={i.id} className="cursor-pointer border-t border-border hover:bg-secondary/60" onClick={() => setDetailId(i.id)}>
                      <td className={TD + " whitespace-nowrap font-semibold"}>
                        <button type="button" className="rounded-sm underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setDetailId(i.id)}>
                          {formatDateCourte(i.date)}
                        </button>
                      </td>
                      <td className={TD + " whitespace-nowrap"}>
                        {libelleIntervention(i)}
                        {i.astreinte && <span className="ml-1.5 rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-warning-foreground">Astreinte</span>}
                      </td>
                      <td className={TD}>{nomEquipementDe(i, null, (id) => eqs.find((e) => e.id === id)?.nom)}</td>
                      <td className={TD}>{i.technicien}</td>
                      <td className={TD + " whitespace-nowrap tabular-nums"}>{i.dureeMinutes ? formatDuree(i.dureeMinutes) : "—"}</td>
                      <td className={TD + " min-w-56"}>
                        <span className="line-clamp-2">{compteRendu(i).principal || "—"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {liste.length > visibles && (
              <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS)}>
                Afficher plus ({liste.length - visibles} restantes)
              </button>
            )}
          </>
        )}
      </details>

      <Dialog open={pieceOuverte !== null} onOpenChange={(o) => !o && setPieceOuverte(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {pieceOuverte?.reference} {pieceOuverte?.designation ? `— ${pieceOuverte.designation}` : ""}
            </DialogTitle>
            <DialogDescription className="text-base">
              {pieceOuverte ? `${pluriel(pieceOuverte.interventions, "pose")} chez ${ferme.nom} sur la période, ${pieceOuverte.quantite} au total.` : ""}
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2">
            {pieceOuverte?.poses.map((pose) => {
              const i = parId.get(pose.interventionId);
              return (
                <li key={pose.interventionId} className="rounded-xl border-2 border-border p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                    <span className="font-display text-xl">{formatDateCourte(pose.date)}</span>
                    <span>× {pose.quantite}</span>
                    {pose.sousGarantie && <span className="rounded-full border-2 border-success px-2 py-0.5 text-sm text-success">Garantie</span>}
                    {i && <span className="font-normal text-muted-foreground">{libelleIntervention(i)} · {i.technicien}</span>}
                  </div>
                  {i && <p className="mt-1 whitespace-pre-line">{compteRendu(i).principal || "Pas de compte-rendu."}</p>}
                  {i && (
                    <button
                      type="button"
                      className="mt-1 min-h-11 rounded-lg font-semibold text-primary-text underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring"
                      onClick={() => {
                        setPieceOuverte(null);
                        setDetailId(i.id);
                      }}
                    >
                      Ouvrir le détail de l'intervention
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" className="tap tap-outline w-full" onClick={() => setPieceOuverte(null)}>
            <X className="size-5" aria-hidden />
            Fermer
          </button>
        </DialogContent>
      </Dialog>

      <DetailIntervention interventionId={detailId} onFermer={() => setDetailId(null)} />
    </>
  );
}
