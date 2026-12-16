import { useEffect, useId, useRef, useState } from "react";

type Mode = "qr" | "code-barres";

/**
 * Flux caméra avec lecture de QR codes ou de codes-barres (html5-qrcode, chargé dans le
 * navigateur uniquement). `onScan` renvoie true quand le code est accepté : la lecture s'arrête.
 */
export function CameraScanner({ mode, onScan }: { mode: Mode; onScan: (texte: string) => boolean }) {
  const id = useId();
  const rappel = useRef(onScan);
  rappel.current = onScan;
  const [etat, setEtat] = useState<"demarrage" | "actif" | "erreur">("demarrage");

  useEffect(() => {
    let annule = false;
    let fini = false;
    let refuse = "";
    let arreter: (() => Promise<void>) | null = null;

    void (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import("html5-qrcode");
        if (annule) return;
        const formats =
          mode === "qr"
            ? [F.QR_CODE]
            : [F.CODE_128, F.CODE_39, F.CODE_93, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.ITF, F.CODABAR, F.DATA_MATRIX, F.QR_CODE];
        const scanner = new Html5Qrcode(id, { formatsToSupport: formats, verbose: false });
        arreter = async () => {
          try {
            if (scanner.isScanning) await scanner.stop();
            scanner.clear();
          } catch {
            // caméra déjà arrêtée
          }
        };
        await scanner.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (largeur, hauteur) => {
              const cote = Math.floor(Math.min(largeur, hauteur) * 0.8);
              return mode === "qr" ? { width: cote, height: cote } : { width: Math.floor(largeur * 0.9), height: Math.floor(cote * 0.55) };
            },
          },
          (texte) => {
            if (fini || texte === refuse) return;
            if (rappel.current(texte)) {
              fini = true;
              void arreter?.();
            } else {
              refuse = texte;
            }
          },
          () => {
            // image sans code lisible : on continue
          },
        );
        if (annule) await arreter();
        else setEtat("actif");
      } catch {
        if (!annule) setEtat("erreur");
      }
    })();

    return () => {
      annule = true;
      void arreter?.();
    };
  }, [id, mode]);

  return (
    <div>
      <div className="relative mx-auto w-full max-w-sm overflow-hidden rounded-xl bg-primary">
        <div id={id} className="min-h-56 w-full [&_video]:block [&_video]:w-full" />
        {etat !== "actif" && (
          <p
            role={etat === "erreur" ? "alert" : "status"}
            className="absolute inset-0 flex items-center justify-center p-5 text-center text-lg font-semibold text-primary-foreground"
          >
            {etat === "demarrage"
              ? "Ouverture de la caméra…"
              : "Caméra indisponible. Autorisez l'accès à la caméra pour ce site dans les réglages du navigateur, puis rouvrez le scanner."}
          </p>
        )}
      </div>
    </div>
  );
}
