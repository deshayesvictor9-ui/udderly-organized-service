import { useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardList, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStore } from "@/lib/store";
import { formatDate } from "@/lib/traite";

const ECHEC = "Enregistrement impossible. Vérifiez le réseau et réessayez.";

/** Encart ambre "À prévoir prochaine visite" de la fiche équipement, avec ajout rapide d'un rappel. */
export function EncartRappels({ equipementId }: { equipementId: string }) {
  const { rappels, rappelsNonCharges, ajouterRappel, marquerRappelFait } = useStore();
  const qc = useQueryClient();
  const ouverts = rappels.filter((r) => r.equipementId === equipementId);
  const [saisie, setSaisie] = useState(false);
  const [texte, setTexte] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [enFait, setEnFait] = useState<string | null>(null);

  async function ajouter(e: FormEvent) {
    e.preventDefault();
    if (!texte.trim()) return;
    setEnCours(true);
    try {
      await ajouterRappel(equipementId, texte);
      setTexte("");
      setSaisie(false);
      toast.success("Rappel ajouté");
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  async function fait(id: string) {
    setEnFait(id);
    try {
      await marquerRappelFait(id);
      toast.success("Rappel marqué fait");
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnFait(null);
    }
  }

  const formulaire = saisie && (
    <form onSubmit={ajouter} className="mt-3 flex flex-col gap-2">
      <label className="flex flex-col gap-1.5 font-semibold">
        Nouveau rappel
        <textarea
          className="field min-h-24 font-normal"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          placeholder="Ex: flexible hydraulique qui suinte, accumulateur à contrôler..."
          maxLength={1000}
          required
          autoFocus
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="tap tap-outline" onClick={() => setSaisie(false)} disabled={enCours}>
          Annuler
        </button>
        <button type="submit" className="tap tap-action" disabled={enCours}>
          {enCours ? "Ajout…" : "Ajouter"}
        </button>
      </div>
    </form>
  );
  const boutonAjout = !saisie && (
    <button type="button" className="tap tap-outline w-full border-dashed" onClick={() => setSaisie(true)}>
      <Plus className="size-6 shrink-0" aria-hidden />
      Ajouter un rappel
    </button>
  );

  // Chargement échoué : « Non chargé », pour ne jamais laisser croire qu'il n'y a aucun rappel sur ce robot.
  if (rappelsNonCharges)
    return (
      <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-warning p-4 font-semibold">
        <span>Rappels « À prévoir » : non chargés</span>
        <button type="button" className="tap tap-outline min-h-11 px-4 text-base" onClick={() => void qc.invalidateQueries({ predicate: (q) => q.state.status === "error" })}>
          Réessayer
        </button>
      </div>
    );
  if (ouverts.length === 0) return <div className="mb-4">{boutonAjout || <div className="panel p-4">{formulaire}</div>}</div>;

  return (
    <section aria-label="À prévoir prochaine visite" className="mb-4 rounded-xl border-2 border-warning bg-warning-soft p-4 text-warning-soft-foreground shadow-card">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning text-warning-foreground">
          <ClipboardList className="size-5" aria-hidden />
        </span>
        À prévoir prochaine visite
      </h2>
      <ul className="mt-3 flex flex-col gap-3">
        {ouverts.map((r) => (
          <li key={r.id} className="grid gap-2 border-t border-warning/50 pt-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
              <p className="whitespace-pre-line break-words text-lg font-semibold leading-snug">{r.description}</p>
              <p className="text-sm font-medium opacity-85">
                {formatDate(r.date)}
                {r.auteur && ` · ${r.auteur}`}
              </p>
            </div>
            <button type="button" className="tap min-h-12 bg-warning px-4 text-lg text-warning-foreground" onClick={() => void fait(r.id)} disabled={enFait === r.id}>
              <Check className="size-6 shrink-0" aria-hidden />
              {enFait === r.id ? "Enregistrement…" : "Marquer fait"}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 border-t border-warning/50 pt-3">
        {boutonAjout}
        {formulaire}
      </div>
    </section>
  );
}

/** Petit badge ambre du secrétariat : points "À prévoir" ouverts sur l'équipement, aperçu au clic. */
export function BadgeRappels({ equipementId, equipement }: { equipementId: string; equipement: string }) {
  const { rappels } = useStore();
  const ouverts = rappels.filter((r) => r.equipementId === equipementId);
  if (ouverts.length === 0) return null;
  const resume = ouverts.map((r) => `${formatDate(r.date)} : ${r.description}`).join("\n");
  return (
    <Popover>
      <PopoverTrigger
        title={resume}
        aria-label={`${ouverts.length} point${ouverts.length > 1 ? "s" : ""} à prévoir sur ${equipement} : voir`}
        className="inline-flex min-h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-warning bg-warning-soft px-2.5 py-0.5 text-sm font-bold text-warning-soft-foreground focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <ClipboardList className="size-4" aria-hidden />À prévoir ({ouverts.length})
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[90vw]">
        <p className="font-display text-lg font-bold">À prévoir prochaine visite</p>
        <p className="text-sm text-muted-foreground">{equipement}</p>
        <ul className="mt-2 flex flex-col gap-2">
          {ouverts.map((r) => (
            <li key={r.id} className="border-t border-border pt-2">
              <p className="whitespace-pre-line break-words font-medium leading-snug">{r.description}</p>
              <p className="text-sm text-muted-foreground">
                {formatDate(r.date)}
                {r.auteur && ` · ${r.auteur}`}
              </p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
