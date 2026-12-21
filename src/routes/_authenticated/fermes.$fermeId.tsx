import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, FileText, KeyRound, LockKeyhole, MapPin, Pencil, Phone, Plus, Settings2, Trash2, TriangleAlert, Wind } from "lucide-react";
import { useMemo, useState } from "react";
import { EquipementDialog, FermeDialog } from "@/components/fiche-dialogs";
import { BadgeCompresseur, BoutonSecteur } from "@/components/compresseurs";
import { BilanAnnuel } from "@/components/bilan-annuel";
import { HistoriqueFerme } from "@/components/historique-ferme";
import { BoutonYAller } from "@/components/y-aller";
import { BadgesFerme } from "@/components/identite-technique";
import { MenuEquipement, ResumeRobots } from "@/components/parc-robots";
import { DetailIntervention } from "@/components/detail-intervention";
import { SupprimerFermeDialog, useDroitsSuppression } from "@/components/suppressions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { MiseEnRoute } from "@/components/garantie";
import { ListeDocs } from "@/components/lien-doc";
import { Introuvable, Page, Retour } from "@/components/page";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHistoriqueDe, useStore } from "@/lib/store";
import { aujourdhui, echeanceCompresseur, libellePeriodicite, formatDateCourte, docsPourFerme, libelleModele, pannesRecurrentes, lienTelephone, parcRobots, resumeFerme, tableRemplacements } from "@/lib/traite";

export const Route = createFileRoute("/_authenticated/fermes/$fermeId")({
  head: () => ({
    meta: [
      { title: "Fiche ferme — Lait's Track" },
      { name: "description", content: "Coordonnées, note d'accès et équipements suivis sur la ferme." },
      { property: "og:title", content: "Fiche ferme — Lait's Track" },
      { property: "og:description", content: "Coordonnées, note d'accès et équipements suivis sur la ferme." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FicheFerme,
});

const FAB =
  "fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 lg:bottom-[calc(1.25rem+env(safe-area-inset-bottom))] flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_8px_24px_rgb(0_49_102/0.45)] ring-2 ring-primary-foreground/70 hover:bg-primary-strong focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring sm:right-6";

function FicheFerme() {
  const { fermeId } = Route.useParams();
  const { fermes, equipements, concession, docs, docsCharges, catalogue, profil } = useStore();
  const remplacements = useMemo(() => tableRemplacements(catalogue), [catalogue]);
  const regle = { min: concession.alerteMin, jours: concession.alerteJours };
  const [ajout, setAjout] = useState(false);
  const [modif, setModif] = useState(false);
  const [docsOuverts, setDocsOuverts] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [choixRobot, setChoixRobot] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const droits = useDroitsSuppression();
  const navigate = useNavigate();

  // Historique complet de la ferme (archives de plus de 12 mois comprises), pour ouvrir le détail d'une ancienne intervention.
  const historique = useHistoriqueDe(equipements.filter((e) => e.fermeId === fermeId).map((e) => e.id));
  const ferme = fermes.find((f) => f.id === fermeId);
  if (!ferme) return <Introuvable quoi="Ferme" />;
  const eqs = equipements.filter((e) => e.fermeId === ferme.id);
  const jour = aujourdhui();
  // Compté en direct sur les robots enregistrés : suit chaque ajout, changement de modèle ou suppression.
  const parc = parcRobots(eqs);
  const gereRobots = profil.role !== "secretaire";
  const docsFerme = docsPourFerme(docs, ferme);
  const compresseur = echeanceCompresseur(ferme.dernierCompresseur, ferme.intervalleCompresseur, jour);
  // Un seul équipement : le « + » ouvre directement son formulaire ; sinon, choix rapide.
  const seul = eqs.length === 1 ? eqs[0] : undefined;

  return (
    <Page>
      <Retour to="/" label="Fermes" />
      <section className="panel overflow-hidden">
        <div className="bg-primary p-5 text-primary-foreground">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <h1 className="text-4xl font-bold leading-tight">{ferme.nom}</h1>
            <DropdownMenu>
              <DropdownMenuTrigger className="flex h-12 shrink-0 items-center gap-2 rounded-lg border-2 border-primary-foreground/60 px-3 font-display text-lg font-semibold hover:bg-primary-foreground/10 focus-visible:outline-3 focus-visible:outline-ring">
                <Settings2 className="size-5" aria-hidden />
                Gérer
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-64">
                <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold" onSelect={() => setModif(true)}>
                  <Pencil className="size-6" aria-hidden />
                  Modifier la ferme
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold" onSelect={() => setAjout(true)}>
                  <Plus className="size-6" aria-hidden />
                  Ajouter un équipement
                </DropdownMenuItem>
                {droits.ferme && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold text-destructive focus:text-destructive" onSelect={() => setSuppression(true)}>
                      <Trash2 className="size-6" aria-hidden />
                      Supprimer la ferme…
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="mt-1 flex items-center gap-2 text-lg text-primary-foreground/85">
            <MapPin className="size-5 shrink-0" aria-hidden />
            {ferme.commune || "Commune non renseignée"}
          </p>
          {ferme.adresse && <p className="mt-0.5 text-primary-foreground/85">{ferme.adresse}</p>}
          <div className="mt-2">
            <BoutonSecteur ferme={ferme} surBleu />
          </div>
          {ferme.codePortail && (
            <p className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-primary-foreground px-3 py-1.5 font-bold text-primary">
              <LockKeyhole className="size-5 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">Code portail : {ferme.codePortail}</span>
            </p>
          )}
          <div className="mt-3">
            <ResumeRobots parc={parc} surBleu />
          </div>
          <div className="mt-2 empty:hidden">
            <BadgesFerme badges={resumeFerme(ferme, eqs).filter((b) => !/^\d+x /.test(b))} />
          </div>
        </div>
        <div className="flex flex-col gap-4 p-5">
          <BoutonYAller ferme={ferme} />
          {ferme.telephone && (
            <a href={lienTelephone(ferme.telephone)} className="tap tap-action w-full text-2xl">
              <Phone className="size-7" aria-hidden />
              {ferme.telephone}
            </a>
          )}
          {ferme.telephone2 && (
            <a href={lienTelephone(ferme.telephone2)} className="tap tap-outline w-full text-xl" aria-label={`Appeler le 2e numéro : ${ferme.telephone2}`}>
              <Phone className="size-6 shrink-0" aria-hidden />
              <span className="min-w-0">
                {ferme.telephone2} <span className="text-base font-normal text-muted-foreground">· 2e numéro</span>
              </span>
            </a>
          )}
          <div className="rounded-xl bg-secondary p-4">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <KeyRound className="size-5" aria-hidden />
              Note d'accès
            </h2>
            <p className="mt-1 text-lg leading-snug">{ferme.noteAcces || "Aucune note d'accès."}</p>
          </div>
          <div className="rounded-xl border-2 border-border p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-xl font-bold">
                <Wind className="size-5 shrink-0" aria-hidden />
                <span className="truncate">Compresseur</span>
              </h2>
              <BadgeCompresseur statut={compresseur.statut} />
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4">
              <div>
                <dt className="text-sm text-muted-foreground">Dernier entretien</dt>
                <dd className="text-lg font-semibold">{compresseur.dernier ? formatDateCourte(compresseur.dernier) : "Jamais noté"}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Échéance ({libellePeriodicite(ferme.intervalleCompresseur)})</dt>
                <dd className={"text-lg font-semibold " + (compresseur.statut === "retard" ? "text-destructive" : "")}>{compresseur.echeance ? formatDateCourte(compresseur.echeance) : "—"}</dd>
              </div>
            </dl>
            {ferme.notesCompresseur && <p className="mt-2 text-sm leading-snug text-muted-foreground">Notes : {ferme.notesCompresseur}</p>}
            <Link to="/compresseurs" className="mt-1 flex min-h-12 items-center gap-1 font-semibold text-primary-text underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring">
              Valider ou régler sur la page Compresseurs
              <ChevronRight className="size-5 shrink-0" aria-hidden />
            </Link>
          </div>
          <button type="button" className="tap tap-outline w-full" onClick={() => setDocsOuverts(true)}>
            <FileText className="size-7 shrink-0" aria-hidden />
            Docs ferme ({docsFerme.length})
          </button>
          <BilanAnnuel ferme={ferme} />
        </div>
      </section>

      <div className="mt-7 flex items-end justify-between gap-3">
        <h2 className="text-3xl font-bold">Équipements ({eqs.length})</h2>
      </div>
      <ul className="mt-3 flex flex-col gap-3">
        {eqs.map((e) => (
          <li key={e.id} className={gereRobots ? "grid grid-cols-[minmax(0,1fr)_auto] gap-2" : undefined}>
            <Link
              to="/equipements/$equipementId"
              params={{ equipementId: e.id }}
              className="panel grid min-h-20 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-display text-2xl font-bold">
                  <span className="truncate">{e.nom}</span>
                  {pannesRecurrentes(historique.interventions.filter((i) => i.equipementId === e.id), jour, regle, remplacements).length > 0 && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 font-sans text-sm font-bold text-destructive-foreground">
                      <TriangleAlert className="size-4" aria-hidden />
                      Alerte
                    </span>
                  )}
                </p>
                <p className="truncate text-muted-foreground">
                  {libelleModele(e) || e.categorie}
                  {e.numeroSerie && ` · N° ${e.numeroSerie}`}
                </p>
                <MiseEnRoute date={e.miseEnRoute} jour={jour} />
              </div>
              <ChevronRight className="size-8 shrink-0 text-primary" aria-hidden />
            </Link>
            {gereRobots && <MenuEquipement equipement={e} fermeNom={ferme.nom} />}
          </li>
        ))}
      </ul>
      {eqs.length === 0 && <p className="panel mt-3 p-6 text-center text-lg">Aucun équipement. Ajoutez-en un depuis « Gérer », en haut de la fiche.</p>}

      <HistoriqueFerme fermeId={ferme.id} equipements={eqs} onOuvrir={setDetail} />
      <DetailIntervention interventionId={detail} parmi={historique.interventions} onFermer={() => setDetail(null)} />

      {/* Ajout rapide d'intervention : jamais pendant la consultation d'une concession cliente. */}
      {!profil.inspection && (
        <TooltipProvider delayDuration={200}>
          <Tooltip>
            <TooltipTrigger asChild>
              {seul ? (
                <Link to="/equipements/$equipementId/intervention" params={{ equipementId: seul.id }} aria-label="Nouvelle intervention" className={FAB}>
                  <Plus className="size-9" aria-hidden />
                </Link>
              ) : (
                <button type="button" aria-label="Nouvelle intervention" className={FAB} onClick={() => setChoixRobot(true)}>
                  <Plus className="size-9" aria-hidden />
                </button>
              )}
            </TooltipTrigger>
            <TooltipContent side="left" className="text-base font-semibold">
              Nouvelle intervention
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      <Dialog open={choixRobot} onOpenChange={setChoixRobot}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Nouvelle intervention</DialogTitle>
            <DialogDescription className="text-base">{eqs.length === 0 ? `${ferme.nom} n'a pas encore d'équipement.` : `${ferme.nom} — sur quel équipement ?`}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {eqs.map((e) => (
              <Link key={e.id} to="/equipements/$equipementId/intervention" params={{ equipementId: e.id }} className="tap tap-outline min-h-16 w-full justify-between text-xl">
                <span className="min-w-0 truncate">{e.nom}</span>
                <span className="shrink-0 text-base font-normal text-muted-foreground">{libelleModele(e) || e.categorie}</span>
              </Link>
            ))}
            {eqs.length === 0 && (
              <button
                type="button"
                className="tap tap-primary w-full"
                onClick={() => {
                  setChoixRobot(false);
                  setAjout(true);
                }}
              >
                <Plus className="size-7" aria-hidden />
                Ajouter un équipement
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <SupprimerFermeDialog open={suppression} onOpenChange={setSuppression} ferme={ferme} onSupprimee={() => void navigate({ to: "/" })} />

      <EquipementDialog open={ajout} onOpenChange={setAjout} fermeId={ferme.id} fermeNom={ferme.nom} />
      <Dialog open={docsOuverts} onOpenChange={setDocsOuverts}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Docs ferme</DialogTitle>
            <DialogDescription className="text-base">Documents généraux et ceux liés aux options de {ferme.nom}.</DialogDescription>
          </DialogHeader>
          <ListeDocs docs={docsFerme} charge={docsCharges} vide="Aucun document général pour cette ferme." />
        </DialogContent>
      </Dialog>
      <FermeDialog open={modif} onOpenChange={setModif} ferme={ferme} />
    </Page>
  );
}
