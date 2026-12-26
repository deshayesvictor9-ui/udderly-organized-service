import { CameraScanner } from "@/components/camera-scanner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Ouverture = { open: boolean; onOpenChange: (o: boolean) => void };

/** Scan du code-barres d'un sachet de pièce : renvoie la référence lue. */
export function ScanPieceDialog({ open, onOpenChange, onReference }: Ouverture & { onReference: (reference: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Scanner la pièce</DialogTitle>
          <DialogDescription className="text-base">Visez le code-barres du sachet. La pièce est reconnue toute seule.</DialogDescription>
        </DialogHeader>
        <CameraScanner
          mode="code-barres"
          onScan={(texte) => {
            const reference = texte.trim();
            if (!reference) return false;
            onReference(reference);
            return true;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
