import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { preparerPhoto } from "@/lib/images";
import { useLiensPhotos } from "@/lib/store";
import { libelleCompression, PHOTO_POIDS_MAX, PHOTOS_MAX } from "@/lib/traite";

/** Photo en plein écran, avec un gros bouton fermer. */
function PleinEcran({ image, titre, onFermer }: { image: string | null; titre: string; onFermer: () => void }) {
  return (
    <DialogPrimitive.Root open={image !== null} onOpenChange={(o) => !o && onFermer()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 p-2 focus:outline-hidden" onClick={onFermer}>
          <DialogPrimitive.Title className="sr-only">{titre}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Photo affichée en plein écran.</DialogPrimitive.Description>
          {image && <img src={image} alt={titre} className="max-h-full max-w-full object-contain" />}
          <DialogPrimitive.Close className="absolute right-3 top-3 flex h-14 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 font-display text-xl font-bold text-black focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white">
            <X className="size-7" aria-hidden />
            Fermer
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

const VIGNETTE = "size-24 overflow-hidden rounded-xl border-2 border-border bg-muted focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring";

function Vignettes({ chemins, actif = true }: { chemins: string[]; actif?: boolean }) {
  const { liens, erreur } = useLiensPhotos(chemins, actif);
  const [ouverte, setOuverte] = useState<string | null>(null);
  if (erreur) return <p className="text-muted-foreground">Les photos n'ont pas pu être chargées. Vérifiez le réseau.</p>;
  return (
    <>
      <ul className="flex flex-wrap gap-2" aria-label="Photos de l'intervention">
        {chemins.map((chemin, n) => {
          const lien = liens[chemin];
          return (
            <li key={chemin}>
              {lien ? (
                <button type="button" className={VIGNETTE} onClick={() => setOuverte(lien)} aria-label={`Agrandir la photo ${n + 1}`}>
                  <img src={lien} alt={`Photo ${n + 1}`} width={96} height={96} loading="lazy" className="size-full object-cover" />
                </button>
              ) : (
                <span className={VIGNETTE + " block animate-pulse"} role="status" aria-label="Chargement de la photo" />
              )}
            </li>
          );
        })}
      </ul>
      <PleinEcran image={ouverte} titre="Photo de l'intervention" onFermer={() => setOuverte(null)} />
    </>
  );
}

/** Miniatures des photos enregistrées d'une intervention ; un appui ouvre la photo en plein écran. */
export function PhotosIntervention({ chemins }: { chemins: string[] }) {
  if (chemins.length === 0) return null;
  return <Vignettes chemins={chemins} />;
}

/** Bouton "Photos (n)" du secrétariat : ouvre le détail des photos de l'intervention. */
export function BoutonPhotos({ chemins, compact }: { chemins: string[]; compact?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  if (chemins.length === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className={compact ? "tap tap-outline min-h-11 whitespace-nowrap px-3 text-base" : "tap tap-outline w-full"}
        aria-label={`Voir les ${chemins.length} photo${chemins.length > 1 ? "s" : ""} de l'intervention`}
      >
        <Camera className={compact ? "size-5" : "size-6"} aria-hidden />
        Photos ({chemins.length})
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle className="font-display text-2xl">Photos de l'intervention</DialogTitle>
          <DialogDescription className="text-base">Appuyez sur une photo pour l'agrandir.</DialogDescription>
          <Vignettes chemins={chemins} actif={ouvert} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Photo choisie dans le formulaire : compressée tout de suite, envoyée à l'enregistrement. */
export type PhotoChoisie = { id: string; image: Blob; apercu: string; /** Emplacement une fois envoyée. */ chemin?: string };

type Props = {
  photos: PhotoChoisie[];
  onChange: (maj: (avant: PhotoChoisie[]) => PhotoChoisie[]) => void;
  /** Prévient quand des photos sont en cours de compression : l'envoi doit attendre. */
  onPreparation?: (enCours: boolean) => void;
  disabled?: boolean;
  /** Photos déjà enregistrées sur l'intervention (modification) : elles comptent dans le maximum. */
  dejaPrises?: number;
};

export function SelecteurPhotos({ photos, onChange, onPreparation, disabled, dejaPrises = 0 }: Props) {
  const fichier = useRef<HTMLInputElement>(null);
  // Avancement de l'allègement : rang de la photo en cours sur le nombre choisi, null au repos.
  const [avancement, setAvancement] = useState<{ rang: number; total: number } | null>(null);
  const enCours = avancement !== null;
  const [ouverte, setOuverte] = useState<string | null>(null);
  const places = PHOTOS_MAX - photos.length - dejaPrises;

  async function ajouter(choisis: File[]) {
    if (choisis.length > places) toast.error(`${PHOTOS_MAX} photos au plus par intervention.`);
    const retenus = choisis.slice(0, places);
    onPreparation?.(true);
    const ajoutees: PhotoChoisie[] = [];
    try {
      for (const [n, f] of retenus.entries()) {
        setAvancement({ rang: n + 1, total: retenus.length });
        // Allégée avant d'entrer dans le brouillon de l'appareil, donc aussi avant l'envoi.
        const image = await preparerPhoto(f);
        if (image.size > PHOTO_POIDS_MAX) {
          toast.error("Cette photo est trop lourde et n'a pas pu être allégée sur cet appareil : elle n'est pas ajoutée.");
          continue;
        }
        ajoutees.push({ id: crypto.randomUUID(), image, apercu: URL.createObjectURL(image) });
      }
    } finally {
      if (ajoutees.length > 0) onChange((avant) => [...avant, ...ajoutees].slice(0, Math.max(0, PHOTOS_MAX - dejaPrises)));
      setAvancement(null);
      onPreparation?.(false);
    }
  }

  return (
    <section className="panel p-4">
      <h2 className="text-2xl font-bold">
        Photos <span className="font-sans text-base font-normal text-muted-foreground">(optionnel, max {PHOTOS_MAX})</span>
      </h2>
      {photos.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-3" aria-label="Photos ajoutées">
          {photos.map((p, n) => (
            <li key={p.id} className="relative">
              <button type="button" className={VIGNETTE} onClick={() => setOuverte(p.apercu)} aria-label={`Agrandir la photo ${n + 1}`}>
                <img src={p.apercu} alt={`Photo ${n + 1}`} width={96} height={96} className="size-full object-cover" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  URL.revokeObjectURL(p.apercu);
                  onChange((avant) => avant.filter((x) => x.id !== p.id));
                }}
                aria-label={`Retirer la photo ${n + 1}`}
                className="absolute -right-2 -top-2 flex size-11 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow-card focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
              >
                <X className="size-6" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => fichier.current?.click()} disabled={disabled || enCours || places <= 0}>
        {enCours ? <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden /> : <ImagePlus className="size-7 shrink-0" aria-hidden />}
        <span aria-live="polite">{avancement ? libelleCompression(avancement.rang, avancement.total) : places <= 0 ? `${PHOTOS_MAX} photos au plus` : "Prendre / Ajouter une photo"}</span>
      </button>
      <p className="mt-2 text-sm text-muted-foreground">{dejaPrises > 0 ? "Les photos sont allégées avant l'envoi." : "Les photos sont allégées avant l'envoi et gardées dans le brouillon sur cet appareil."}</p>
      <input
        ref={fichier}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Photo de l'intervention"
        onChange={(e) => {
          const choisis = [...(e.target.files ?? [])];
          e.target.value = "";
          if (choisis.length > 0) void ajouter(choisis);
        }}
      />
      <PleinEcran image={ouverte} titre="Photo ajoutée" onFermer={() => setOuverte(null)} />
    </section>
  );
}
