import { ChampHeure } from "@/components/champ-heure";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, FileDown, Mail, Pencil, Plus, Trash2 } from "lucide-react";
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
import { useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import {
  ajouterJours,
  aujourdhui,
  dureeHoraire,
  formatDateCourte,
  formatDuree,
  LIBELLE_PERIODE,
  lienMailAstreinte,
  lignesAstreinte,
  lignesSaisieAstreinte,
  minutesDeHeure,
  reconnaitreHeure,
  nomJour,
  PERIODES_ASTREINTE,
  segmentsAstreinte,
  semaineDe,
  totauxAstreinte,
  type LigneAstreinte,
  type PeriodeAstreinte,
} from "@/lib/traite";

const DESCRIPTION = "Feuille d'astreinte par technicien : heures hors 8h–17h et week-end, totaux, PDF et envoi au secrétariat.";
const estDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const Route = createFileRoute("/_authenticated/astreinte")({
  validateSearch: (s: Record<string, unknown>): { du?: string; au?: string; tech?: string } => ({
    ...(estDate(s["du"]) ? { du: s["du"] } : {}),
    ...(estDate(s["au"]) ? { au: s["au"] } : {}),
    ...(typeof s["tech"] === "string" && s["tech"] ? { tech: s["tech"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Feuille d'astreinte — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Feuille d'astreinte — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FeuilleAstreinte,
});

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
/** Type d'une journée sans horaires : week-end et jours fériés, comme pour une intervention. */
const periodeDe = (date: string): PeriodeAstreinte => segmentsAstreinte(date, null, null, 0)[0]?.periode ?? "semaine_hors_horaires";

type Saisie = { date: string; debut: string; fin: string; ferme: string; motif: string; periode: PeriodeAstreinte; minutes: string };

/** Saisie d'une ligne : ajout manuel (appel téléphonique, complément d'horaires) ou correction d'une ligne existante. */
function EditeurLigne({ ligne, dateParDefaut, techId, technicien, onFerme }: { ligne?: LigneAstreinte; dateParDefaut: string; techId: string; technicien: string; onFerme: () => void }) {
  const { enregistrerAstreinte, fermes } = useStore();
  const [s, setS] = useState<Saisie>({
    date: ligne?.date ?? dateParDefaut,
    debut: ligne?.debut ?? "",
    fin: ligne?.fin ?? "",
    ferme: ligne?.ferme ?? "",
    motif: ligne?.motif ?? "",
    periode: ligne?.periode ?? periodeDe(dateParDefaut),
    minutes: ligne && !(ligne.debut && ligne.fin) ? String(ligne.minutes) : "",
  });
  const [enCours, setEnCours] = useState(false);
  // Heures tapées au clavier : « 1830 » ou « 8h30 » valent 18:30 et 08:30.
  const debut = reconnaitreHeure(s.debut) ?? "";
  const fin = reconnaitreHeure(s.fin) ?? "";
  const calculee = dureeHoraire(debut, fin);
  // Une seule des deux heures, ou une heure impossible : rien n'est enregistré.
  const horairesIncomplets = (debut !== "") !== (fin !== "") || (s.debut.trim() !== "" && !debut) || (s.fin.trim() !== "" && !fin);
  const liste = `fermes-astreinte-${ligne?.id ?? "nouvelle"}`;
  const saisie = { techId, technicien, date: s.date, debut, fin, ferme: s.ferme, motif: s.motif, periode: s.periode, minutes: calculee ?? (Number(s.minutes) || 0) };
  // Horaires nouveaux ou changés : mêmes portions que pour une intervention. Sinon la ligne est gardée telle quelle.
  const automatique = calculee !== null && (!ligne || s.date !== ligne.date || debut !== ligne.debut || fin !== ligne.fin);
  const portions = automatique ? lignesSaisieAstreinte(saisie) : [saisie];

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!s.date || horairesIncomplets) return;
    setEnCours(true);
    try {
      const [premiere = saisie, ...suite] = portions;
      await enregistrerAstreinte(
        { ...premiere, ...(ligne ? { id: ligne.id } : {}) },
        suite.map((portion) => ({ ...portion, interventionId: ligne?.interventionId ?? null })),
      );
      toast.success(suite.length > 0 ? `${portions.length} lignes enregistrées` : ligne ? "Ligne modifiée" : "Ligne ajoutée");
      onFerme();
    } catch {
      toast.error("Enregistrement impossible. Vérifiez le réseau et réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={valider} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={ETIQUETTE}>
          Date
          <input
            type="date"
            className="field font-normal"
            value={s.date}
            // Le type suit le jour choisi ; il reste modifiable juste en dessous.
            onChange={(e) => setS((p) => ({ ...p, date: e.target.value, periode: e.target.value ? periodeDe(e.target.value) : "semaine_hors_horaires" }))}
            required
          />
        </label>
        <label className={ETIQUETTE}>
          Heure début
          <ChampHeure className="field font-normal" value={s.debut} onChange={(h) => setS((p) => ({ ...p, debut: h }))} />
        </label>
        <label className={ETIQUETTE}>
          Heure fin
          <ChampHeure className="field font-normal" value={s.fin} onChange={(h) => setS((p) => ({ ...p, fin: h }))} />
        </label>
      </div>
      {automatique ? (
        <div className="font-semibold" role="status">
          <p>
            Compté : {formatDuree(portions.reduce((n, p) => n + p.minutes, 0))}
            {(minutesDeHeure(fin) ?? 0) < (minutesDeHeure(debut) ?? 0) && " (fin après minuit)"}
          </p>
          <ul className="font-normal">
            {portions.map((p) => (
              <li key={`${p.date}-${p.debut}`}>
                {nomJour(p.date)} {formatDateCourte(p.date)} · {p.debut} → {p.fin} · {LIBELLE_PERIODE[p.periode]}
              </li>
            ))}
          </ul>
        </div>
      ) : calculee !== null ? (
        <p className="font-semibold" role="status">
          Durée : {formatDuree(calculee)}
          {(minutesDeHeure(fin) ?? 0) < (minutesDeHeure(debut) ?? 0) && " (fin après minuit)"}
        </p>
      ) : (
        <label className={ETIQUETTE}>
          <span>
            Durée en minutes <span className="font-normal text-muted-foreground">(sans horaires)</span>
          </span>
          <input type="number" inputMode="numeric" min={0} max={2880} className="field font-normal" value={s.minutes} onChange={(e) => setS((p) => ({ ...p, minutes: e.target.value }))} placeholder="0" />
        </label>
      )}
      {horairesIncomplets && (
        <p role="alert" className="font-semibold text-destructive-text">
          Indiquez l'heure de début et l'heure de fin, ou aucune des deux.
        </p>
      )}
      <label className={ETIQUETTE}>
        Ferme / Client
        <input className="field font-normal" list={liste} value={s.ferme} onChange={(e) => setS((p) => ({ ...p, ferme: e.target.value }))} maxLength={200} autoComplete="off" />
        <datalist id={liste}>
          {fermes.map((f) => (
            <option key={f.id} value={f.nom} />
          ))}
        </datalist>
      </label>
      <label className={ETIQUETTE}>
        Motif
        <input className="field font-normal" value={s.motif} onChange={(e) => setS((p) => ({ ...p, motif: e.target.value }))} maxLength={500} placeholder="Ex: appel téléphonique, alarme lavage…" />
      </label>
      {!automatique && <label className={ETIQUETTE}>
        Type
        <select className="field font-normal" value={s.periode} onChange={(e) => setS((p) => ({ ...p, periode: e.target.value === "weekend" ? "weekend" : "semaine_hors_horaires" }))}>
          {PERIODES_ASTREINTE.map((p) => (
            <option key={p} value={p}>
              {p === "weekend" ? "Week-end (Sam / Dim)" : "Semaine (hors 8h–17h)"}
            </option>
          ))}
        </select>
      </label>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="tap tap-outline w-full" onClick={onFerme}>
          Annuler
        </button>
        <button type="submit" className="tap tap-action w-full" disabled={enCours || horairesIncomplets}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

function Total({ titre, minutes, fort }: { titre: string; minutes: number; fort?: boolean }) {
  return (
    <div className={"rounded-xl p-4 shadow-card " + (fort ? "bg-primary text-primary-foreground" : "panel")}>
      <p className={"text-sm font-semibold " + (fort ? "text-primary-foreground/85" : "text-muted-foreground")}>{titre}</p>
      <p className="mt-1 font-display text-4xl font-bold leading-none">{formatDuree(minutes)}</p>
    </div>
  );
}

function FeuilleAstreinte() {
  const { profil, astreintes, astreintesChargees, equipe, concession, logoUrl, supprimerAstreinte, marquerAstreintesEnvoyees } = useStore();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const [ajout, setAjout] = useState(false);
  const [enEdition, setEnEdition] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState<LigneAstreinte | null>(null);
  const [pdf, setPdf] = useState(false);
  // Lignes en attente de la réponse « Le mail est-il bien parti ? ».
  const [aConfirmer, setAConfirmer] = useState<string[] | null>(null);

  const semaine = semaineDe(aujourdhui());
  const debut = s.du ?? semaine.debut;
  const finVoulue = s.au ?? (s.du ? ajouterJours(debut, 6) : semaine.fin);
  const fin = finVoulue < debut ? debut : finVoulue;
  const jours = Math.round((Date.parse(fin) - Date.parse(debut)) / 86_400_000) + 1;

  // Un technicien ne voit que sa feuille ; l'admin et le secrétariat choisissent le technicien.
  const gestion = profil.role === "admin" || profil.role === "secretaire";
  const techId = gestion && s.tech && equipe.some((m) => m.id === s.tech) ? s.tech : profil.id;
  const technicien = equipe.find((m) => m.id === techId)?.nomComplet ?? profil.nomComplet;
  const modifiable = techId === profil.id || profil.role === "admin";

  const lignes = lignesAstreinte(astreintes, techId, debut, fin);
  const totaux = totauxAstreinte(lignes);
  const donnees = { technicien, debut, fin, lignes };
  const aller = (patch: { du?: string; au?: string; tech?: string }) => {
    const n = { du: debut, au: fin, tech: techId, ...patch };
    const courante = n.du === semaine.debut && n.au === semaine.fin;
    void navigate({ to: ".", search: { ...(courante ? {} : { du: n.du, au: n.au }), ...(n.tech !== profil.id ? { tech: n.tech } : {}) }, replace: true });
  };
  const dateParDefaut = aujourdhui() >= debut && aujourdhui() <= fin ? aujourdhui() : debut;

  async function telecharger() {
    setPdf(true);
    try {
      const { genererAstreintePdf, nomFichierAstreinte } = await import("@/lib/astreinte-pdf");
      const d = { ...donnees, concession: concession.nom, adresse: concession.adresse, telephone: concession.telephone, ...(logoUrl ? { logo: logoUrl } : {}) };
      await remettreFichier(genererAstreintePdf(d), nomFichierAstreinte(d));
    } catch {
      toast.error("Le PDF n'a pas pu être créé. Réessayez.");
    } finally {
      setPdf(false);
    }
  }

  // Ouvrir la messagerie ne prouve rien : le statut « Envoyée » attend une confirmation.
  function envoyer() {
    const ids = lignes.filter((l) => !l.envoyee).map((l) => l.id);
    if (ids.length > 0) setAConfirmer(ids);
  }

  return (
    <Page className="max-w-4xl">
      <h1 className="text-4xl font-bold leading-tight">Feuille d'astreinte</h1>
      <p className="mt-1 text-lg text-muted-foreground">Heures normales : lundi au vendredi, 8h–17h. Tout le reste est de l'astreinte.</p>

      <section className="panel mt-4 flex flex-col gap-4 p-4" aria-label="Période">
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <button type="button" className="tap tap-outline aspect-square px-0" aria-label="Période précédente" onClick={() => aller({ du: ajouterJours(debut, -jours), au: ajouterJours(fin, -jours) })}>
            <ChevronLeft className="size-7" aria-hidden />
          </button>
          <p className="text-center font-display text-xl font-bold leading-tight" aria-live="polite">
            Du {formatDateCourte(debut)} au {formatDateCourte(fin)}
          </p>
          <button type="button" className="tap tap-outline aspect-square px-0" aria-label="Période suivante" onClick={() => aller({ du: ajouterJours(debut, jours), au: ajouterJours(fin, jours) })}>
            <ChevronRight className="size-7" aria-hidden />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={ETIQUETTE}>
            Date début
            <input type="date" className="field font-normal" value={debut} max={fin} onChange={(e) => e.target.value && aller({ du: e.target.value })} />
          </label>
          <label className={ETIQUETTE}>
            Date fin
            <input type="date" className="field font-normal" value={fin} min={debut} onChange={(e) => e.target.value && aller({ au: e.target.value })} />
          </label>
        </div>
        {(debut !== semaine.debut || fin !== semaine.fin) && (
          <button type="button" className="self-start py-2 text-primary-text underline underline-offset-4" onClick={() => aller({ du: semaine.debut, au: semaine.fin })}>
            Revenir à la semaine en cours
          </button>
        )}
        {gestion && (
          <label className={ETIQUETTE}>
            Technicien
            <select className="field font-normal" value={techId} onChange={(e) => aller({ tech: e.target.value })}>
              {(equipe.length > 0 ? equipe : [{ id: profil.id, nomComplet: profil.nomComplet }]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nomComplet}
                  {m.id === profil.id ? " (moi)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Total titre="Total Semaine (hors 8h–17h)" minutes={totaux.semaine} />
        <Total titre="Total Week-end (Sam / Dim)" minutes={totaux.weekend} />
        <Total titre="Total général d'astreinte" minutes={totaux.total} fort />
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button type="button" className="tap tap-outline w-full" onClick={() => void telecharger()} disabled={pdf || !astreintesChargees}>
          <FileDown className="size-6 shrink-0" aria-hidden />
          {pdf ? "Création…" : "Télécharger PDF Feuille d'astreinte"}
        </button>
        <a href={lienMailAstreinte(concession.emailSecretariat, donnees)} className="tap tap-outline w-full" aria-disabled={!astreintesChargees} onClick={(e) => { if (!astreintesChargees) e.preventDefault(); else envoyer(); }}>
          <Mail className="size-6 shrink-0" aria-hidden />
          Envoyer au secrétariat
        </a>
      </div>
      {!concession.emailSecretariat && <p className="mt-2 text-sm text-muted-foreground">Aucun mail de secrétariat n'est renseigné dans les Paramètres : le destinataire sera à saisir.</p>}

      <h2 className="mt-7 text-2xl font-bold">
        {technicien} · {lignes.length} ligne{lignes.length > 1 ? "s" : ""}
      </h2>
      {!astreintesChargees && <p className="mt-2 text-muted-foreground" role="status">Chargement de la feuille…</p>}
      {astreintesChargees && lignes.length === 0 && <p className="panel mt-3 p-5 text-center text-lg">Aucune astreinte sur cette période.</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {lignes.map((l) => (
          <li key={l.id} className="panel p-4">
            {enEdition === l.id ? (
              <EditeurLigne ligne={l} dateParDefaut={l.date} techId={techId} technicien={technicien} onFerme={() => setEnEdition(null)} />
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-display text-xl font-bold">
                      {nomJour(l.date)} {formatDateCourte(l.date)}
                    </span>
                    <span className={"rounded-full px-2.5 py-0.5 text-sm font-bold " + (l.periode === "weekend" ? "bg-warning text-warning-foreground" : "bg-accent text-accent-foreground")}>{LIBELLE_PERIODE[l.periode]}</span>
                    {l.envoyee && <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-sm font-semibold">Envoyée</span>}
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {l.debut && l.fin ? `${l.debut} → ${l.fin}` : "Horaires non renseignés"} · <span className="text-primary-text">{formatDuree(l.minutes)}</span>
                  </p>
                  <p className="truncate">{l.ferme || "Ferme non renseignée"}</p>
                  {l.motif && <p className="leading-snug text-muted-foreground">{l.motif}</p>}
                  {l.interventionId && <p className="text-sm text-muted-foreground">Créée depuis une intervention</p>}
                </div>
                {modifiable && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" className="flex size-12 items-center justify-center rounded-lg text-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" aria-label={`Modifier la ligne du ${formatDateCourte(l.date)}`} onClick={() => setEnEdition(l.id)}>
                      <Pencil className="size-6" aria-hidden />
                    </button>
                    <button type="button" className="flex size-12 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 focus-visible:outline-3 focus-visible:outline-ring" aria-label={`Supprimer la ligne du ${formatDateCourte(l.date)}`} onClick={() => setASupprimer(l)}>
                      <Trash2 className="size-6" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {modifiable &&
        (ajout ? (
          <div className="panel mt-3 p-4">
            <h3 className="mb-3 font-display text-xl font-bold">Nouvelle ligne manuelle</h3>
            <EditeurLigne dateParDefaut={dateParDefaut} techId={techId} technicien={technicien} onFerme={() => setAjout(false)} />
          </div>
        ) : (
          <button type="button" className="tap tap-outline mt-3 w-full border-dashed" onClick={() => setAjout(true)}>
            <Plus className="size-7" aria-hidden />
            Ajouter une ligne manuelle
          </button>
        ))}
      {!modifiable && <p className="mt-3 text-sm text-muted-foreground">Consultation et export uniquement : seuls le technicien et l'admin modifient cette feuille.</p>}

      <AlertDialog open={aConfirmer !== null} onOpenChange={(o) => !o && setAConfirmer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Le mail est-il bien parti ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">La feuille d'astreinte ne passe en « Envoyée » que si vous le confirmez.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12 text-base">Non, pas encore</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12 text-base"
              onClick={() => {
                const ids = aConfirmer;
                setAConfirmer(null);
                if (ids) marquerAstreintesEnvoyees(ids).catch(() => toast.error("Les lignes n'ont pas pu être marquées comme envoyées."));
              }}
            >
              Oui, marquer comme envoyée
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aSupprimer !== null} onOpenChange={(o) => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Supprimer cette ligne ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {aSupprimer ? `${nomJour(aSupprimer.date)} ${formatDateCourte(aSupprimer.date)} · ${formatDuree(aSupprimer.minutes)}. L'intervention liée, s'il y en a une, n'est pas supprimée.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12 text-base">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12 bg-destructive text-base text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const ligne = aSupprimer;
                setASupprimer(null);
                if (ligne) supprimerAstreinte(ligne.id).catch(() => toast.error("Suppression impossible. Vérifiez le réseau et réessayez."));
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
