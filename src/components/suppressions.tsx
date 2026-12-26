import { Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHistoriqueDe, useStore } from "@/lib/store";
import { confirmationSuppression, droitsSuppression, formatDate, MOT_SUPPRESSION, type DroitsSuppression, type Equipement, type Ferme, type Intervention } from "@/lib/traite";

const ECHEC = "La suppression a échoué. Réessayez.";
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Ce que le compte connecté a le droit de supprimer (le serveur revérifie à chaque suppression). */
export function useDroitsSuppression(): DroitsSuppression {
  const { profil } = useStore();
  return droitsSuppression(profil);
}

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  titre: string;
  children: ReactNode;
  /** Nom à retaper pour débloquer le bouton ; absent = simple confirmation. */
  nom?: string;
  /** Accepte aussi le mot « SUPPRIMER » à la place du nom. */
  motAccepte?: boolean;
  /** Première étape d'avertissement avant la saisie du nom. */
  double?: boolean;
  libelle: string;
  onConfirmer: (saisie: string) => Promise<void>;
};

/** Fenêtre rouge de suppression définitive : avertissement, puis saisie du nom exact pour débloquer le bouton. */
export function ConfirmationSuppression({ open, onOpenChange, titre, children, nom, motAccepte = false, double = false, libelle, onConfirmer }: Props) {
  const [saisie, setSaisie] = useState("");
  const [etape, setEtape] = useState(1);
  const [enCours, setEnCours] = useState(false);
  useEffect(() => {
    if (!open) return;
    setSaisie("");
    setEtape(double ? 1 : 2);
  }, [open, double]);
  const valide = nom === undefined || confirmationSuppression(saisie, nom, motAccepte);

  async function confirmer() {
    if (!valide || enCours) return;
    setEnCours(true);
    try {
      await onConfirmer(saisie);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !enCours && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-2 border-destructive sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-2xl text-destructive">
            <TriangleAlert className="size-7 shrink-0" aria-hidden />
            {titre}
          </DialogTitle>
          <DialogDescription className="text-base text-foreground">Suppression définitive : elle ne peut pas être annulée.</DialogDescription>
        </DialogHeader>
        <div role="alert" className="flex flex-col gap-2 rounded-xl bg-destructive p-4 font-semibold leading-snug text-destructive-foreground">
          {children}
        </div>
        {etape === 1 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="tap tap-outline w-full" onClick={() => onOpenChange(false)}>
              Annuler
            </button>
            <button type="button" className="tap w-full border-2 border-destructive text-destructive hover:bg-destructive/10" onClick={() => setEtape(2)}>
              J'ai compris, continuer
            </button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void confirmer();
            }}
          >
            {nom !== undefined && (
              <label className="flex flex-col gap-1.5 font-semibold">
                <span>
                  Pour confirmer, tapez <span className="break-words font-mono">{nom}</span>
                  {motAccepte && (
                    <>
                      {" "}
                      ou <span className="font-mono">{MOT_SUPPRESSION}</span>
                    </>
                  )}
                </span>
                <input className="field font-normal" value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={300} />
              </label>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <button type="button" className="tap tap-outline w-full" disabled={enCours} onClick={() => onOpenChange(false)}>
                Annuler
              </button>
              <button type="submit" className="tap w-full bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40" disabled={!valide || enCours}>
                <Trash2 className="size-6 shrink-0" aria-hidden />
                {enCours ? "Suppression…" : libelle}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Suppression d'un équipement : nombre d'interventions liées affiché, nom exact ou « SUPPRIMER » à saisir. */
export function SupprimerEquipementDialog({ open, onOpenChange, equipement, fermeNom }: { open: boolean; onOpenChange: (o: boolean) => void; equipement: Equipement; fermeNom: string }) {
  const { supprimerEquipement } = useStore();
  // Compte sur tout l'historique (archives comprises), lu seulement quand la fenêtre s'ouvre.
  const historique = useHistoriqueDe([equipement.id], open);
  const liees = historique.interventions.length;
  return (
    <ConfirmationSuppression
      open={open}
      onOpenChange={onOpenChange}
      titre={`Supprimer ${equipement.nom} ?`}
      nom={equipement.nom}
      motAccepte
      libelle="Supprimer l'équipement"
      onConfirmer={async (saisie) => {
        await supprimerEquipement(equipement.id, saisie);
        toast.success(`${equipement.nom} supprimé`);
      }}
    >
      <p>
        {equipement.nom} sera retiré de {fermeNom || "la ferme"}.
      </p>
      <p>
        {historique.chargement || historique.erreur
          ? "Toutes ses interventions (rapports, pièces, photos), y compris celles de plus de 12 mois, seront supprimées avec lui, ainsi que ses rappels et contrôles."
          : liees === 0
          ? "Aucune intervention n'est liée à cet équipement."
          : `${pluriel(liees, "intervention")} liée${liees > 1 ? "s" : ""} ${liees > 1 ? "seront supprimées" : "sera supprimée"} avec lui (rapports, pièces, photos), ainsi que ses rappels et contrôles.`}
      </p>
    </ConfirmationSuppression>
  );
}

/** Suppression d'une ferme, réservée au Super-Admin : avertissement, puis nom exact de la ferme à retaper. */
export function SupprimerFermeDialog({ open, onOpenChange, ferme, onSupprimee }: { open: boolean; onOpenChange: (o: boolean) => void; ferme: Ferme; onSupprimee: () => void }) {
  const { equipements, supprimerFerme } = useStore();
  const ids = new Set(equipements.filter((e) => e.fermeId === ferme.id).map((e) => e.id));
  const historique = useHistoriqueDe([...ids], open, ferme.id);
  const liees = historique.interventions.length;
  return (
    <ConfirmationSuppression
      open={open}
      onOpenChange={onOpenChange}
      titre="Supprimer la ferme ?"
      nom={ferme.nom}
      double
      libelle="Supprimer définitivement"
      onConfirmer={async (saisie) => {
        await supprimerFerme(ferme.id, saisie);
        toast.success(`${ferme.nom} supprimée`);
        onSupprimee();
      }}
    >
      <p>La ferme « {ferme.nom} » sera supprimée définitivement, avec tout ce qui lui est lié :</p>
      <ul className="list-disc pl-5">
        <li>{pluriel(ids.size, "équipement")}</li>
        <li>{historique.chargement || historique.erreur ? "toutes ses interventions, y compris celles de plus de 12 mois" : pluriel(liees, "intervention")} (rapports, pièces, photos)</li>
        <li>les rappels, les contrôles Optitraite, le suivi préventif et compresseur</li>
      </ul>
    </ConfirmationSuppression>
  );
}

/** Bouton « Supprimer » d'une intervention : affiché seulement pour l'Admin et le Super-Admin, avec confirmation. */
export function BoutonSupprimerIntervention({ intervention, equipementNom, className = "", onSupprimee }: { intervention: Intervention; equipementNom?: string; className?: string; /** Appelé une fois la suppression réussie (fermer un panneau, par exemple). */ onSupprimee?: () => void }) {
  const { supprimerIntervention, supprimerAstreinte, astreintes } = useStore();
  const droits = useDroitsSuppression();
  const [ouvert, setOuvert] = useState(false);
  // La base garde les lignes de la feuille d'astreinte quand leur intervention disparaît : on le dit, et on propose de les retirer.
  const lignesAstreinte = astreintes.filter((a) => a.interventionId === intervention.id);
  const [retirerAstreinte, setRetirerAstreinte] = useState(true);
  if (!droits.intervention) return null;
  return (
    <>
      <button type="button" className={"tap w-full border-2 border-destructive text-destructive hover:bg-destructive/10 " + className} onClick={() => setOuvert(true)}>
        <Trash2 className="size-6 shrink-0" aria-hidden />
        Supprimer l'intervention
      </button>
      <ConfirmationSuppression
        open={ouvert}
        onOpenChange={setOuvert}
        titre="Supprimer cette intervention ?"
        libelle="Supprimer"
        onConfirmer={async () => {
          const aRetirer = retirerAstreinte ? lignesAstreinte.map((a) => a.id) : [];
          await supprimerIntervention(intervention.id);
          const retraits = await Promise.allSettled(aRetirer.map((id) => supprimerAstreinte(id)));
          if (retraits.some((r) => r.status === "rejected")) toast.warning("Intervention supprimée, mais sa ligne d'astreinte n'a pas pu être retirée : supprimez-la depuis la feuille d'astreinte.", { duration: 12000 });
          else toast.success(aRetirer.length > 0 ? "Intervention et ligne d'astreinte supprimées" : "Intervention supprimée");
          onSupprimee?.();
        }}
      >
        <p>
          Intervention du {formatDate(intervention.date)}
          {equipementNom ? ` sur ${equipementNom}` : ""} ({intervention.technicien}).
        </p>
        <p>Le rapport, ses pièces et ses photos seront supprimés.</p>
        {lignesAstreinte.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-background p-3 text-foreground">
            <p>
              Cette intervention figure sur la feuille d'astreinte ({lignesAstreinte.length} ligne{lignesAstreinte.length > 1 ? "s" : ""}
              {lignesAstreinte.some((a) => a.envoyee) ? ", déjà envoyée au secrétariat" : ""}). Sans elle, la ligne resterait seule sur la feuille.
            </p>
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" className="size-6 shrink-0 accent-destructive" checked={retirerAstreinte} onChange={(e) => setRetirerAstreinte(e.target.checked)} />
              <span>Retirer aussi {lignesAstreinte.length > 1 ? "ces lignes" : "cette ligne"} de la feuille d'astreinte</span>
            </label>
          </div>
        )}
      </ConfirmationSuppression>
    </>
  );
}
