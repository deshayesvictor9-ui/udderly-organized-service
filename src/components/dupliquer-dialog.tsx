import { useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brouillonExiste, cleBrouillon, deposerCopie } from "@/lib/brouillon";
import { garderPhotosBrouillon } from "@/lib/photos-brouillon";
import { oublierDictee } from "@/components/dictee-vocale";
import { useStore } from "@/lib/store";
import { copieIntervention, fermeIdDe, libelleIntervention, libelleModele, type Intervention } from "@/lib/traite";

/** Choix d'un autre équipement de la même ferme : ouvre "Nouvelle intervention" pré-remplie avec la copie. */
export function DupliquerDialog({ intervention, onOpenChange }: { intervention: Intervention | null; onOpenChange: (o: boolean) => void }) {
  const { equipements, tousEquipements } = useStore();
  const navigate = useNavigate();
  const source = intervention?.equipementId ? tousEquipements.find((e) => e.id === intervention.equipementId) : undefined;
  // Depuis une intervention hors robot, tous les robots de sa ferme sont proposés.
  const fermeId = intervention ? fermeIdDe(intervention, source) : null;
  const autres = fermeId ? equipements.filter((e) => e.fermeId === fermeId && e.id !== source?.id) : [];

  function choisir(equipementId: string) {
    if (!intervention) return;
    if (!deposerCopie(equipementId, copieIntervention(intervention))) {
      toast.error("Copie impossible sur cet appareil (stockage indisponible).");
      return;
    }
    // Les photos ne sont jamais copiées : celles d'un ancien brouillon de ce robot sont retirées avec lui.
    void garderPhotosBrouillon(cleBrouillon(equipementId), []);
    void oublierDictee(cleBrouillon(equipementId));
    toast.success("Intervention copiée : ajustez, puis enregistrez.");
    void navigate({ to: "/equipements/$equipementId/intervention", params: { equipementId } });
  }

  return (
    <Dialog open={intervention !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Dupliquer sur un autre robot</DialogTitle>
          <DialogDescription className="text-base">
            {intervention ? `${libelleIntervention(intervention)} : type, travaux et pièces sont repris. Rien n'est enregistré avant votre validation.` : ""}
          </DialogDescription>
        </DialogHeader>
        {autres.length === 0 ? (
          <p className="panel p-4 text-muted-foreground">Aucun autre équipement sur cette ferme.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {autres.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => choisir(e.id)}
                  className="panel grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 text-left hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-display text-2xl font-bold">{e.nom}</span>
                    <span className="block truncate text-muted-foreground">{libelleModele(e) || e.categorie}</span>
                    {brouillonExiste(e.id) && <span className="block text-sm font-semibold text-destructive-text">Remplace le brouillon en cours sur ce robot</span>}
                  </span>
                  <ChevronRight className="size-8 shrink-0 text-primary" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
