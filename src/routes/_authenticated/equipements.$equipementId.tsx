import { HorairesIntervention } from "@/components/horaires-intervention";
import { BoutonModifierIntervention } from "@/components/modifier-intervention";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarCheck, CalendarClock, Copy, Lock, Pencil, Plus, TriangleAlert, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeAstreinte } from "@/components/astreinte";
import { BoutonMail, BoutonPdf } from "@/components/bouton-pdf";
import { DupliquerDialog } from "@/components/dupliquer-dialog";
import { EquipementDialog } from "@/components/fiche-dialogs";
import { BadgeGarantie, BandeauGarantie, GarantiePiece, texteGarantie } from "@/components/garantie";
import { BadgesIdentite } from "@/components/identite-technique";
import { BadgeStatut, BoutonKit } from "@/components/kit-preventif";
import { ListeDocs } from "@/components/lien-doc";
import { LigneOptitraite } from "@/components/optitraite";
import { Introuvable, Page, Retour } from "@/components/page";
import { PhotosIntervention } from "@/components/photos";
import { SchemasRobot } from "@/components/schemas-robot";
import { EncartRappels } from "@/components/rappels";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BoutonSupprimerIntervention } from "@/components/suppressions";
import { listerDocuments } from "@/lib/documents.functions";
import { documentsDuRobot } from "@/lib/documents-robots";
import { useHistoriqueDe, useStore } from "@/lib/store";
import { estSupprime, aujourdhui, interventionsDuRobot, nomEquipementDe, robotDePiece, robotsDe, compteRendu, docsPourEquipement, echeanceEntretien, formatDate, formatDateCourte, formatTemps, libelleIntervention, pannesRecurrentes, sousGarantie, suiviPreventif, tableRemplacements, trierParDateDesc } from "@/lib/traite";

export const Route = createFileRoute("/_authenticated/equipements/$equipementId")({
  // `dupliquer` : intervention dont la copie vers un autre robot est proposée.
  validateSearch: (search: Record<string, unknown>): { dupliquer?: string } => {
    const dupliquer = search["dupliquer"];
    return typeof dupliquer === "string" && dupliquer ? { dupliquer } : {};
  },
  head: () => ({
    meta: [
      { title: "Fiche équipement — Lait's Track" },
      { name: "description", content: "Historique des interventions et notes d'équipe pour cet équipement." },
      { property: "og:title", content: "Fiche équipement — Lait's Track" },
      { property: "og:description", content: "Historique des interventions et notes d'équipe pour cet équipement." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FicheEquipement,
});

const ONGLET =
  "h-auto min-h-12 flex-1 whitespace-normal rounded-lg px-1.5 font-display text-lg font-bold leading-tight text-primary sm:text-xl data-[state=active]:bg-primary data-[state=active]:text-primary-foreground";

/** Notes privées de l'équipe : enregistrées peu après la dernière frappe, et dès qu'on quitte le champ. */
function NotesTechs({ equipementId, initial }: { equipementId: string; initial: string }) {
  const { enregistrerNote } = useStore();
  const [texte, setTexte] = useState(initial);
  const [etat, setEtat] = useState<"ok" | "saisie" | "erreur">("ok");
  const enregistre = useRef(initial); // dernier texte confirmé par la base
  const voulu = useRef(initial); // dernier texte tapé
  const enVol = useRef(false);

  // Une seule écriture à la fois ; à chaque retour, on revérifie le texte voulu.
  async function sauver() {
    if (enVol.current) return;
    enVol.current = true;
    try {
      while (voulu.current !== enregistre.current) {
        const valeur = voulu.current;
        await enregistrerNote(equipementId, valeur);
        enregistre.current = valeur;
      }
      setEtat("ok");
    } catch {
      setEtat("erreur");
    } finally {
      enVol.current = false;
    }
  }

  useEffect(() => {
    voulu.current = texte;
    if (texte === enregistre.current && !enVol.current) return;
    setEtat("saisie");
    const t = setTimeout(() => void sauver(), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texte]);

  return (
    <>
      <textarea
        id="notes-techs"
        className="field mt-1.5 min-h-48"
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        onBlur={() => void sauver()}
        placeholder="Astuces, points de vigilance, historique non officiel…"
      />
      <p className={"mt-2 text-sm " + (etat === "erreur" ? "font-semibold text-destructive" : "text-muted-foreground")} aria-live="polite">
        {etat === "ok" && "Enregistré."}
        {etat === "saisie" && "Enregistrement…"}
        {etat === "erreur" && "Non enregistré : vérifiez le réseau, puis modifiez la note pour réessayer."}
      </p>
    </>
  );
}

const PAS_HISTORIQUE = 30;

function FicheEquipement() {
  const { equipementId } = Route.useParams();
  const { equipements, tousEquipements, fermes, concession, docs, docsCharges, catalogue, profil } = useStore({ catalogue: true });
  // La fiche garde tout l'historique du robot : les archives de plus de 12 mois sont lues pour lui seul.
  const { interventions, chargement: archivesEnCours } = useHistoriqueDe([equipementId]);
  const { dupliquer } = Route.useSearch();
  const navigate = Route.useNavigate();
  const remplacements = useMemo(() => tableRemplacements(catalogue), [catalogue]);
  const [modif, setModif] = useState(false);
  // L'historique peut compter plusieurs centaines de lignes : affichage par 30.
  const [visibles, setVisibles] = useState(PAS_HISTORIQUE);
  useEffect(() => setVisibles(PAS_HISTORIQUE), [equipementId]);

  // Documents du stockage : même liste (et même cache) que l'onglet Documents.
  const chargerFichiers = useServerFn(listerDocuments);
  const stockage = useQuery({ queryKey: ["documents", profil.id, profil.concessionId], queryFn: () => chargerFichiers(), staleTime: 5 * 60_000 });

  const eq = tousEquipements.find((e) => e.id === equipementId);
  if (!eq) return <Introuvable quoi="Équipement" />;
  const ferme = fermes.find((f) => f.id === eq.fermeId);
  const historique = trierParDateDesc(interventions);
  const suivi = suiviPreventif(historique);
  const docsEquipement = docsPourEquipement(docs, eq, ferme);
  const schemas = eq.categorie === "Station de traite" && stockage.data?.etat === "ok" ? documentsDuRobot(stockage.data.fichiers, eq) : null;
  const nombreSchemas = schemas ? schemas.selonAnnee.length + schemas.communs.length : 0;
  const jour = aujourdhui();
  const recurrences = pannesRecurrentes(interventionsDuRobot(historique, equipementId), jour, { min: concession.alerteMin, jours: concession.alerteJours }, remplacements);
  const echeance = eq.categorie === "Station de traite" ? echeanceEntretien(eq, historique, jour) : null;
  const autresRobots = equipements.some((e) => e.fermeId === eq.fermeId && e.id !== eq.id);
  const aDupliquer = historique.find((i) => i.id === dupliquer) ?? null;

  return (
    <Page>
      <Retour to="/fermes/$fermeId" params={{ fermeId: eq.fermeId }} label={ferme?.nom ?? "Ferme"} />

      {recurrences.length > 0 && (
        <div role="alert" className="mb-4 flex items-start gap-3 rounded-xl bg-destructive p-4 text-destructive-foreground shadow-card">
          <TriangleAlert className="mt-0.5 size-8 shrink-0" aria-hidden />
          <div className="min-w-0">
            <p className="font-display text-xl font-bold uppercase tracking-wide">Panne récurrente</p>
            <p className="font-medium">Sur les {concession.alerteJours} derniers jours :</p>
            <ul className="mt-2 flex flex-col gap-3">
              {recurrences.map((r) => (
                <li key={r.reference}>
                  <p className="text-lg font-bold leading-snug">
                    Pièce réf. <span className="break-all font-mono">{r.reference}</span> remplacée {r.nombre} fois
                  </p>
                  <ul className="mt-0.5 font-medium">
                    {r.remplacements.map((x, n) => (
                      <li key={n}>
                        {formatDate(x.date)} · {x.technicien}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <EncartRappels equipementId={eq.id} />

      <section className="panel p-5">
        <div className="min-w-0">
          <h1 className="text-4xl font-bold leading-tight">{eq.nom}</h1>
          <p className="mt-1 inline-block rounded-full bg-secondary px-3 py-1 font-semibold">{eq.categorie}</p>
        </div>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p className="text-muted-foreground">
            N° de série :{" "}
            <span className="break-all font-mono font-semibold text-foreground">{eq.numeroSerie || "Non renseigné"}</span>
          </p>
          {!estSupprime(eq) && <button
            type="button"
            onClick={() => setModif(true)}
            className="flex h-12 shrink-0 items-center gap-2 rounded-lg px-3 font-display text-lg font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring"
          >
            <Pencil className="size-5" aria-hidden />
            Modifier
          </button>}
        </div>
        {eq.categorie === "Station de traite" && (
          <div className="mt-2">
            <BadgesIdentite equipement={eq} />
          </div>
        )}
        {eq.miseEnRoute && <p className="mt-2 text-muted-foreground">Mise en route : {formatDateCourte(eq.miseEnRoute)}</p>}
        {eq.miseEnRoute && sousGarantie(eq.miseEnRoute, jour) && <BandeauGarantie className="mt-3">{texteGarantie(eq.miseEnRoute)}</BandeauGarantie>}
        {estSupprime(eq) ? (
          <p className="mt-5 rounded-xl border-2 border-border bg-secondary px-4 py-3 font-semibold">Équipement supprimé : son historique reste consultable, sans nouvelle intervention.</p>
        ) : (
        <Link
          to="/equipements/$equipementId/intervention"
          params={{ equipementId: eq.id }}
          className="tap tap-action mt-5 min-h-18 w-full text-2xl"
        >
          <Plus className="size-8" aria-hidden />
          Nouvelle intervention
        </Link>
        )}
      </section>

      {suivi && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-accent/50 bg-accent/15 px-4 py-2.5 font-semibold leading-snug">
          <CalendarCheck className="size-6 shrink-0 text-primary" aria-hidden />
          {suivi}
        </p>
      )}
      {echeance && (
        <div className="panel mt-3 flex flex-col gap-3 p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <p className="flex min-w-0 items-center gap-2 font-semibold leading-snug">
              <CalendarClock className="size-6 shrink-0 text-primary" aria-hidden />
              <span>
                Prochaine échéance : {echeance.prochaineVisite ? `Visite ${echeance.prochaineVisite} · ` : ""}
                {echeance.source === "fiche" ? "le" : "vers le"} {formatDateCourte(echeance.dateEstimee)}
              </span>
            </p>
            <BadgeStatut statut={echeance.statut} />
          </div>
          <div>
            <BoutonKit visite={echeance.prochaineVisite} equipement={eq} ferme={ferme} />
          </div>
          {echeance.source === "fiche" && (
            <p className="text-sm text-muted-foreground">
              {echeance.derniereDate ? (
                `Dernier entretien : ${formatDateCourte(echeance.derniereDate)}`
              ) : (
                <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-0.5 font-semibold text-secondary-foreground">1er entretien</span>
              )}
            </p>
          )}
        </div>
      )}
      {eq.categorie === "Station de traite" && eq.notesEntretien && (
        <p className="mt-2 px-1 text-sm leading-snug text-muted-foreground">Notes entretien : {eq.notesEntretien}</p>
      )}

      {eq.categorie === "Station de traite" && <LigneOptitraite equipement={eq} fermeNom={ferme?.nom ?? ""} />}

      <Tabs defaultValue="historique" className="mt-6">
        <TabsList className="h-auto w-full gap-1 rounded-xl border-2 border-primary bg-card p-1">
          <TabsTrigger value="historique" className={ONGLET}>
            Historique
          </TabsTrigger>
          <TabsTrigger value="notes" className={ONGLET}>
            Notes entre techs
          </TabsTrigger>
          <TabsTrigger value="docs" className={ONGLET}>
            Docs ({docsEquipement.length + nombreSchemas})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="historique" className="mt-4">
          {archivesEnCours && (
            <p role="status" className="mb-3 text-muted-foreground">
              Chargement des interventions de plus de 12 mois…
            </p>
          )}
          {historique.length === 0 ? (
            <p className="panel p-6 text-center text-lg">Aucune intervention enregistrée pour cet équipement.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {historique.slice(0, visibles).map((i) => (
                <li key={i.id} className="panel p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
                    <span
                      className={
                        i.type === "depannage"
                          ? "rounded-full bg-action px-3 py-0.5 text-sm font-bold text-action-foreground"
                          : "rounded-full bg-primary px-3 py-0.5 text-sm font-bold text-primary-foreground"
                      }
                    >
                      {libelleIntervention(i)}
                    </span>
                    <BadgeAstreinte intervention={i} />
                    {i.type === "depannage" && <span className="font-semibold">{formatTemps(i)}</span>}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                    <Wrench className="size-4" aria-hidden />
                    {i.technicien}
                  </p>
                  <p className="mt-2 whitespace-pre-line text-lg leading-snug">{compteRendu(i).principal}</p>
                  {compteRendu(i).complement && (
                    <p className="mt-1 whitespace-pre-line text-lg leading-snug">
                      <span className="font-bold">Travaux effectués : </span>
                      {compteRendu(i).complement}
                    </p>
                  )}
                  {i.remarques && <p className="mt-1 italic text-muted-foreground">Remarque : {i.remarques}</p>}
                  {robotsDe(i).length > 1 && <p className="mt-1 text-sm font-semibold text-muted-foreground">Intervention commune : {nomEquipementDe(i, null, (id) => tousEquipements.find((e) => e.id === id)?.nom)}</p>}
                  {i.pieces.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
                      {i.pieces.map((p, n) => (
                        <li key={n} className="flex flex-wrap items-center gap-x-2">
                          <span className="font-mono font-semibold">{p.reference}</span>
                          {p.designation && <span>· {p.designation}</span>}
                          <span className="text-muted-foreground">× {p.quantite}</span>
                          {robotsDe(i).length > 1 && typeof robotDePiece(p, i) === "string" && robotDePiece(p, i) !== eq.id && (
                            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold">{tousEquipements.find((e) => e.id === robotDePiece(p, i))?.nom ?? "Autre robot"}</span>
                          )}
                          {p.aRecommander && (
                            <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">
                              À recommander
                            </span>
                          )}
                          <GarantiePiece piece={p} libelle="Garantie — à conserver" />
                        </li>
                      ))}
                    </ul>
                  )}
                  {i.photos.length > 0 && (
                    <div className="mt-3 border-t border-border pt-3">
                      <PhotosIntervention chemins={i.photos} />
                    </div>
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <BoutonPdf intervention={i} />
                    <BoutonMail intervention={i} />
                    <BoutonModifierIntervention intervention={i} />
                    <HorairesIntervention intervention={i} />
                    {autresRobots && (
                      <button type="button" className="tap tap-outline w-full sm:col-span-2" onClick={() => void navigate({ to: ".", search: { dupliquer: i.id }, replace: true })}>
                        <Copy className="size-6 shrink-0" aria-hidden />
                        Dupliquer sur un autre robot
                      </button>
                    )}
                    <BoutonSupprimerIntervention intervention={i} equipementNom={eq.nom} className="sm:col-span-2" />
                  </div>
                </li>
              ))}
            </ol>
          )}
          {historique.length > visibles && (
            <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS_HISTORIQUE)}>
              Afficher plus ({historique.length - visibles} restantes)
            </button>
          )}
        </TabsContent>

        <TabsContent value="notes" className="mt-4">
          <div className="panel p-4">
            <p className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2.5 font-semibold text-primary-foreground">
              <Lock className="size-5 shrink-0" aria-hidden />
              Privé équipe - jamais imprimé sur le rapport
            </p>
            <label htmlFor="notes-techs" className="mt-4 block font-semibold">
              Notes entre techniciens
            </label>
            <NotesTechs key={eq.id} equipementId={eq.id} initial={eq.notes} />
          </div>
        </TabsContent>

        <TabsContent value="docs" className="mt-4">
          {(docsEquipement.length > 0 || nombreSchemas === 0) && <ListeDocs docs={docsEquipement} charge={docsCharges} />}
          {eq.categorie === "Station de traite" && stockage.isPending && <p role="status" className="mt-3 text-muted-foreground">Chargement des schémas du stockage…</p>}
          {eq.categorie === "Station de traite" && (stockage.isError || stockage.data?.etat === "erreur") && (
            <div className="panel mt-3 p-4" role="status">
              <p>Schémas non chargés. Vérifiez le réseau et réessayez.</p>
              <button type="button" className="tap tap-outline mt-2" onClick={() => void stockage.refetch()}>Réessayer les schémas</button>
            </div>
          )}
          {schemas && nombreSchemas > 0 && (
            <div className={docsEquipement.length > 0 ? "mt-4" : undefined}>
              <SchemasRobot key={eq.id} documents={schemas} modele={eq.modele} />
            </div>
          )}
        </TabsContent>
      </Tabs>

      <EquipementDialog open={modif} onOpenChange={setModif} fermeId={eq.fermeId} fermeNom={ferme?.nom ?? ""} equipement={eq} />
      <DupliquerDialog intervention={aDupliquer} onOpenChange={(o) => !o && void navigate({ to: ".", search: {}, replace: true })} />
    </Page>
  );
}
