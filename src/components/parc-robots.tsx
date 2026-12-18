import { ArrowLeftRight, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EquipementDialog } from "@/components/fiche-dialogs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useStore } from "@/lib/store";
import { autreModele, badgesRobots, libelleRobots, MODELES, nomRobotLibre, type Equipement, type Modele, type ParcRobots } from "@/lib/traite";

const ECHEC = "Enregistrement impossible. Vérifiez le réseau et réessayez.";
const BADGE = "inline-flex items-center rounded-full px-3 py-1 text-sm font-bold leading-tight";
const court = (m: Modele) => m.replace("VMS ", "");

/** "3 robots" suivi des badges par modèle ("2× V300", "1× Classic"), calculés sur les robots enregistrés. */
export function ResumeRobots({ parc, surBleu = false }: { parc: ParcRobots; surBleu?: boolean }) {
  const style = (b: string) => {
    if (b.endsWith("V300")) return surBleu ? "bg-primary-strong text-primary-foreground ring-1 ring-primary-foreground/40" : "bg-primary-strong text-primary-foreground";
    if (b.endsWith("Classic")) return surBleu ? "bg-primary-foreground text-primary-strong" : "bg-accent text-accent-foreground";
    return surBleu ? "border border-primary-foreground/60 text-primary-foreground" : "border border-border bg-secondary text-secondary-foreground";
  };
  return (
    <ul aria-label="Robots de la ferme" className="flex flex-wrap items-center gap-1.5">
      <li className={"mr-1 font-display text-lg font-bold " + (parc.total === 0 && !surBleu ? "text-muted-foreground" : "")}>{libelleRobots(parc.total)}</li>
      {badgesRobots(parc).map((b) => (
        <li key={b} className={BADGE + " " + style(b)}>
          {b}
        </li>
      ))}
    </ul>
  );
}

/** Menu d'une ligne d'équipement : changer de modèle en 2 appuis, modifier, supprimer (avec confirmation). */
export function MenuEquipement({ equipement, fermeNom }: { equipement: Equipement; fermeNom: string }) {
  const { enregistrerEquipement, supprimerEquipement } = useStore();
  const [modif, setModif] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const station = equipement.categorie === "Station de traite";
  const cible = autreModele(equipement.modele);

  async function changerModele() {
    setEnCours(true);
    try {
      // L'année dépend du modèle : elle est à re-préciser après la bascule.
      await enregistrerEquipement({
        id: equipement.id,
        fermeId: equipement.fermeId,
        nom: equipement.nom,
        categorie: equipement.categorie,
        numeroSerie: equipement.numeroSerie,
        modele: cible,
        generation: null,
        orientation: equipement.orientation,
        options: equipement.options,
      });
      toast.success(`${equipement.nom} est maintenant un ${cible}`, equipement.generation ? { description: "L'année est à préciser de nouveau pour ce modèle." } : undefined);
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  async function supprimer() {
    setEnCours(true);
    try {
      await supprimerEquipement(equipement.id);
      toast.success(`${equipement.nom} supprimé`);
      setSuppression(false);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "La suppression a échoué. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={enCours}
          aria-label={`Actions pour ${equipement.nom}`}
          className="panel flex min-h-20 w-14 shrink-0 items-center justify-center text-primary hover:border-primary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-50"
        >
          <MoreVertical className="size-7" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-64">
          {station && (
            <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold" onSelect={() => void changerModele()}>
              <ArrowLeftRight className="size-6" aria-hidden />
              Passer en {cible}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold" onSelect={() => setModif(true)}>
            <Pencil className="size-6" aria-hidden />
            Modifier la fiche
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-14 gap-3 text-lg font-semibold text-destructive focus:text-destructive" onSelect={() => setSuppression(true)}>
            <Trash2 className="size-6" aria-hidden />
            Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <EquipementDialog open={modif} onOpenChange={setModif} fermeId={equipement.fermeId} fermeNom={fermeNom} equipement={equipement} />
      <AlertDialog open={suppression} onOpenChange={(o) => !o && !enCours && setSuppression(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Supprimer {equipement.nom} ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {equipement.nom} sera retiré de {fermeNom}. Un équipement qui a déjà des interventions ne peut pas être supprimé, pour garder son historique.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline" disabled={enCours}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={enCours}
              onClick={(e) => {
                e.preventDefault();
                void supprimer();
              }}
            >
              {enCours ? "Suppression…" : "Supprimer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Ajout d'un robot en un appui : "Robot N" libre, dans le modèle choisi. */
export function AjoutRapideRobot({ fermeId, equipements }: { fermeId: string; equipements: readonly Equipement[] }) {
  const { enregistrerEquipement } = useStore();
  const [enCours, setEnCours] = useState(false);

  async function ajouter(modele: Modele) {
    const nom = nomRobotLibre(equipements.map((e) => e.nom));
    setEnCours(true);
    try {
      await enregistrerEquipement({ fermeId, nom, categorie: "Station de traite", numeroSerie: "", modele, generation: null, orientation: null, options: [] });
      toast.success(`${nom} (${modele}) ajouté`);
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div role="group" aria-label="Ajouter un robot" className="grid grid-cols-2 gap-3">
      {MODELES.map((m) => (
        <button key={m} type="button" className="tap tap-outline px-3" disabled={enCours} onClick={() => void ajouter(m)}>
          <Plus className="size-7 shrink-0" aria-hidden />
          Robot {court(m)}
        </button>
      ))}
    </div>
  );
}
