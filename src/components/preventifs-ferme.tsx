import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { ajouterMois, aujourdhui, formatDateCourte, INTERVALLE_PREVENTIF_MOIS, kitPrecedent, kitSuivant, libelleMois, VISITES_CYCLE, type Ferme } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const KITS = Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1);
const messageEchec = (e: unknown) => (e instanceof Error && e.message ? e.message : "Enregistrement impossible. Vérifiez le réseau et réessayez.");
const versKit = (valeur: string): number | null => (valeur ? Number(valeur) : null);

function ChoixKit({ label, valeur, onChange, vide }: { label: string; valeur: number | null; onChange: (kit: number | null) => void; vide: string }) {
  return (
    <label className={ETIQUETTE}>
      {label}
      <select className="field font-normal" value={valeur ?? ""} onChange={(e) => onChange(versKit(e.target.value))}>
        <option value="">{vide}</option>
        {KITS.map((n) => (
          <option key={n} value={n}>
            Kit {n}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "Marquer fait" : date de l'entretien réalisé, kit effectué, aperçu du prochain, rapport d'intervention en option. */
export function MarquerFaitDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const { validerPreventifFerme } = useStore();
  const [date, setDate] = useState("");
  const [kit, setKit] = useState<number | null>(null);
  const [rapport, setRapport] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const id = ferme?.id;

  useEffect(() => {
    if (!ferme) return;
    setDate(aujourdhui());
    setKit(ferme.prochainKit);
    setRapport(false);
    // Relu à l'ouverture seulement : une saisie en cours n'est jamais écrasée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme || !date) return;
    setEnCours(true);
    try {
      await validerPreventifFerme({ fermeId: ferme.id, date, kit, creerRapport: rapport });
      toast.success(`${ferme.nom} : préventif validé`, { description: `Prochain entretien le ${formatDateCourte(ajouterMois(date, INTERVALLE_PREVENTIF_MOIS))}` });
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
      // Seul le rapport a échoué : la ferme est déjà validée, la fenêtre se ferme.
      if (messageEchec(err).startsWith("Le préventif est validé")) onOpenChange(false);
    } finally {
      setEnCours(false);
    }
  }

  const prochain = date ? ajouterMois(date, INTERVALLE_PREVENTIF_MOIS) : null;
  const kitAVenir = kit ? kitSuivant(kit) : (ferme?.prochainKit ?? null);
  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Marquer fait</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom}</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Date de l'entretien réalisé
            <input type="date" className="field font-normal" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <ChoixKit label="Kit effectué" valeur={kit} onChange={setKit} vide="Non précisé" />
          <p role="status" className="rounded-xl border-2 border-accent bg-accent/15 px-4 py-3 font-semibold leading-snug">
            Prochain entretien : {prochain ? `${formatDateCourte(prochain)} (${libelleMois(prochain)})` : "—"} — Prochain kit : {kitAVenir ? `Kit ${kitAVenir}` : "à définir"}
          </p>
          <label className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold leading-snug">
            <input type="checkbox" className="bigcheck" checked={rapport} onChange={(e) => setRapport(e.target.checked)} />
            Créer aussi un rapport d'intervention préventive (à saisir dans Codial)
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Valider"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Modifier kit & date" : dernier ou prochain kit (l'un déduit l'autre), dates et notes, pour la ferme et ses robots. */
export function ModifierSuiviDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const { enregistrerSuiviFerme } = useStore();
  const [dernierKit, setDernierKit] = useState<number | null>(null);
  const [prochainKit, setProchainKit] = useState<number | null>(null);
  const [dernier, setDernier] = useState("");
  const [prochain, setProchain] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);
  const id = ferme?.id;

  useEffect(() => {
    if (!ferme) return;
    setDernierKit(ferme.dernierKit);
    setProchainKit(ferme.prochainKit);
    setDernier(ferme.dernierEntretien ?? "");
    setProchain(ferme.prochainEntretien ?? "");
    setNotes(ferme.notesEntretien);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme) return;
    setEnCours(true);
    try {
      await enregistrerSuiviFerme(ferme.id, { dernierEntretien: dernier || null, prochainEntretien: prochain || null, dernierKit, prochainKit, notesEntretien: notes.trim() });
      toast.success(`${ferme.nom} : suivi préventif modifié`);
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
          <DialogTitle className="font-display text-2xl">Modifier kit & date</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom} — appliqué à la ferme et à ses robots.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <ChoixKit
              label="Dernier kit fait"
              valeur={dernierKit}
              vide="Inconnu"
              onChange={(k) => {
                // Le prochain kit suit : + 1, et le 12 revient à 1.
                setDernierKit(k);
                if (k) setProchainKit(kitSuivant(k));
              }}
            />
            <ChoixKit
              label="Prochain kit à faire"
              valeur={prochainKit}
              vide="À définir"
              onChange={(k) => {
                // Le dernier kit s'en déduit : - 1, et le 1 revient à 12.
                setProchainKit(k);
                if (k) setDernierKit(kitPrecedent(k));
              }}
            />
          </div>
          <label className={ETIQUETTE}>
            Dernier entretien
            <input
              type="date"
              className="field font-normal"
              value={dernier}
              onChange={(e) => {
                // Le prochain entretien suit à + 4 mois ; il reste modifiable juste en dessous.
                setDernier(e.target.value);
                if (e.target.value) setProchain(ajouterMois(e.target.value, INTERVALLE_PREVENTIF_MOIS));
              }}
            />
          </label>
          <label className={ETIQUETTE}>
            Prochain entretien
            <input type="date" className="field font-normal" value={prochain} onChange={(e) => setProchain(e.target.value)} />
            <span className="text-sm font-normal text-muted-foreground">Calculé à 4 mois après le dernier entretien, modifiable.</span>
          </label>
          <label className={ETIQUETTE}>
            Notes entretien
            <textarea className="field min-h-24 py-3 font-normal" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
