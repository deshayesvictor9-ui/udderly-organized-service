import { Link } from "@tanstack/react-router";
import { CloudOff, MapPinned, RefreshCw, Wifi } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFileAttente } from "@/lib/file-attente";
import { useStore } from "@/lib/store";
import {
  aujourdhui,
  echeanceCompresseur,
  formatDateCourte,
  INTERVALLE_COMPRESSEUR_MAX,
  libelleActionFile,
  libellePeriodicite,
  LIBELLE_COMPRESSEUR,
  LIBELLE_RESEAU,
  SANS_SECTEUR,
  secteursConnus,
  type ActionFile,
  type EtatReseau,
  type Ferme,
  type StatutCompresseur,
} from "@/lib/traite";
import { cn } from "@/lib/utils";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const messageEchec = (e: unknown) => (e instanceof Error && e.message ? e.message : "Enregistrement impossible. Réessayez.");

/** Qui peut modifier secteurs et compresseurs : technicien ou admin, hors visite Super-Admin d'une concession cliente. */
export function useEcritureFerme(): boolean {
  const { profil } = useStore();
  return profil.role !== "secretaire" && !profil.inspection;
}

/** Envoie une action rapide ; sans réseau, elle est gardée sur l'appareil et l'utilisateur en est prévenu. */
function useSoumettre() {
  const { soumettre } = useFileAttente();
  return async (action: ActionFile, succes: string) => {
    const issue = await soumettre(action);
    if (issue === "envoye") toast.success(succes);
    else toast.info("Pas de réseau : l'action est gardée sur cet appareil et partira au retour de la connexion.");
  };
}

const TON_RESEAU: Record<EtatReseau, string> = {
  "hors-ligne": "bg-destructive text-white",
  "en-attente": "bg-warning text-warning-foreground",
  synchronise: "bg-warranty text-warranty-foreground",
  "en-ligne": "bg-primary-foreground/15 text-primary-foreground",
};

/** Badge d'état de l'en-tête : masqué en ligne, conserve les alertes et la relance d'envoi. */
export function BadgeReseau({ complet }: { complet?: boolean }) {
  const { etat, enAttente, synchroniser } = useFileAttente();
  if (etat === "en-ligne") return null;
  const n = enAttente.length;
  const Icone = etat === "hors-ligne" ? CloudOff : etat === "en-attente" ? RefreshCw : Wifi;
  const texte = n > 0 ? `${LIBELLE_RESEAU[etat]} · ${n}` : LIBELLE_RESEAU[etat];
  return (
    <button
      type="button"
      onClick={synchroniser}
      title={n > 0 ? `${n} action${n > 1 ? "s" : ""} en attente d'envoi : appuyez pour réessayer` : LIBELLE_RESEAU[etat]}
      aria-label={`État de la connexion : ${texte}`}
      className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-bold leading-none focus-visible:outline-3 focus-visible:outline-ring", TON_RESEAU[etat])}
    >
      <Icone className="size-4 shrink-0" aria-hidden />
      {/* Le libellé laisse la place aux onglets sur les écrans étroits ; le nombre en attente reste toujours visible. */}
      <span className={complet ? "" : "xl:max-2xl:hidden"}>{LIBELLE_RESEAU[etat]}</span>
      {n > 0 && <span aria-hidden>{n}</span>}
    </button>
  );
}

/** Bande fine sous l'en-tête : absente quand tout est en ligne et envoyé. */
export function BandeReseau() {
  const { etat, enAttente, synchroniser } = useFileAttente();
  if (etat === "en-ligne") return null;
  const n = enAttente.length;
  const attente = n > 0 ? ` · ${n} action${n > 1 ? "s" : ""} en attente` : "";
  const texte = etat === "hors-ligne" ? `Hors ligne${attente}` : etat === "en-attente" ? `${n} action${n > 1 ? "s" : ""} en attente d'envoi — appuyez pour réessayer` : "Synchronisé";
  return (
    <button type="button" role="status" onClick={synchroniser} className={cn("block w-full px-4 py-1.5 text-center text-sm font-bold focus-visible:outline-3 focus-visible:outline-ring", TON_RESEAU[etat])}>
      {texte}
    </button>
  );
}

/** Actions restées en échec sur l'appareil : jamais retirées d'elles-mêmes, à relancer ou à supprimer à la main. */
export function ActionsEnEchec() {
  const { enAttente, reessayer, retirer } = useFileAttente();
  const { fermes } = useStore();
  const echecs = enAttente.filter((e) => e.echec);
  if (echecs.length === 0) return null;
  return (
    <ul aria-label="Actions non envoyées" className="flex flex-col gap-2 border-t border-border bg-background px-3 py-2 text-foreground">
      {echecs.map((e) => (
        <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border-2 border-destructive p-2 text-sm">
          <span className="min-w-0">
            <span className="block font-bold">{libelleActionFile(e.action, fermes.find((f) => f.id === e.action.fermeId)?.nom ?? "")}</span>
            <span className="block text-destructive">Non envoyée : {e.echec}</span>
          </span>
          <span className="flex shrink-0 flex-col gap-1 sm:flex-row">
            <button type="button" className="tap tap-outline min-h-11 px-3 text-sm" onClick={() => reessayer(e.id)}>
              Réessayer
            </button>
            <button
              type="button"
              className="tap min-h-11 border-2 border-destructive px-3 text-sm text-destructive"
              onClick={() => {
                if (window.confirm("Supprimer cette action non envoyée ? Elle ne sera pas enregistrée.")) retirer(e.id);
              }}
            >
              Supprimer
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

const TON_COMPRESSEUR: Record<StatutCompresseur, string> = {
  retard: "bg-destructive text-destructive-foreground",
  "a-faire": "bg-warning text-warning-foreground",
  "a-jour": "bg-warranty text-warranty-foreground",
};

export function BadgeCompresseur({ statut }: { statut: StatutCompresseur }) {
  return <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold leading-tight", TON_COMPRESSEUR[statut])}>{LIBELLE_COMPRESSEUR[statut]}</span>;
}

/** Onglets « Préventifs / Compresseurs » en tête des deux pages d'entretien. */
export function OngletsEntretien() {
  const classe =
    "flex min-h-12 items-center justify-center rounded-lg border-2 border-border bg-card px-3 font-display text-lg font-bold hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring data-[status=active]:border-primary data-[status=active]:bg-primary data-[status=active]:text-primary-foreground";
  return (
    <nav aria-label="Entretiens" className="mb-4 grid grid-cols-2 gap-2">
      <Link to="/preventifs" className={classe}>
        Préventifs
      </Link>
      <Link to="/compresseurs" className={classe}>
        Compresseurs
      </Link>
    </nav>
  );
}

/** Secteur d'une ferme : bouton d'édition rapide pour l'équipe, simple texte pour les autres. */
export function BoutonSecteur({ ferme, surBleu }: { ferme: Ferme; surBleu?: boolean }) {
  const ecriture = useEcritureFerme();
  const [ouvert, setOuvert] = useState(false);
  const contenu = (
    <>
      <MapPinned className="size-5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{ferme.secteur || SANS_SECTEUR}</span>
    </>
  );
  const ton = surBleu ? "border-primary-foreground/60 text-primary-foreground hover:bg-primary-foreground/10" : "border-border text-foreground hover:bg-secondary";
  if (!ecriture) return <span className={cn("inline-flex max-w-full items-center gap-1.5 text-sm font-semibold", surBleu ? "text-primary-foreground/85" : "text-muted-foreground")}>{contenu}</span>;
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        aria-label={`Secteur de ${ferme.nom} : ${ferme.secteur || SANS_SECTEUR}. Modifier`}
        className={cn("inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border-2 px-3 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-ring", ton)}
      >
        {contenu}
      </button>
      <SecteurDialog ferme={ouvert ? ferme : null} onOpenChange={setOuvert} />
    </>
  );
}

export function SecteurDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const { fermes } = useStore();
  const soumettre = useSoumettre();
  const liste = useId();
  const [secteur, setSecteur] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (ferme) setSecteur(ferme.secteur);
  }, [ferme]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme) return;
    setEnCours(true);
    try {
      await soumettre({ type: "secteur", fermeId: ferme.id, secteur: secteur.trim() }, "Secteur enregistré");
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Secteur</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom ?? "Ferme"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Secteur géographique
            <input className="field font-normal" list={liste} value={secteur} onChange={(e) => setSecteur(e.target.value)} maxLength={60} placeholder="Ex. Nord, Vallée, Plateau…" />
            <span className="text-sm font-normal text-muted-foreground">Laissez vide pour « {SANS_SECTEUR} ». Les secteurs déjà utilisés sont proposés.</span>
          </label>
          <datalist id={liste}>
            {secteursConnus(fermes).map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer le secteur"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** « Fait » : valide l'entretien du compresseur à la date du jour ou à une date choisie. */
export function FaitCompresseurDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const soumettre = useSoumettre();
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!ferme) return;
    setDate(aujourdhui());
    setNotes("");
  }, [ferme]);

  const prochaine = ferme && date ? echeanceCompresseur(date, ferme.intervalleCompresseur, aujourdhui()).echeance : null;

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme || !date) return;
    setEnCours(true);
    try {
      await soumettre({ type: "compresseur-fait", fermeId: ferme.id, date, notes: notes.trim() }, "Entretien compresseur validé");
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Entretien compresseur fait</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom ?? "Ferme"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Date de l'entretien
            <input type="date" className="field font-normal" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className={ETIQUETTE}>
            Note (facultatif)
            <textarea className="field font-normal" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </label>
          {prochaine && ferme && (
            <p className="rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
              Prochaine échéance : {formatDateCourte(prochaine)} ({libellePeriodicite(ferme.intervalleCompresseur)}).
            </p>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={enCours || !date}>
            {enCours ? "Enregistrement…" : "Valider"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Périodicité, notes et correction de la date du dernier entretien. */
export function ReglageCompresseurDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const soumettre = useSoumettre();
  const [intervalle, setIntervalle] = useState("");
  const [dernier, setDernier] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!ferme) return;
    setIntervalle(String(ferme.intervalleCompresseur));
    setDernier(ferme.dernierCompresseur ?? "");
    setNotes(ferme.notesCompresseur);
  }, [ferme]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme) return;
    const ans = Math.round(Number(intervalle));
    if (!(ans >= 1 && ans <= INTERVALLE_COMPRESSEUR_MAX)) return void toast.error(`La périodicité doit être comprise entre 1 et ${INTERVALLE_COMPRESSEUR_MAX} ans.`);
    setEnCours(true);
    try {
      await soumettre({ type: "compresseur-reglage", fermeId: ferme.id, intervalle: ans, notes: notes.trim(), dernier: dernier || null }, "Réglage compresseur enregistré");
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Périodicité et notes</DialogTitle>
          <DialogDescription className="text-base">Compresseur · {ferme?.nom ?? "Ferme"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Périodicité (années)
            <input type="number" inputMode="numeric" min={1} max={INTERVALLE_COMPRESSEUR_MAX} className="field font-normal" value={intervalle} onChange={(e) => setIntervalle(e.target.value)} required />
          </label>
          <label className={ETIQUETTE}>
            Dernier entretien
            <input type="date" className="field font-normal" value={dernier} max={aujourdhui()} onChange={(e) => setDernier(e.target.value)} />
            <span className="text-sm font-normal text-muted-foreground">À corriger ici si la date est fausse ; laissez vide si l'entretien n'a jamais été fait.</span>
          </label>
          <label className={ETIQUETTE}>
            Notes compresseur
            <textarea className="field font-normal" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Modèle, huile, remarques…" />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
