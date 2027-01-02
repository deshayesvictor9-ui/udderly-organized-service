// Onglet « Astreinte » de l'Agenda : qui est de garde maintenant, puis trois sections repliables
// (planning des tours, feuille d'heures, relais téléphonique).
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, Clock, MoonStar, Pencil, PhoneForwarded, Plus, Repeat, Trash2, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FeuilleAstreinte, type ReglageFeuille } from "@/components/feuille-astreinte";
import { CarteRelais, CarteTransfert, useAlerteRelais } from "@/components/relais-astreinte";
import type { DonneesAgenda } from "@/components/agenda-semaine";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAgenda } from "@/lib/agenda";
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
  semaineAstreinte,
  semainesModifiees,
  type Creneau,
  type Personne,
  type SemaineAstreinte,
} from "@/lib/agenda-regles";
import type { MembreAgenda } from "@/lib/agenda.server";
import { useStore } from "@/lib/store";
import { ajouterJours, aujourdhui, formatDate } from "@/lib/traite";

const SEMAINES_AFFICHEES = 14;
const PAS = 12;
const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "agenda" });
const jourMois = (iso: string) => formatDate(iso).replace(/ \d{4}$/, "");
const PASTILLE = "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ";

/** Section repliable : son contenu n'est monté qu'à l'ouverture, pour une page courte. */
function Section({ titre, icone, resume, children }: { titre: string; icone: ReactNode; resume?: ReactNode; children: ReactNode }) {
  const [ouverte, setOuverte] = useState(false);
  return (
    <div className="panel">
      <h2>
        <button type="button" aria-expanded={ouverte} onClick={() => setOuverte(!ouverte)} className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-[inherit] px-3 text-left focus-visible:outline-3 focus-visible:outline-ring">
          <span className="text-primary-text">{icone}</span>
          <span className="min-w-0">
            <span className="block font-display text-lg font-bold leading-tight">{titre}</span>
            {resume && <span className="block truncate text-sm text-muted-foreground">{resume}</span>}
          </span>
          <ChevronDown className={"size-5 shrink-0 transition-transform " + (ouverte ? "rotate-180" : "")} aria-hidden />
        </button>
      </h2>
      {ouverte && <div className="flex flex-col gap-3 border-t border-border p-3">{children}</div>}
    </div>
  );
}

export function OngletAstreinte({ donnees, semaine, depuis, regler }: { donnees: DonneesAgenda; semaine: string; depuis: string | null; regler: (r: { de: string | null }) => void }) {
  const alerte = useAlerteRelais();
  const [feuille, setFeuille] = useState<ReglageFeuille>({});
  const consultee = semaineAstreinte(semaine, donnees.creneaux, donnees.surcharges);
  const cetteSemaine = semaine === lundiDe(aujourdhui());
  const duJour = cetteSemaine ? personneDuJour(consultee, (new Date(`${aujourdhui()}T12:00:00Z`).getUTCDay() + 6) % 7) : null;
  const equipe = (
    <div>
      <p className="font-semibold">
        {cetteSemaine ? "Cette semaine" : `Semaine du ${libelleSemaine(semaine)}`} : <span className="font-bold">{consultee.techs.length > 0 ? nomsEquipe(consultee.techs) : "personne"}</span>
        {consultee.remplacee && <span className="font-normal text-muted-foreground"> · remplacement</span>}
      </p>
      {consultee.binome && cetteSemaine && <p className="text-sm text-muted-foreground">De garde aujourd'hui : {duJour?.nom ?? "à définir"}</p>}
    </div>
  );
  return (
    <>
      <CarteTransfert
        titre="Astreinte en cours"
        entete={equipe}
        secours={
          <section aria-label="Astreinte en cours" className="panel flex flex-col gap-1 border-2 border-primary p-3">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <MoonStar className="size-5 shrink-0" aria-hidden />
              Astreinte en cours
            </h2>
            {equipe}
          </section>
        }
      />
      <Section titre="Planning des tours" icone={<CalendarRange className="size-5" aria-hidden />} resume="Roulement, remplacements et gardes jour par jour">
        <PlanningTours donnees={donnees} depuis={depuis} regler={regler} />
      </Section>
      <Section titre="Feuille d'heures" icone={<Clock className="size-5" aria-hidden />} resume="Vos heures d'astreinte, PDF et envoi">
        <FeuilleAstreinte recherche={feuille} regler={setFeuille} integree />
      </Section>
      <Section
        titre="Relais téléphonique"
        icone={<PhoneForwarded className="size-5" aria-hidden />}
        resume={alerte ? <span className="font-bold text-destructive-text">Alerte : à vérifier</span> : "État, test, journal et réglage"}
      >
        <CarteRelais integree />
      </Section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Planning des tours
// ---------------------------------------------------------------------------

const COULEUR_GARDE = { 1: "border-primary bg-primary text-primary-foreground", 2: "border-action bg-action text-action-foreground" } as const;

function PlanningTours({ donnees, depuis, regler }: { donnees: DonneesAgenda; depuis: string | null; regler: (r: { de: string | null }) => void }) {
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

function DialogueRoulement({ donnees, fermer }: { donnees: DonneesAgenda; fermer: () => void }) {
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
