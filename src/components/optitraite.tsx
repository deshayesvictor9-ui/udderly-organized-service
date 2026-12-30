import { Link } from "@tanstack/react-router";
import { ChevronRight, Gauge, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { aujourdhui, echeanceOptitraite, formatDateCourte, LIBELLE_OPTITRAITE, trierParDateDesc, type Equipement, type Ferme, type StatutOptitraite } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

const STATUT: Record<StatutOptitraite, string> = {
  retard: "bg-destructive text-destructive-foreground",
  "ce-mois": "bg-warning text-warning-foreground",
  "mois-prochain": "bg-accent text-accent-foreground",
  "a-planifier": "border border-border bg-secondary text-secondary-foreground",
  "a-venir": "bg-warranty text-warranty-foreground",
};

export function BadgeOptitraite({ statut }: { statut: StatutOptitraite }) {
  return <span className={"inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold leading-tight " + STATUT[statut]}>{LIBELLE_OPTITRAITE[statut]}</span>;
}

/** Qui peut valider, corriger ou supprimer : technicien ou admin, hors visite Super-Admin d'une concession cliente. */
export function useEcritureOptitraite(): boolean {
  const { profil } = useStore();
  return profil.role !== "secretaire" && !profil.inspection;
}

/** Tous les membres peuvent valider ; les corrections gardent leurs droits propres. */
export function useValidationOptitraite(): boolean {
  const { profil } = useStore();
  return !profil.inspection && !profil.suspendue && !profil.enAttente;
}

const messageEchec = (e: unknown) => (e instanceof Error && e.message ? e.message : "Enregistrement impossible. Vérifiez le réseau et réessayez.");

export type CibleValidation = { ferme: Ferme | undefined; robots: Equipement[]; coches: string[] };

/** Valide un Optitraite pour le robot choisi ; les autres robots de la ferme peuvent être cochés pour la même date. */
export function ValiderOptitraiteDialog({ cible, onOpenChange }: { cible: CibleValidation | null; onOpenChange: (o: boolean) => void }) {
  const { profil, validerOptitraite } = useStore();
  const [date, setDate] = useState("");
  const [technicien, setTechnicien] = useState("");
  const [notes, setNotes] = useState("");
  const [coches, setCoches] = useState<string[]>([]);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!cible) return;
    setDate(aujourdhui());
    setTechnicien(profil.nomComplet);
    setNotes("");
    setCoches(cible.coches);
  }, [cible, profil.nomComplet]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!cible || coches.length === 0 || !date) return;
    setEnCours(true);
    try {
      await validerOptitraite({ equipementIds: coches, date, technicien: technicien.trim(), notes: notes.trim() });
      toast.success(coches.length > 1 ? `Optitraite validé pour ${coches.length} robots` : "Optitraite validé");
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  const robots = cible?.robots ?? [];
  return (
    <Dialog open={cible !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Valider Optitraite</DialogTitle>
          <DialogDescription className="text-base">
            {cible?.ferme?.nom ?? "Ferme"}
            {robots.length === 1 && robots[0] ? ` · ${robots[0].nom}` : ""}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          {robots.length > 1 && (
            <fieldset className="flex flex-col gap-1 rounded-xl border-2 border-border p-3">
              <legend className="px-1 font-display text-xl font-bold">Robots contrôlés</legend>
              {robots.map((r) => (
                <label key={r.id} className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold">
                  <input
                    type="checkbox"
                    className="bigcheck"
                    checked={coches.includes(r.id)}
                    onChange={(e) => setCoches((avant) => (e.target.checked ? [...avant, r.id] : avant.filter((id) => id !== r.id)))}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{r.nom}</span>
                    <span className="block text-sm font-normal text-muted-foreground">{r.dernierOptitraite ? `Dernier : ${formatDateCourte(r.dernierOptitraite)}` : "Jamais fait"}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <label className={ETIQUETTE}>
            Date du contrôle
            <input type="date" className="field font-normal" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className={ETIQUETTE}>
            Technicien
            <input className="field font-normal" value={technicien} onChange={(e) => setTechnicien(e.target.value)} maxLength={120} />
          </label>
          <label className={ETIQUETTE}>
            <span>
              Notes <span className="font-normal text-muted-foreground">(facultatif)</span>
            </span>
            <textarea className="field min-h-24 py-3 font-normal" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours || coches.length === 0}>
            {enCours ? "Enregistrement…" : coches.length > 1 ? `Valider pour ${coches.length} robots` : "Valider"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Historique des contrôles d'un robot, correction manuelle de la date et de la note, suppression d'une entrée erronée. */
export function HistoriqueOptitraiteDialog({ equipement, fermeNom, onOpenChange }: { equipement: Equipement | null; fermeNom: string; onOpenChange: (o: boolean) => void }) {
  const { optitraite, optitraiteCharge, corrigerOptitraite, supprimerControleOptitraite } = useStore({ optitraite: equipement !== null });
  const ecriture = useEcritureOptitraite();
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const id = equipement?.id;

  useEffect(() => {
    if (!equipement) return;
    setDate(equipement.dernierOptitraite ?? "");
    setNotes(equipement.notesOptitraite);
    setASupprimer(null);
    // La fiche n'est relue qu'à l'ouverture : une saisie en cours n'est jamais écrasée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const controles = trierParDateDesc(optitraite.filter((c) => c.equipementId === id));

  async function corriger(e: FormEvent) {
    e.preventDefault();
    if (!equipement) return;
    setEnCours(true);
    try {
      await corrigerOptitraite(equipement.id, date, notes);
      toast.success("Dernier Optitraite corrigé");
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  async function supprimer(controleId: string) {
    setEnCours(true);
    try {
      await supprimerControleOptitraite(controleId);
      toast.success("Contrôle supprimé");
      // La date de la fiche vient d'être recalculée : le formulaire la reprendra à la prochaine ouverture.
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
      setASupprimer(null);
    }
  }

  return (
    <Dialog open={equipement !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Historique Optitraite</DialogTitle>
          <DialogDescription className="text-base">
            {fermeNom}
            {equipement && ` · ${equipement.nom}`}
          </DialogDescription>
        </DialogHeader>

        {!optitraiteCharge ? (
          <p role="status" className="text-muted-foreground">
            Chargement de l'historique…
          </p>
        ) : controles.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-border p-4 text-center text-muted-foreground">Aucun contrôle enregistré pour ce robot.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {controles.map((c) => (
              <li key={c.id} className="rounded-xl border-2 border-border bg-background p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-xl font-bold">{formatDateCourte(c.date)}</p>
                    <p className="truncate text-muted-foreground">{c.technicien || "Technicien non renseigné"}</p>
                  </div>
                  {ecriture && aSupprimer !== c.id && (
                    <button
                      type="button"
                      className="flex size-14 shrink-0 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 focus-visible:outline-3 focus-visible:outline-ring"
                      aria-label={`Supprimer le contrôle du ${formatDateCourte(c.date)}`}
                      onClick={() => setASupprimer(c.id)}
                    >
                      <Trash2 className="size-6" aria-hidden />
                    </button>
                  )}
                </div>
                {c.notes && <p className="mt-1 text-sm leading-snug text-muted-foreground">{c.notes}</p>}
                {aSupprimer === c.id && (
                  <div className="mt-3 flex flex-col gap-2">
                    <p className="font-semibold leading-snug">Supprimer ce contrôle ? Le dernier Optitraite du robot reprendra la date du contrôle restant le plus récent.</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="tap tap-outline" onClick={() => setASupprimer(null)} disabled={enCours}>
                        Annuler
                      </button>
                      <button type="button" className="tap bg-destructive text-destructive-foreground" onClick={() => void supprimer(c.id)} disabled={enCours}>
                        Supprimer
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}

        {ecriture && (
          <form onSubmit={corriger} className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
            <h3 className="font-display text-xl font-bold">Corriger à la main</h3>
            <label className={ETIQUETTE}>
              <span>
                Dernier Optitraite <span className="font-normal text-muted-foreground">(vide : jamais fait)</span>
              </span>
              <input type="date" className="field font-normal" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className={ETIQUETTE}>
              Note
              <textarea className="field min-h-20 py-3 font-normal" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
            </label>
            <button type="submit" className="tap tap-outline w-full" disabled={enCours}>
              {enCours ? "Enregistrement…" : "Enregistrer la correction"}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Ligne compacte de la fiche équipement : statut, dernier et prochain Optitraite, lien vers l'onglet. */
export function LigneOptitraite({ equipement, fermeNom }: { equipement: Equipement; fermeNom: string }) {
  const echeance = echeanceOptitraite(equipement.dernierOptitraite, aujourdhui());
  return (
    <Link
      to="/optitraite"
      search={fermeNom ? { q: fermeNom } : {}}
      className="panel mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
    >
      <span className="flex min-w-0 items-center gap-2 font-semibold leading-snug">
        <Gauge className="size-6 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0">
          Optitraite : {echeance.dernier ? `dernier le ${formatDateCourte(echeance.dernier)}` : "jamais fait"}
          {echeance.prochain && ` · prochain le ${formatDateCourte(echeance.prochain)}`}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <BadgeOptitraite statut={echeance.statut} />
        <ChevronRight className="size-6 text-primary-text" aria-hidden />
      </span>
    </Link>
  );
}
