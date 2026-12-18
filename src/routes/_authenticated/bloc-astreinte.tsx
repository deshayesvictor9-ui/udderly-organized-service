import { createFileRoute, Link } from "@tanstack/react-router";
import { Archive, ArchiveRestore, ArrowLeft, Check, ChevronRight, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useBlocAstreinte, useSessionArchivee } from "@/lib/bloc-astreinte";
import { useStore } from "@/lib/store";
import { aujourdhui, compterBloc, FILTRES_BLOC, filtrerLignesBloc, heureMessage, jourMessage, LONGUEUR_MAX_LIGNE_BLOC, titreSessionBloc, type FiltreBloc, type LigneBloc } from "@/lib/traite";
import { cn } from "@/lib/utils";

const DESCRIPTION = "Bloc-notes partagé de l'équipe d'astreinte : dépannages et tâches à faire, cochés en direct par les techniciens.";

export const Route = createFileRoute("/_authenticated/bloc-astreinte")({
  // `filtre` : à faire (défaut), fait ou tout ; `session` : session clôturée consultée.
  validateSearch: (s: Record<string, unknown>): { filtre?: FiltreBloc; session?: string } => {
    const filtre = FILTRES_BLOC.find((f) => f.id === s["filtre"])?.id;
    return { ...(filtre && filtre !== "a-faire" ? { filtre } : {}), ...(typeof s["session"] === "string" && s["session"] ? { session: s["session"] } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Bloc astreinte — Lait's Fix" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Bloc astreinte — Lait's Fix" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BlocAstreinte,
});

const message = (e: unknown, defaut: string) => (e instanceof Error && e.message ? e.message : defaut);
const quand = (date: string) => `${jourMessage(date).toLowerCase()} à ${heureMessage(date)}`;

function Bandeau({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
      <Lock className="size-5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

/** Une ligne du bloc : case à cocher, ferme, tâche, auteur, et qui l'a faite. */
function Ligne({ ligne, modifiable }: { ligne: LigneBloc; modifiable: boolean }) {
  const { cocherLigne, supprimerLigne } = useBlocAstreinte();
  const [aSupprimer, setASupprimer] = useState(false);
  const [occupe, setOccupe] = useState(false);

  async function agir(action: () => Promise<void>, erreur: string) {
    setOccupe(true);
    try {
      await action();
    } catch (e) {
      toast.error(message(e, erreur));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <li className={cn("panel grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 p-3", ligne.fait && "bg-secondary")}>
      <input
        type="checkbox"
        className="bigcheck mt-1 size-8"
        checked={ligne.fait}
        disabled={!modifiable || occupe}
        aria-label={ligne.fait ? `Décocher : ${ligne.contenu}` : `Marquer comme fait : ${ligne.contenu}`}
        onChange={(e) => void agir(() => cocherLigne(ligne.id, e.target.checked), "La case n'a pas pu être enregistrée. Réessayez.")}
      />
      <div className="min-w-0">
        {ligne.ferme && <p className="mb-1 inline-block max-w-full truncate rounded-md bg-primary px-2 py-0.5 text-sm font-bold text-primary-foreground">{ligne.ferme}</p>}
        <p className={cn("whitespace-pre-wrap text-lg leading-snug wrap-anywhere", ligne.fait && "text-muted-foreground line-through")}>{ligne.contenu}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Ajouté {quand(ligne.creeLe)}
          {ligne.creePar && ` par ${ligne.creePar}`}
        </p>
        {ligne.fait && (
          <p className="flex items-center gap-1 text-sm font-semibold text-primary">
            <Check className="size-4 shrink-0" aria-hidden />
            Fait{ligne.faitLe && ` ${quand(ligne.faitLe)}`}
            {ligne.faitPar && ` par ${ligne.faitPar}`}
          </p>
        )}
      </div>
      {modifiable &&
        (aSupprimer ? (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className="min-h-11 rounded-lg bg-destructive px-3 font-semibold text-white focus-visible:outline-3 focus-visible:outline-ring"
              disabled={occupe}
              onClick={() => void agir(() => supprimerLigne(ligne.id), "La ligne n'a pas pu être supprimée. Réessayez.")}
            >
              Supprimer
            </button>
            <button type="button" className="min-h-11 rounded-lg border-2 border-border px-3 font-semibold focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setASupprimer(false)}>
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-label={`Supprimer : ${ligne.contenu}`}
            className="flex size-12 items-center justify-center rounded-lg text-destructive hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
            onClick={() => setASupprimer(true)}
          >
            <Trash2 className="size-6" aria-hidden />
          </button>
        ))}
    </li>
  );
}

/** Filtres compacts et liste des lignes. */
function Liste({ lignes, filtre, modifiable }: { lignes: LigneBloc[]; filtre: FiltreBloc; modifiable: boolean }) {
  const compte = compterBloc(lignes);
  const visibles = filtrerLignesBloc(lignes, filtre);
  const vide = { "a-faire": lignes.length === 0 ? "Aucune ligne pour l'instant." : "Tout est fait.", fait: "Rien n'a encore été coché.", tout: "Aucune ligne pour l'instant." }[filtre];
  return (
    <section aria-label="Lignes du bloc" className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Filtrer les lignes">
        {FILTRES_BLOC.map((f) => (
          <Link
            key={f.id}
            from={Route.fullPath}
            to="."
            search={(avant) => ({ ...avant, filtre: f.id })}
            replace
            aria-current={filtre === f.id ? "true" : undefined}
            className={cn(
              "flex min-h-12 items-center justify-center gap-1.5 rounded-lg border-2 px-2 font-display text-lg font-bold focus-visible:outline-3 focus-visible:outline-ring",
              filtre === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary",
            )}
          >
            {f.label}
            <span className="text-base font-semibold opacity-80">{compte[f.id]}</span>
          </Link>
        ))}
      </div>
      {visibles.length === 0 ? (
        <p className="panel p-5 text-center text-lg text-muted-foreground">{vide}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {visibles.map((l) => (
            <Ligne key={l.id} ligne={l} modifiable={modifiable} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Ajout rapide : ferme (facultative) et tâche. */
function AjoutRapide({ sessionId }: { sessionId: string }) {
  const { fermes } = useStore();
  const { ajouterLigne } = useBlocAstreinte();
  const [fermeId, setFermeId] = useState("");
  const [contenu, setContenu] = useState("");
  const [enCours, setEnCours] = useState(false);
  const triees = [...fermes].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!contenu.trim() || enCours) return;
    setEnCours(true);
    try {
      await ajouterLigne(sessionId, fermeId || null, contenu.trim());
      setContenu("");
      setFermeId("");
    } catch (err) {
      toast.error(message(err, "La ligne n'a pas pu être ajoutée. Réessayez."));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={(e) => void valider(e)} className="panel flex flex-col gap-3 p-3">
      <h2 className="text-xl font-bold">Ajouter une ligne</h2>
      <div className="grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <label className="flex flex-col gap-1.5 font-semibold">
          Ferme (facultatif)
          <select className="field font-normal" value={fermeId} onChange={(e) => setFermeId(e.target.value)}>
            <option value="">Aucune ferme</option>
            {triees.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 font-semibold">
          Dépannage ou tâche à faire
          <input className="field font-normal" value={contenu} onChange={(e) => setContenu(e.target.value)} maxLength={LONGUEUR_MAX_LIGNE_BLOC} placeholder="Ex. Rappeler pour le bras du robot 2" required />
        </label>
      </div>
      <button type="submit" className="tap tap-action w-full" disabled={enCours || !contenu.trim()}>
        <Plus className="size-6" aria-hidden />
        {enCours ? "Ajout…" : "Ajouter"}
      </button>
    </form>
  );
}

/** Aucune session ouverte : on en ouvre une avec un titre. */
function OuvrirSession() {
  const { ouvrirSession } = useBlocAstreinte();
  const [titre, setTitre] = useState(() => titreSessionBloc(aujourdhui()));
  const [enCours, setEnCours] = useState(false);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!titre.trim() || enCours) return;
    setEnCours(true);
    try {
      await ouvrirSession(titre.trim());
      toast.success("Session d'astreinte ouverte");
    } catch (err) {
      toast.error(message(err, "La session n'a pas pu être ouverte. Réessayez."));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={(e) => void valider(e)} className="panel flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-2xl font-bold">Aucune session ouverte</h2>
        <p className="text-muted-foreground">Ouvrez la session de la semaine : toute l'équipe d'astreinte y notera les dépannages et les tâches à faire.</p>
      </div>
      <label className="flex flex-col gap-1.5 font-semibold">
        Titre de la session
        <input className="field font-normal" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={120} required />
      </label>
      <button type="submit" className="tap tap-action w-full" disabled={enCours || !titre.trim()}>
        {enCours ? "Ouverture…" : "Ouvrir la session d'astreinte"}
      </button>
    </form>
  );
}

/** Titre de la session ouverte, renommage et clôture. */
function EnTeteSession({ id, titre, sousTitre, modifiable }: { id: string; titre: string; sousTitre: string; modifiable: boolean }) {
  const { renommerSession, basculerSession, lignes } = useBlocAstreinte();
  const [edition, setEdition] = useState<string | null>(null);
  const [cloture, setCloture] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const restantes = compterBloc(lignes)["a-faire"];

  async function agir(action: () => Promise<void>, succes: string, erreur: string) {
    setEnCours(true);
    try {
      await action();
      toast.success(succes);
      setEdition(null);
      setCloture(false);
    } catch (e) {
      toast.error(message(e, erreur));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="panel flex flex-col gap-3 p-4">
      {edition === null ? (
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold wrap-anywhere">{titre}</h2>
            <p className="text-sm text-muted-foreground">{sousTitre}</p>
          </div>
          {modifiable && (
            <button type="button" aria-label="Renommer la session" className="flex size-12 items-center justify-center rounded-lg text-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setEdition(titre)}>
              <Pencil className="size-6" aria-hidden />
            </button>
          )}
        </div>
      ) : (
        <form
          className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (edition.trim()) void agir(() => renommerSession(id, edition.trim()), "Titre enregistré", "Le titre n'a pas pu être enregistré. Réessayez.");
          }}
        >
          <label className="sr-only" htmlFor="titre-session">
            Titre de la session
          </label>
          <input id="titre-session" className="field" value={edition} onChange={(e) => setEdition(e.target.value)} maxLength={120} required autoFocus />
          <button type="submit" aria-label="Enregistrer le titre" className="tap tap-action px-4" disabled={enCours || !edition.trim()}>
            <Check className="size-6" aria-hidden />
          </button>
          <button type="button" aria-label="Annuler" className="tap tap-outline px-4" onClick={() => setEdition(null)}>
            <X className="size-6" aria-hidden />
          </button>
        </form>
      )}
      {modifiable && (
        <button type="button" className="tap tap-outline w-full" onClick={() => setCloture(true)}>
          <Archive className="size-6" aria-hidden />
          Clôturer la session
        </button>
      )}
      <AlertDialog open={cloture} onOpenChange={setCloture}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clôturer « {titre} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              {restantes > 0 ? `Il reste ${restantes} ligne${restantes > 1 ? "s" : ""} à faire. ` : ""}
              La session passe dans les sessions clôturées, où elle reste consultable, et une nouvelle pourra être ouverte.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={enCours}
              onClick={(e) => {
                e.preventDefault();
                void agir(() => basculerSession(id, false), "Session clôturée", "La session n'a pas pu être clôturée. Réessayez.");
              }}
            >
              Clôturer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Consultation d'une session clôturée : lecture seule, avec réouverture s'il n'y a pas de session en cours. */
function SessionCloturee({ sessionId, filtre }: { sessionId: string; filtre: FiltreBloc }) {
  const { ecriture, session: ouverte, basculerSession } = useBlocAstreinte();
  const { donnees, charge } = useSessionArchivee(sessionId);
  const navigate = Route.useNavigate();
  const [enCours, setEnCours] = useState(false);

  async function rouvrir() {
    setEnCours(true);
    try {
      await basculerSession(sessionId, true);
      toast.success("Session rouverte");
      void navigate({ to: ".", search: {} });
    } catch (e) {
      toast.error(message(e, "La session n'a pas pu être rouverte. Réessayez."));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <>
      <Link to="/bloc-astreinte" className="inline-flex min-h-12 items-center gap-2 rounded-lg pr-3 font-display text-lg font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring">
        <ArrowLeft className="size-6" aria-hidden />
        Bloc astreinte en cours
      </Link>
      {!charge && <p className="text-muted-foreground">Chargement…</p>}
      {donnees && !donnees.ok && <p className="panel p-5 text-center text-lg font-semibold text-destructive">{donnees.erreur}</p>}
      {donnees?.ok && (
        <>
          <div className="panel flex flex-col gap-3 p-4">
            <div>
              <h2 className="text-2xl font-bold wrap-anywhere">{donnees.session.titre}</h2>
              <p className="text-sm text-muted-foreground">Ouverte {quand(donnees.session.creeLe)}</p>
            </div>
            <Bandeau>{donnees.session.active ? "Cette session est en cours." : "Session clôturée : consultation seule."}</Bandeau>
            {ecriture && !donnees.session.active && !ouverte && (
              <button type="button" className="tap tap-outline w-full" disabled={enCours} onClick={() => void rouvrir()}>
                <ArchiveRestore className="size-6" aria-hidden />
                Rouvrir cette session
              </button>
            )}
          </div>
          <Liste lignes={donnees.lignes} filtre={filtre} modifiable={false} />
        </>
      )}
    </>
  );
}

function BlocAstreinte() {
  const { filtre = "a-faire", session: consultee } = Route.useSearch();
  const { profil } = useStore();
  const { autorise, disponible, charge, ecriture, session, lignes, archives } = useBlocAstreinte();

  return (
    <Page>
      <h1 className="text-3xl font-bold">Bloc astreinte</h1>
      <p className="text-muted-foreground">Bloc-notes partagé de l'équipe dépannage · {profil.concessionNom}</p>

      <div className="mt-4 flex flex-col gap-4">
        {!autorise && <p className="panel p-5 text-center text-lg">Le bloc astreinte est réservé aux techniciens et aux admins.</p>}
        {autorise && !charge && <p className="text-muted-foreground">Chargement…</p>}
        {autorise && charge && !disponible && (
          <div className="panel border-2 border-destructive p-4" role="alert">
            <p className="text-lg font-bold text-destructive">Bloc astreinte pas encore accessible</p>
            <p className="mt-1 text-muted-foreground">La base de données refuse pour l'instant l'accès au bloc. Il s'activera dès que l'autorisation aura été ajoutée.</p>
          </div>
        )}

        {disponible && !ecriture && <Bandeau>Mode Super-Admin : consultation seule, le bloc se modifie depuis un compte de la concession.</Bandeau>}

        {disponible && consultee && <SessionCloturee sessionId={consultee} filtre={filtre} />}

        {disponible && !consultee && (
          <>
            {session ? (
              <>
                <EnTeteSession id={session.id} titre={session.titre} sousTitre={`Ouverte ${quand(session.creeLe)}${session.creePar ? ` par ${session.creePar}` : ""}`} modifiable={ecriture} />
                {ecriture && <AjoutRapide sessionId={session.id} />}
                <Liste lignes={lignes} filtre={filtre} modifiable={ecriture} />
              </>
            ) : ecriture ? (
              <OuvrirSession />
            ) : (
              <p className="panel p-5 text-center text-lg text-muted-foreground">Aucune session d'astreinte ouverte.</p>
            )}

            {archives.length > 0 && (
              <details className="panel p-3">
                <summary className="flex min-h-12 cursor-pointer items-center text-xl font-bold">Sessions clôturées ({archives.length})</summary>
                <ul className="mt-2 flex flex-col gap-2">
                  {archives.map((a) => (
                    <li key={a.id}>
                      <Link
                        to="/bloc-astreinte"
                        search={{ session: a.id, filtre: "tout" }}
                        className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-border bg-background p-3 hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-lg font-semibold">{a.titre}</span>
                          <span className="block text-sm text-muted-foreground">
                            {a.faits} fait{a.faits > 1 ? "s" : ""} sur {a.total}
                          </span>
                        </span>
                        <ChevronRight className="size-6 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </Page>
  );
}
