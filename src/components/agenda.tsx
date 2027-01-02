import { CalendarDays, ChevronLeft, ChevronRight, Lock, MoonStar, Pencil, Plus, PlugZap, Repeat, Trash2, Undo2, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { CarteRelais, CarteTransfert } from "@/components/relais-astreinte";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAgenda, usePlanningAlobees } from "@/lib/agenda";
import { ApercuAgendaTantQuOnYEst, TantQuOnYEstRendezVous } from "@/components/agenda-tant-quon-y-est";
import { BandeauxSemaine, ImportPlanning, ListeCreneaux, usePlanningImporte } from "@/components/planning-agenda";
import type { EtatAgenda } from "@/lib/agenda.functions";
import {
  CYCLE_MAX,
  estLundi,
  gardeSuivante,
  JOURS_COURTS,
  JOURS_LONGS,
  libelleSemaine,
  lundiDe,
  NOM_MAX,
  nomCourt,
  nomsEquipe,
  personneDuJour,
  peutAttribuerJour,
  planningAstreinte,
  relierPersonne,
  resumeAstreinte,
  semaineAstreinte,
  semainesModifiees,
  type Creneau,
  type Personne,
  type SemaineAstreinte,
} from "@/lib/agenda-regles";
import type { MembreAgenda } from "@/lib/agenda.server";
import type { PlanningAlobees, RendezVous } from "@/lib/alobees.server";
import { useStore } from "@/lib/store";
import { ajouterJours, aujourdhui, formatDate } from "@/lib/traite";

export type VueAgenda = "moi" | "equipe" | "astreintes";
export type ReglageAgenda = { vue?: VueAgenda; s?: string | null; tech?: string | null; de?: string | null };
type Donnees = Extract<EtatAgenda, { etat: "ok" }>;
type Planning = PlanningAlobees | null;

const SEMAINES_AFFICHEES = 14;
const PAS = 12;
const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "agenda" });
const jourMois = (iso: string) => formatDate(iso).replace(/ \d{4}$/, "");
const enumerer = (noms: string[]) => (noms.length <= 1 ? (noms[0] ?? "") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);

export function Agenda({ vue, semaine, tech, depuis, regler }: { vue: VueAgenda; /** Lundi de la semaine consultée. */ semaine: string; tech: string | null; /** Premier lundi du planning d'astreinte, null : la semaine dernière. */ depuis: string | null; regler: (r: ReglageAgenda) => void }) {
  const { etat, charge, erreur, recharger } = useAgenda();
  const onglet = (id: VueAgenda, label: string, Icone: typeof Users) => (
    <button
      type="button"
      role="tab"
      id={`onglet-${id}`}
      aria-selected={vue === id}
      aria-controls="contenu-agenda"
      onClick={() => regler({ vue: id })}
      className={"tap min-h-12 gap-1.5 px-1 text-base " + (vue === id ? "tap-primary" : "text-primary-text hover:bg-secondary")}
    >
      <Icone className="hidden size-5 shrink-0 sm:block" aria-hidden />
      {label}
    </button>
  );

  return (
    <Page>
      <h1 className="text-2xl font-bold lg:text-3xl">Agenda</h1>
      <p className="text-sm text-muted-foreground">Votre semaine, celle de l'équipe et le planning d'astreinte.</p>

      <div role="tablist" aria-label="Vues de l'agenda" className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-primary bg-card p-1.5">
        {onglet("moi", "Mon agenda", CalendarDays)}
        {onglet("equipe", "Équipe", Users)}
        {onglet("astreintes", "Astreintes", MoonStar)}
      </div>

      <div role="tabpanel" id="contenu-agenda" aria-labelledby={`onglet-${vue}`} className="mt-3 flex flex-col gap-3">
        {!charge && !erreur ? (
          <p className="text-muted-foreground">Chargement…</p>
        ) : !etat || etat.etat === "indisponible" ? (
          <div className="panel p-5 text-center" role="alert">
            <p className="text-lg">L'agenda n'a pas pu être chargé. Vérifiez le réseau.</p>
            <button type="button" className="tap tap-outline mt-3" onClick={recharger}>
              Réessayer
            </button>
          </div>
        ) : etat.etat === "base-absente" ? (
          <>
            <p className="panel p-5 text-lg" role="status">
              Le planning d'astreinte n'est pas encore activé dans la base.
              {etat.gestion && " Il s'affichera ici dès que le script SQL fourni aura été lancé dans Supabase."}
            </p>
            {vue !== "astreintes" && <AvisAlobees planning={etat.alobees ? { etat: "a-brancher" } : { etat: "non-configure" }} />}
          </>
        ) : (
          <>
            {!etat.ecriture && (
              <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
                <Lock className="size-5 shrink-0" aria-hidden />
                Mode Super-Admin : consultation seule.
              </p>
            )}
            {vue !== "astreintes" && etat.gestion && <ImportPlanning semaine={semaine} voirSemaine={(s) => regler({ s })} />}
            {vue === "moi" && <MonAgenda donnees={etat} semaine={semaine} regler={regler} />}
            {vue === "equipe" && <AgendaEquipe donnees={etat} semaine={semaine} tech={tech} regler={regler} />}
            {vue === "astreintes" && <PlanningAstreintes donnees={etat} depuis={depuis} regler={regler} />}
          </>
        )}
        {vue !== "astreintes" && <ApercuAgendaTantQuOnYEst />}
      </div>
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Éléments communs
// ---------------------------------------------------------------------------

function Bandeau({ actif, children }: { actif: boolean; children: ReactNode }) {
  return (
    <div role="status" className={"flex items-start gap-3 rounded-2xl border-2 px-4 py-3 " + (actif ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border bg-card")}>
      <MoonStar className="mt-0.5 size-6 shrink-0" aria-hidden />
      <div className="min-w-0 text-base leading-snug">{children}</div>
    </div>
  );
}

function NavSemaine({ semaine, regler }: { semaine: string; regler: (r: ReglageAgenda) => void }) {
  const courante = lundiDe(aujourdhui());
  const fleche = "tap tap-outline min-h-12 px-3";
  return (
    <div className="flex flex-col gap-2">
      <p className="text-center font-display text-xl font-bold" aria-live="polite">
        Semaine du {libelleSemaine(semaine)}
      </p>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
        <button type="button" className={fleche} aria-label="Semaine précédente" title="Semaine précédente" onClick={() => regler({ s: ajouterJours(semaine, -7) })}>
          <ChevronLeft className="size-6" aria-hidden />
          <span className="hidden sm:inline">Précédente</span>
        </button>
        <button type="button" className="tap tap-outline min-h-12 text-lg" disabled={semaine === courante} onClick={() => regler({ s: null })}>
          Aujourd'hui
        </button>
        <button type="button" className={fleche} aria-label="Semaine suivante" title="Semaine suivante" onClick={() => regler({ s: ajouterJours(semaine, 7) })}>
          <span className="hidden sm:inline">Suivante</span>
          <ChevronRight className="size-6" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Tant que le planning Alobees n'arrive pas : pourquoi, sans rien bloquer du reste de l'agenda. */
function AvisAlobees({ planning }: { planning: Planning }) {
  if (planning?.etat === "ok") return null;
  const [titre, texte] =
    planning === null
      ? ["Chargement du planning Alobees…", ""]
      : planning.etat === "non-configure"
        ? ["Connexion Alobees non configurée", "Les interventions planifiées s'afficheront ici dès que la clé Alobees sera enregistrée côté serveur."]
        : planning.etat === "a-brancher"
          ? ["Clé Alobees enregistrée", "La lecture du planning Alobees reste à brancher : les interventions planifiées n'apparaissent pas encore."]
          : ["Planning Alobees indisponible", "Alobees ne répond pas pour le moment. Le planning d'astreinte reste à jour."];
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border-2 border-dashed border-input bg-card px-4 py-3">
      <PlugZap className="mt-0.5 size-6 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="font-display text-lg font-bold leading-tight">{titre}</p>
        {texte && <p className="text-sm text-muted-foreground">{texte}</p>}
      </div>
    </div>
  );
}

const rendezVousDu = (planning: Planning, jour: string, techId: string): RendezVous[] =>
  planning?.etat === "ok" ? planning.rendezVous.filter((r) => r.techId === techId && r.debut.slice(0, 10) === jour).sort((a, b) => a.debut.localeCompare(b.debut)) : [];

function ListeRendezVous({ liste }: { liste: RendezVous[] }) {
  return (
    <ul className="mt-1.5 flex flex-col gap-1">
      {liste.map((r) => (
        <li key={r.id} className="rounded-lg bg-secondary px-2.5 py-1.5 text-sm text-secondary-foreground">
          <span className="font-bold">
            {r.debut.slice(11, 16)}
            {r.fin.slice(11, 16) && `–${r.fin.slice(11, 16)}`}
          </span>{" "}
          {r.titre}
          {r.lieu && <span className="block text-xs opacity-80">{r.lieu}</span>}
          <TantQuOnYEstRendezVous rendezVous={r} />
        </li>
      ))}
    </ul>
  );
}

const PASTILLE = "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ";

// ---------------------------------------------------------------------------
// Mon agenda
// ---------------------------------------------------------------------------

function MonAgenda({ donnees, semaine, regler }: { donnees: Donnees; semaine: string; regler: (r: ReglageAgenda) => void }) {
  const { profil } = useStore();
  const jour = aujourdhui();
  const resume = resumeAstreinte(profil.id, jour, donnees.creneaux, donnees.surcharges);
  const consultee = semaineAstreinte(semaine, donnees.creneaux, donnees.surcharges);
  const planning = usePlanningAlobees(semaine, donnees.alobees);
  const importe = usePlanningImporte(semaine);
  const moi = consultee.techs.findIndex((t) => t.id === profil.id) + 1;

  return (
    <>
      <Bandeau actif={resume.type === "cette-semaine"}>
        {resume.type === "cette-semaine" ? (
          <>
            <p className="font-display text-lg font-bold">
              Vous êtes d'astreinte cette semaine{resume.collegue ? ` avec ${resume.collegue.nom}` : ""}.
            </p>
            <p className="text-sm">
              Du {libelleSemaine(resume.semaine.lundi)}.
              {resume.collegue &&
                (resume.mesJours.length > 0
                  ? ` Vos jours de garde : ${enumerer(resume.mesJours.map((n) => (JOURS_LONGS[n] ?? "").toLowerCase()))}.`
                  : " Aucun jour de garde ne vous est encore attribué.")}
              {resume.collegue && resume.aDefinir > 0 && ` ${resume.aDefinir} jour${resume.aDefinir > 1 ? "s" : ""} à définir.`}
            </p>
          </>
        ) : resume.type === "prochaine" ? (
          <>
            <p className="font-display text-lg font-bold">Vous n'êtes pas d'astreinte cette semaine.</p>
            <p className="text-sm">
              Prochaine semaine d'astreinte : du {libelleSemaine(resume.semaine.lundi)}
              {resume.collegue ? `, avec ${resume.collegue.nom}` : ""}.
            </p>
          </>
        ) : (
          <p className="font-display text-lg font-bold">Vous n'êtes pas dans le roulement d'astreinte.</p>
        )}
      </Bandeau>

      <NavSemaine semaine={semaine} regler={regler} />
      <BandeauxSemaine bandeaux={importe.bandeaux} membres={donnees.membres} />
      {importe.enEchec && <p className="text-sm font-semibold" role="status">Planning importé non chargé. Vérifiez le réseau.</p>}
      {!(importe.present && planning?.etat === "non-configure") && <AvisAlobees planning={planning} />}

      <ol className="flex flex-col gap-2" aria-label={`Ma semaine du ${libelleSemaine(semaine)}`}>
        {JOURS_LONGS.map((nom, n) => {
          const date = ajouterJours(semaine, n);
          const garde = consultee.jours[n];
          const liste = rendezVousDu(planning, date, profil.id);
          const creneaux = importe.evenements.filter((c) => c.jour === date && c.technicienId === profil.id);
          return (
            <li key={date} className={"panel px-3 py-2.5 " + (date === jour ? "border-primary ring-2 ring-primary" : "")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="mr-auto font-display text-lg font-bold leading-tight">
                  {nom} <span className="font-normal text-muted-foreground">{jourMois(date)}</span>
                </p>
                {date === jour && <span className={PASTILLE + "bg-primary text-primary-foreground"}>Aujourd'hui</span>}
                {moi > 0 && garde === moi && (
                  <span className={PASTILLE + "bg-warning text-warning-foreground"}>
                    <MoonStar className="size-3.5" aria-hidden />
                    Astreinte
                  </span>
                )}
                {moi > 0 && consultee.binome && garde === null && <span className={PASTILLE + "border border-dashed border-input text-muted-foreground"}>Garde à définir</span>}
              </div>
              {creneaux.length > 0 && <ListeCreneaux liste={creneaux} />}
              {liste.length > 0 ? <ListeRendezVous liste={liste} /> : creneaux.length === 0 && (planning?.etat === "ok" || importe.present) && <p className="mt-1 text-sm text-muted-foreground">Aucune intervention planifiée.</p>}
            </li>
          );
        })}
      </ol>
    </>
  );
}

// ---------------------------------------------------------------------------
// Équipe
// ---------------------------------------------------------------------------

function AgendaEquipe({ donnees, semaine, tech, regler }: { donnees: Donnees; semaine: string; tech: string | null; regler: (r: ReglageAgenda) => void }) {
  const jour = aujourdhui();
  const consultee = semaineAstreinte(semaine, donnees.creneaux, donnees.surcharges);
  const planning = usePlanningAlobees(semaine, donnees.alobees);
  const importe = usePlanningImporte(semaine);
  const techniciens = donnees.membres.filter((m) => m.terrain);
  const affiches = techniciens.filter((m) => !tech || m.id === tech);
  // Nom du PDF non reconnu (ou compte désactivé) : montré à part, pour que rien ne disparaisse.
  const nonRattaches = tech ? [] : importe.evenements.filter((c) => !techniciens.some((m) => m.id === c.technicienId));

  return (
    <>
      <Bandeau actif={consultee.techs.length > 0}>
        {consultee.techs.length > 0 ? (
          <>
            <p className="text-sm">Astreinte du {libelleSemaine(semaine)}</p>
            <p className="font-display text-lg font-bold">
              {nomsEquipe(consultee.techs)}
              {consultee.remplacee && <span className="font-body text-sm font-normal"> · remplacement</span>}
            </p>
          </>
        ) : (
          <p className="font-display text-lg font-bold">Aucune astreinte réglée pour cette semaine.</p>
        )}
      </Bandeau>

      <NavSemaine semaine={semaine} regler={regler} />
      <BandeauxSemaine bandeaux={importe.bandeaux} membres={donnees.membres} />
      {importe.enEchec && <p className="text-sm font-semibold" role="status">Planning importé non chargé. Vérifiez le réseau.</p>}

      <label className="flex flex-col gap-1 text-sm font-semibold">
        Technicien
        <select className="field font-normal" value={tech && techniciens.some((m) => m.id === tech) ? tech : ""} onChange={(e) => regler({ tech: e.target.value || null })}>
          <option value="">Tous les techniciens</option>
          {techniciens.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nom}
            </option>
          ))}
        </select>
      </label>

      {!(importe.present && planning?.etat === "non-configure") && <AvisAlobees planning={planning} />}

      {affiches.length === 0 ? (
        <p className="panel p-5 text-center text-muted-foreground">Aucun technicien dans cette concession.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={`Planning de l'équipe, semaine du ${libelleSemaine(semaine)}`}>
          {affiches.map((m) => {
            const rang = consultee.techs.findIndex((t) => t.id === m.id) + 1;
            return (
              <li key={m.id} className="panel px-3 py-2.5">
                <p className="flex flex-wrap items-center gap-2 font-display text-lg font-bold leading-tight">
                  <span className="min-w-0 break-words">{m.nom}</span>
                  {rang > 0 && (
                    <span className={PASTILLE + "bg-warning text-warning-foreground"}>
                      <MoonStar className="size-3.5" aria-hidden />
                      Astreinte
                    </span>
                  )}
                </p>
                <ol className="mt-2 grid grid-cols-7 gap-1">
                  {JOURS_COURTS.map((court, n) => {
                    const date = ajouterJours(semaine, n);
                    const garde = rang > 0 ? consultee.jours[n] : undefined;
                    const nombre = rendezVousDu(planning, date, m.id).length + importe.evenements.filter((c) => c.jour === date && c.technicienId === m.id).length;
                    const planifie = planning?.etat === "ok" || importe.present;
                    const deGarde = garde === rang;
                    const aDefinir = rang > 0 && garde === null;
                    return (
                      <li
                        key={date}
                        aria-label={`${JOURS_LONGS[n]} ${jourMois(date)}${deGarde ? ", d'astreinte" : aDefinir ? ", garde à définir" : ""}${planifie ? `, ${nombre} intervention${nombre > 1 ? "s" : ""}` : ""}`}
                        className={
                          "flex min-h-16 flex-col items-center justify-center rounded-lg border-2 px-0.5 py-1 text-center leading-tight " +
                          (deGarde ? "border-warning bg-warning-soft text-warning-soft-foreground" : aDefinir ? "border-dashed border-warning bg-card" : "border-border bg-background") +
                          (date === jour ? " ring-2 ring-primary" : "")
                        }
                      >
                        <span className="text-xs font-semibold text-muted-foreground">{court}</span>
                        <span className="font-display text-lg font-bold">{Number(date.slice(8))}</span>
                        <span className="flex h-4 items-center text-xs font-bold" aria-hidden>
                          {deGarde ? <MoonStar className="size-3.5" /> : aDefinir ? "?" : planifie && nombre > 0 ? nombre : ""}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {JOURS_COURTS.map((court, n) => {
                  const date = ajouterJours(semaine, n);
                  const liste = rendezVousDu(planning, date, m.id);
                  const creneaux = importe.evenements.filter((c) => c.jour === date && c.technicienId === m.id);
                  return liste.length > 0 || creneaux.length > 0 ? (
                    <div key={court} className="mt-2">
                      <p className="text-sm font-bold">
                        {JOURS_LONGS[n]} {jourMois(date)}
                      </p>
                      {creneaux.length > 0 && <ListeCreneaux liste={creneaux} />}
                      {liste.length > 0 && <ListeRendezVous liste={liste} />}
                    </div>
                  ) : null;
                })}
              </li>
            );
          })}
        </ul>
      )}
      {nonRattaches.length > 0 && (
        <section className="panel px-3 py-2.5" aria-label="Créneaux sans technicien reconnu">
          <h2 className="font-display text-lg font-bold leading-tight">Créneaux sans technicien reconnu</h2>
          {JOURS_LONGS.map((nom, n) => {
            const date = ajouterJours(semaine, n);
            const creneaux = nonRattaches.filter((c) => c.jour === date);
            return creneaux.length > 0 ? (
              <div key={nom} className="mt-2">
                <p className="text-sm font-bold">
                  {nom} {jourMois(date)}
                </p>
                <ListeCreneaux liste={creneaux} avecNom />
              </div>
            ) : null;
          })}
        </section>
      )}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <MoonStar className="size-3.5" aria-hidden /> de garde ce jour-là
        </span>
        <span>? garde à définir entre les deux techniciens</span>
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// Astreintes
// ---------------------------------------------------------------------------

const COULEUR_GARDE = { 1: "border-primary bg-primary text-primary-foreground", 2: "border-action bg-action text-action-foreground" } as const;

function PlanningAstreintes({ donnees, depuis, regler }: { donnees: Donnees; depuis: string | null; regler: (r: ReglageAgenda) => void }) {
  const { profil } = useStore();
  const { attribuer, remplacer } = useAgenda();
  const [roulementOuvert, setRoulementOuvert] = useState(false);
  const [aRemplacer, setARemplacer] = useState<SemaineAstreinte | null>(null);
  const courante = lundiDe(aujourdhui());
  const debut = depuis ?? ajouterJours(courante, -7);
  const semaines = planningAstreinte(debut, SEMAINES_AFFICHEES, donnees.creneaux, donnees.surcharges);
  const cycle = [...donnees.creneaux].sort((a, b) => a.ordre - b.ordre);
  const secondaire = "tap tap-outline min-h-12 px-3 text-base";

  return (
    <>
      <CarteTransfert />
      <CarteRelais />
      <section aria-label="Roulement" className="panel flex flex-col gap-2 p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <h2 className="text-xl font-bold">Roulement{cycle.length > 0 && ` sur ${cycle.length} semaine${cycle.length > 1 ? "s" : ""}`}</h2>
          {donnees.gestion && (
            <button type="button" className="tap-sm tap-outline" onClick={() => setRoulementOuvert(true)}>
              <Pencil className="size-4" aria-hidden />
              {cycle.length > 0 ? "Modifier" : "Créer"}
            </button>
          )}
        </div>
        {cycle.length === 0 ? (
          <p className="text-muted-foreground">Aucun roulement d'astreinte n'est réglé{donnees.gestion ? "." : " : un administrateur ou le secrétariat peut le créer."}</p>
        ) : (
          <ol className="grid gap-x-4 gap-y-0.5 text-sm sm:grid-cols-2">
            {cycle.map((c, n) => (
              <li key={c.ordre} className="break-words">
                <span className="font-bold">Semaine {n + 1} :</span> {nomsEquipe(c.techs)}
              </li>
            ))}
          </ol>
        )}
        {cycle[0] && <p className="text-xs text-muted-foreground">La semaine 1 démarre le lundi {formatDate(cycle[0].reference)}, puis le cycle se répète.</p>}
      </section>

      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-2">
        <button type="button" className={secondaire} aria-label="Semaines précédentes" title="Semaines précédentes" onClick={() => regler({ de: ajouterJours(debut, -7 * PAS) })}>
          <ChevronLeft className="size-6" aria-hidden />
          <span className="hidden sm:inline">Avant</span>
        </button>
        <button type="button" className={secondaire} disabled={depuis === null} onClick={() => regler({ de: null })}>
          Aujourd'hui
        </button>
        <button type="button" className={secondaire} aria-label="Semaines suivantes" title="Semaines suivantes" onClick={() => regler({ de: ajouterJours(debut, 7 * PAS) })}>
          <span className="hidden sm:inline">Plus loin</span>
          <ChevronRight className="size-6" aria-hidden />
        </button>
      </div>

      <ol className="flex flex-col gap-2" aria-label="Semaines d'astreinte">
        {semaines.map((s) => {
          const enCours = s.lundi === courante;
          const peut = donnees.ecriture && peutAttribuerJour(s, profil.id, donnees.gestion);
          const [un, deux] = s.techs;
          return (
            <li key={s.lundi} aria-current={enCours ? "date" : undefined} className={"panel flex flex-col gap-2 px-3 py-2.5 " + (enCours ? "border-primary ring-2 ring-primary" : s.lundi < courante ? "opacity-75" : "")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="mr-auto text-sm font-semibold text-muted-foreground">{libelleSemaine(s.lundi)}</p>
                {enCours && <span className={PASTILLE + "bg-primary text-primary-foreground"}>Cette semaine</span>}
                {s.remplacee && (
                  <span className={PASTILLE + "bg-warning text-warning-foreground"}>
                    <Repeat className="size-3.5" aria-hidden />
                    Remplacement
                  </span>
                )}
                {s.binome && <span className={PASTILLE + "bg-secondary text-secondary-foreground"}>Binôme</span>}
              </div>
              <p className="break-words font-display text-xl font-bold leading-tight">{s.techs.length > 0 ? nomsEquipe(s.techs) : <span className="font-normal text-muted-foreground">Personne</span>}</p>

              {s.binome && un && deux && (
                <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" role="group" aria-label={`Garde jour par jour, semaine du ${libelleSemaine(s.lundi)}`}>
                  {JOURS_COURTS.map((court, n) => {
                    const garde = s.jours[n] ?? null;
                    const qui = personneDuJour(s, n);
                    return (
                      <button
                        key={court}
                        type="button"
                        disabled={!peut}
                        onClick={() => void attribuer(s.lundi, n, gardeSuivante(garde)).catch(signaler)}
                        aria-label={`${JOURS_LONGS[n]} ${jourMois(ajouterJours(s.lundi, n))} : ${qui ? qui.nom : "à définir"}${peut ? ". Appuyer pour changer" : ""}`}
                        className={
                          "flex min-h-14 min-w-0 flex-col items-center justify-center rounded-lg border-2 px-1 py-1 leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default " +
                          (garde ? COULEUR_GARDE[garde] : "border-dashed border-input bg-card text-muted-foreground")
                        }
                      >
                        <span className="text-xs font-semibold opacity-90">
                          {court} {Number(ajouterJours(s.lundi, n).slice(8))}
                        </span>
                        <span className="w-full truncate text-center text-sm font-bold">{qui ? nomCourt(qui, qui === un ? deux : un) : "À définir"}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {s.binome && <p className="text-xs text-muted-foreground">{peut ? "Appuyez sur un jour pour passer d'un technicien à l'autre, puis à « À définir »." : "Les jours de garde se règlent entre les deux techniciens de la semaine."}</p>}

              {donnees.gestion && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="tap-sm tap-outline" onClick={() => setARemplacer(s)}>
                    <Repeat className="size-4" aria-hidden />
                    Remplacer l'équipe
                  </button>
                  {s.remplacee && (
                    <button type="button" className="tap-sm tap-outline" onClick={() => void remplacer(s.lundi, null).then(() => void toast.success("Retour au roulement pour cette semaine.", { id: "agenda" }), signaler)}>
                      <Undo2 className="size-4" aria-hidden />
                      Revenir au roulement
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {roulementOuvert && <DialogueRoulement donnees={donnees} fermer={() => setRoulementOuvert(false)} />}
      {aRemplacer && <DialogueRemplacement semaine={aRemplacer} membres={donnees.membres} fermer={() => setARemplacer(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Réglages (administrateurs et secrétariat)
// ---------------------------------------------------------------------------

const LIBRE = "__libre";

/** Un compte de la concession, ou un nom libre tant que le compte n'existe pas. */
function ChoixPersonne({ label, valeur, onChange, membres, facultatif = false }: { label: string; valeur: Personne | null; onChange: (p: Personne | null) => void; membres: MembreAgenda[]; facultatif?: boolean }) {
  const connu = valeur?.id ? membres.some((m) => m.id === valeur.id) : false;
  const [libre, setLibre] = useState(valeur !== null && !connu);
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {label}
        <select
          className="field font-normal"
          value={libre ? LIBRE : connu ? (valeur?.id ?? "") : ""}
          onChange={(e) => {
            const v = e.target.value;
            setLibre(v === LIBRE);
            const membre = membres.find((m) => m.id === v);
            onChange(v === LIBRE ? { id: null, nom: "" } : membre ? { id: membre.id, nom: membre.nom } : null);
          }}
        >
          <option value="">{facultatif ? "Personne (seul cette semaine)" : "Choisir…"}</option>
          {membres.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nom}
            </option>
          ))}
          <option value={LIBRE}>Autre (nom libre)…</option>
        </select>
      </label>
      {libre && <input className="field font-normal" aria-label={`${label} : nom`} placeholder="Nom et prénom" maxLength={NOM_MAX} value={valeur?.nom ?? ""} onChange={(e) => onChange({ id: null, nom: e.target.value })} />}
    </div>
  );
}

type Paire = [Personne | null, Personne | null];
const equipeDe = ([un, deux]: Paire): Personne[] | null => {
  const propre = (p: Personne | null) => (p && p.nom.trim() ? { id: p.id, nom: p.nom.trim() } : null);
  const a = propre(un);
  const b = propre(deux);
  if (!a) return null;
  return b ? [a, b] : [a];
};

function DialogueRemplacement({ semaine, membres, fermer }: { semaine: SemaineAstreinte; membres: MembreAgenda[]; fermer: () => void }) {
  const { remplacer } = useAgenda();
  const [paire, setPaire] = useState<Paire>([semaine.techs[0] ?? null, semaine.techs[1] ?? null]);
  const [envoi, setEnvoi] = useState(false);
  const equipe = equipeDe(paire);
  const valider = async () => {
    if (!equipe) return;
    setEnvoi(true);
    try {
      await remplacer(semaine.lundi, equipe);
      toast.success("Équipe de la semaine remplacée.", { id: "agenda" });
      fermer();
    } catch (e) {
      signaler(e);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Remplacer l'équipe</DialogTitle>
          <DialogDescription>
            Semaine du {libelleSemaine(semaine.lundi)} uniquement (échange ou congés) : le reste du roulement ne bouge pas. Les jours de garde de cette semaine repassent sur « À définir ».
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <ChoixPersonne label="Technicien 1" valeur={paire[0]} onChange={(p) => setPaire([p, paire[1]])} membres={membres} />
          <ChoixPersonne label="Technicien 2 (binôme)" valeur={paire[1]} onChange={(p) => setPaire([paire[0], p])} membres={membres} facultatif />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="tap tap-outline" onClick={fermer}>
              Annuler
            </button>
            <button type="button" className="tap tap-primary" disabled={!equipe || envoi} onClick={() => void valider()}>
              {envoi ? "Envoi…" : "Enregistrer"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DialogueRoulement({ donnees, fermer }: { donnees: Donnees; fermer: () => void }) {
  const { definir } = useAgenda();
  const cycle = [...donnees.creneaux].sort((a, b) => a.ordre - b.ordre);
  const [reference, setReference] = useState(cycle[0]?.reference ?? lundiDe(aujourdhui()));
  const [paires, setPaires] = useState<Paire[]>(cycle.length > 0 ? cycle.map((c): Paire => [c.techs[0] ?? null, c.techs[1] ?? null]) : [[null, null]]);
  const [envoi, setEnvoi] = useState(false);
  const equipes = paires.map(equipeDe);
  const complet = equipes.every((e): e is Personne[] => e !== null);
  const lundiValide = estLundi(reference);
  const changer = (n: number, paire: Paire) => setPaires(paires.map((p, i) => (i === n ? paire : p)));
  // Aperçu avant d'enregistrer : les gardes des 6 prochains mois, et celles déjà réglées jour par jour, qui changeraient.
  const [apercu, setApercu] = useState(false);
  const [mode, setMode] = useState<"partir" | "partout">("partir");
  const [aPartirDe, setAPartirDe] = useState(ajouterJours(lundiDe(aujourdhui()), 7));
  const nouveaux: Creneau[] = complet ? equipes.map((techs, n) => ({ ordre: n + 1, reference, techs: techs.map((t) => relierPersonne(t, donnees.membres)) })) : [];
  const toutes = apercu ? semainesModifiees(donnees.creneaux, nouveaux, donnees.surcharges, aujourdhui(), 26) : [];
  const concernees = mode === "partout" ? toutes : toutes.filter((s) => s.lundi >= aPartirDe && s.joursRegles === 0);
  const enregistrer = async (depuis: string | null) => {
    if (!complet || !lundiValide) return;
    setEnvoi(true);
    try {
      await definir(reference, equipes, depuis);
      toast.success("Roulement d'astreinte enregistré.", { id: "agenda" });
      fermer();
    } catch (e) {
      signaler(e);
    } finally {
      setEnvoi(false);
    }
  };
  const valider = () => {
    if (!complet || !lundiValide) return;
    // Premier roulement : rien n'est encore planifié.
    if (donnees.creneaux.length === 0) return void enregistrer(null);
    const futures = semainesModifiees(
      donnees.creneaux,
      equipes.map((techs, n) => ({ ordre: n + 1, reference, techs: techs.map((t) => relierPersonne(t, donnees.membres)) })),
      donnees.surcharges,
      aujourdhui(),
      26,
    );
    // Aucune garde à venir ne change : l'historique est tout de même conservé.
    if (futures.length === 0) return void enregistrer(lundiDe(aujourdhui()));
    setApercu(true);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Roulement d'astreinte</DialogTitle>
          <DialogDescription>Les semaines s'enchaînent dans cet ordre à partir du lundi de référence, puis le cycle recommence. Un ou deux techniciens par semaine.</DialogDescription>
        </DialogHeader>
        {apercu ? (
          <div className="flex flex-col gap-3">
            <p className="font-semibold" role="alert">
              Ce nouveau roulement change des gardes déjà planifiées. Choisissez à partir de quand l'appliquer.
            </p>
            <label className="flex min-h-12 items-start gap-3">
              <input type="radio" className="bigcheck shrink-0" name="application" checked={mode === "partir"} onChange={() => setMode("partir")} />
              <span>
                <span className="font-semibold">À partir d'une date</span>
                <span className="block text-sm text-muted-foreground">Les semaines d'avant et les jours de garde déjà réglés ne bougent pas.</span>
              </span>
            </label>
            {mode === "partir" && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                Appliquer à partir du lundi
                <input type="date" className="field font-normal" value={aPartirDe} min={lundiDe(aujourdhui())} max={ajouterJours(aujourdhui(), 700)} onChange={(e) => e.target.value && setAPartirDe(lundiDe(e.target.value))} />
              </label>
            )}
            <label className="flex min-h-12 items-start gap-3">
              <input type="radio" className="bigcheck shrink-0" name="application" checked={mode === "partout"} onChange={() => setMode("partout")} />
              <span>
                <span className="font-semibold">À toutes les semaines</span>
                <span className="block text-sm text-muted-foreground">Semaines passées et jours de garde déjà réglés compris : ils passent aux nouveaux noms.</span>
              </span>
            </label>
            <section className="rounded-xl border-2 border-border bg-background p-3" aria-label="Gardes modifiées">
              <p className="font-display text-lg font-bold">{concernees.length === 0 ? "Aucune garde modifiée sur les 6 prochains mois" : `${concernees.length} semaine${concernees.length > 1 ? "s" : ""} modifiée${concernees.length > 1 ? "s" : ""}`}</p>
              <ul className="mt-1 flex max-h-60 flex-col gap-2 overflow-y-auto">
                {concernees.map((s) => (
                  <li key={s.lundi} className="text-sm">
                    <span className="font-semibold">Semaine du {libelleSemaine(s.lundi)}</span>
                    <span className="block">
                      {nomsEquipe(s.avant)} → {nomsEquipe(s.apres)}
                    </span>
                    {s.joursRegles > 0 && <span className="block font-semibold text-destructive-text">{s.joursRegles} jour{s.joursRegles > 1 ? "s" : ""} de garde déjà réglé{s.joursRegles > 1 ? "s" : ""}</span>}
                  </li>
                ))}
              </ul>
            </section>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="tap tap-outline" disabled={envoi} onClick={() => setApercu(false)}>
                Retour
              </button>
              <button type="button" className="tap tap-primary" disabled={envoi} onClick={() => void enregistrer(mode === "partir" ? aPartirDe : null)}>
                {envoi ? "Envoi…" : "Confirmer"}
              </button>
            </div>
          </div>
        ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Lundi de référence (début de la semaine 1)
            <input type="date" className="field font-normal" value={reference} onChange={(e) => setReference(e.target.value)} aria-invalid={!lundiValide} />
          </label>
          {!lundiValide && (
            <p className="text-sm font-semibold text-destructive-text" role="alert">
              Choisissez un lundi.
            </p>
          )}
          <ol className="flex flex-col gap-3">
            {paires.map((paire, n) => (
              // L'ordre fait le créneau : pas d'identifiant propre tant que la liste n'est pas enregistrée.
              <li key={`${n}-${paires.length}`} className="flex flex-col gap-2 rounded-xl border-2 border-border bg-background p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <p className="font-display text-lg font-bold">Semaine {n + 1}</p>
                  <button type="button" className="flex size-11 items-center justify-center rounded-lg text-destructive-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-35" aria-label={`Retirer la semaine ${n + 1}`} title="Retirer" disabled={paires.length === 1} onClick={() => setPaires(paires.filter((_, i) => i !== n))}>
                    <Trash2 className="size-5" aria-hidden />
                  </button>
                </div>
                <ChoixPersonne label="Technicien 1" valeur={paire[0]} onChange={(p) => changer(n, [p, paire[1]])} membres={donnees.membres} />
                <ChoixPersonne label="Technicien 2 (binôme)" valeur={paire[1]} onChange={(p) => changer(n, [paire[0], p])} membres={donnees.membres} facultatif />
              </li>
            ))}
          </ol>
          <button type="button" className="tap tap-outline" disabled={paires.length >= CYCLE_MAX} onClick={() => setPaires([...paires, [null, null]])}>
            <Plus className="size-5" aria-hidden />
            Ajouter une semaine au cycle
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="tap tap-outline" onClick={fermer}>
              Annuler
            </button>
            <button type="button" className="tap tap-primary" disabled={!complet || !lundiValide || envoi} onClick={valider}>
              {envoi ? "Envoi…" : "Enregistrer"}
            </button>
          </div>
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
