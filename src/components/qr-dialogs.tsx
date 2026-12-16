import { useNavigate } from "@tanstack/react-router";
import { ScanLine } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";

export function ScannerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { equipements, fermes } = useStore();
  const navigate = useNavigate();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Scanner un QR Code</DialogTitle>
          <DialogDescription className="text-base">
            Simulation : l'appareil photo n'est pas encore branché. Choisissez l'équipement à « scanner ».
          </DialogDescription>
        </DialogHeader>
        <div className="relative mx-auto aspect-square w-full max-w-56 overflow-hidden rounded-xl bg-primary">
          <div className="absolute inset-5 rounded-lg border-4 border-dashed border-primary-foreground/60" />
          <div className="scanline absolute inset-x-5 h-1 rounded bg-action" />
          <ScanLine className="absolute inset-0 m-auto size-16 text-primary-foreground/40" aria-hidden />
        </div>
        <ul className="flex flex-col gap-3">
          {equipements.map((e) => {
            const ferme = fermes.find((f) => f.id === e.fermeId);
            return (
              <li key={e.id}>
                <button
                  type="button"
                  className="tap tap-outline w-full flex-col items-start gap-0 py-2 text-left"
                  onClick={() => {
                    onOpenChange(false);
                    void navigate({ to: "/equipements/$equipementId", params: { equipementId: e.id } });
                  }}
                >
                  <span>{e.nom}</span>
                  <span className="font-sans text-sm font-medium text-muted-foreground">{ferme?.nom}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

const N = 25;

function estRepere(x: number, y: number): boolean | null {
  for (const [ox, oy] of [
    [0, 0],
    [N - 7, 0],
    [0, N - 7],
  ] as const) {
    const dx = x - ox;
    const dy = y - oy;
    if (dx >= -1 && dx <= 7 && dy >= -1 && dy <= 7) {
      if (dx < 0 || dx > 6 || dy < 0 || dy > 6) return false;
      const bord = dx === 0 || dx === 6 || dy === 0 || dy === 6;
      const coeur = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
      return bord || coeur;
    }
  }
  return null;
}

/** Motif décoratif dérivé du numéro de série : aperçu de démonstration, pas un vrai QR Code. */
function motif(texte: string): boolean[] {
  let h = 2166136261;
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619);
  const cases: boolean[] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const r = estRepere(x, y);
      if (r !== null) {
        cases.push(r);
        continue;
      }
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      cases.push((h & 1) === 1);
    }
  }
  return cases;
}

export function QrCodeDialog({
  open,
  onOpenChange,
  nom,
  numeroSerie,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  nom: string;
  numeroSerie: string;
}) {
  const cases = motif(numeroSerie);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">QR Code — {nom}</DialogTitle>
          <DialogDescription className="text-base">
            Aperçu de démonstration (non scannable). L'étiquette à coller sur l'équipement viendra plus tard.
          </DialogDescription>
        </DialogHeader>
        <svg
          viewBox={`-2 -2 ${N + 4} ${N + 4}`}
          className="mx-auto w-full max-w-60 rounded-lg border-2 border-primary bg-card text-primary"
          role="img"
          aria-label={`QR Code de démonstration pour ${nom}`}
          shapeRendering="crispEdges"
        >
          {cases.map((plein, i) =>
            plein ? <rect key={i} x={i % N} y={Math.floor(i / N)} width={1} height={1} fill="currentColor" /> : null,
          )}
        </svg>
        <p className="text-center font-mono text-base font-semibold">{numeroSerie}</p>
      </DialogContent>
    </Dialog>
  );
}
