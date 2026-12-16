import { useNavigate } from "@tanstack/react-router";
import { Printer } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CameraScanner } from "@/components/camera-scanner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { idEquipementDepuisScan, urlEquipement, type Equipement } from "@/lib/traite";

type Ouverture = { open: boolean; onOpenChange: (o: boolean) => void };

/** Scan d'une étiquette d'équipement : ouvre sa fiche dès que le QR code est reconnu. */
export function ScannerDialog({ open, onOpenChange }: Ouverture) {
  const { equipements } = useStore();
  const navigate = useNavigate();
  const [refus, setRefus] = useState("");

  function lire(texte: string): boolean {
    const id = idEquipementDepuisScan(texte);
    if (!id) {
      setRefus("Ce code n'est pas une étiquette d'équipement TraiteTrack.");
      return false;
    }
    if (!equipements.some((e) => e.id === id)) {
      setRefus("Cet équipement n'existe pas dans votre concession.");
      return false;
    }
    onOpenChange(false);
    void navigate({ to: "/equipements/$equipementId", params: { equipementId: id } });
    return true;
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setRefus("");
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Scanner un QR Code</DialogTitle>
          <DialogDescription className="text-base">Visez l'étiquette collée sur l'équipement.</DialogDescription>
        </DialogHeader>
        <CameraScanner mode="qr" onScan={lire} />
        {refus && (
          <p role="alert" className="rounded-lg bg-destructive px-3 py-2.5 font-semibold text-destructive-foreground">
            {refus}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Scan du code-barres d'un sachet de pièce : renvoie la référence lue. */
export function ScanPieceDialog({ open, onOpenChange, onReference }: Ouverture & { onReference: (reference: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Scanner la pièce</DialogTitle>
          <DialogDescription className="text-base">Visez le code-barres du sachet. La référence se remplit toute seule.</DialogDescription>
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

function Etiquette({ fermeNom, equipement, url }: { fermeNom: string; equipement: Equipement; url: string }) {
  return (
    <div className="etiquette">
      <QRCodeSVG value={url} size={256} level="M" marginSize={2} className="etiquette-qr" title={`QR Code de ${equipement.nom}`} />
      <div className="etiquette-texte">
        <p className="etiquette-ferme">{fermeNom}</p>
        <p className="etiquette-nom">{equipement.nom}</p>
        <p className="etiquette-serie">N° de série : {equipement.numeroSerie || "non renseigné"}</p>
        <p className="etiquette-marque">TraiteTrack</p>
      </div>
    </div>
  );
}

export function QrCodeDialog({ open, onOpenChange, equipement, fermeNom }: Ouverture & { equipement: Equipement; fermeNom: string }) {
  // La fiche n'est rendue que dans le navigateur (pages connectées), window existe donc ici.
  const url = urlEquipement(window.location.origin, equipement.id);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">QR Code — {equipement.nom}</DialogTitle>
          <DialogDescription className="text-base">Scannez-le pour ouvrir directement la fiche de cet équipement.</DialogDescription>
        </DialogHeader>
        <QRCodeSVG
          value={url}
          size={256}
          level="M"
          marginSize={2}
          title={`QR Code de ${equipement.nom}`}
          className="mx-auto h-auto w-full max-w-60 rounded-lg border-2 border-primary bg-white"
        />
        <p className="text-center">
          <span className="block text-lg font-semibold">{fermeNom}</span>
          <span className="block break-all font-mono font-semibold">{equipement.numeroSerie || "N° de série non renseigné"}</span>
        </p>
        <button type="button" className="tap tap-action w-full" onClick={() => window.print()}>
          <Printer className="size-7" aria-hidden />
          Imprimer l'étiquette
        </button>
        {/* Seule cette étiquette apparaît à l'impression (voir .zone-impression dans styles.css). */}
        {open && createPortal(<div className="zone-impression"><Etiquette fermeNom={fermeNom} equipement={equipement} url={url} /></div>, document.body)}
      </DialogContent>
    </Dialog>
  );
}
