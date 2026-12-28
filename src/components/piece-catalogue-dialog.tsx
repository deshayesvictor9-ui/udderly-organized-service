import { Barcode } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CameraScanner } from "@/components/camera-scanner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CodeBarresDejaPris } from "@/lib/donnees";
import { useStore } from "@/lib/store";
import { formaterAnciennesRefs, type LigneCatalogue, type PieceCatalogue } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Pièce à modifier ; absente pour un ajout. */
  piece?: PieceCatalogue;
  /** Code-barres scanné et inconnu : pré-remplit la référence unique. */
  codeInconnu?: string;
  /** Pièce créée depuis une intervention : référence et code-barres partagent la même saisie. */
  nouvelle?: { reference: string; designation: string };
  onEnregistree?: (piece: LigneCatalogue) => void;
  /** Sans réseau : la saisie est rendue quand même, pour ne pas bloquer l'intervention en cours. */
  onHorsLigne?: (piece: LigneCatalogue) => void;
};

/** Ajout ou modification d'une pièce du catalogue (code-barres, référence, désignation). */
export function PieceCatalogueDialog({ open, onOpenChange, piece: pieceDonnee, codeInconnu, nouvelle, onEnregistree, onHorsLigne }: Props) {
  const { enregistrerPieceCatalogue, chercherDoublonPiece } = useStore();
  // Doublon trouvé à l'ajout, et fiche existante ouverte à la demande.
  const [doublon, setDoublon] = useState<PieceCatalogue | null>(null);
  const [ouverte, setOuverte] = useState<PieceCatalogue | undefined>(undefined);
  const piece = pieceDonnee ?? ouverte;
  const [codeBarres, setCodeBarres] = useState("");
  const [reference, setReference] = useState("");
  const [designation, setDesignation] = useState("");
  const [anciennes, setAnciennes] = useState("");
  const [scan, setScan] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const inconnu = codeInconnu !== undefined && !ouverte;
  const saisieUnique = !piece && (inconnu || nouvelle !== undefined);

  useEffect(() => {
    if (!open) return;
    setCodeBarres(pieceDonnee?.codeBarres ?? codeInconnu ?? "");
    setReference(pieceDonnee?.reference ?? nouvelle?.reference ?? codeInconnu ?? "");
    setDesignation(pieceDonnee?.designation ?? nouvelle?.designation ?? "");
    setAnciennes(pieceDonnee?.anciennesRefs ?? "");
    setScan(false);
    setDoublon(null);
    setOuverte(undefined);
  }, [open, pieceDonnee, codeInconnu, nouvelle]);

  function ouvrirFiche(p: PieceCatalogue) {
    setOuverte(p);
    setCodeBarres(p.codeBarres);
    setReference(p.reference);
    setDesignation(p.designation);
    setAnciennes(p.anciennesRefs ?? "");
    setDoublon(null);
    setScan(false);
  }

  async function valider(e: FormEvent) {
    e.preventDefault();
    const saisie = { codeBarres: saisieUnique ? reference.trim() : codeBarres.trim(), reference: reference.trim(), designation: designation.trim(), anciennesRefs: formaterAnciennesRefs(anciennes) };
    if (!saisie.codeBarres || !saisie.reference) return;
    setEnCours(true);
    try {
      if (!piece) {
        const existante = await chercherDoublonPiece(saisie.reference, saisie.codeBarres);
        if (existante) {
          setDoublon(existante);
          return;
        }
      }
      await enregistrerPieceCatalogue({ ...(piece ? { id: piece.id } : {}), ...saisie });
      toast.success(piece ? "Pièce modifiée" : `${saisie.reference} ajoutée au catalogue`);
      onOpenChange(false);
      onEnregistree?.(saisie);
    } catch (erreur) {
      if (erreur instanceof CodeBarresDejaPris) {
        toast.error("Ce code-barres est déjà utilisé par une autre pièce du catalogue.");
      } else if (onHorsLigne) {
        toast.error("Pas de réseau : la pièce n'a pas été ajoutée au catalogue, mais elle est dans l'intervention.");
        onOpenChange(false);
        onHorsLigne(saisie);
      } else {
        toast.error("Enregistrement impossible. Vérifiez le réseau et réessayez.");
      }
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {ouverte ? "Modifier la pièce" : inconnu ? "Code-barres inconnu — Ajouter au catalogue" : nouvelle ? "Créer une nouvelle pièce" : piece ? "Modifier la pièce" : "Ajouter une pièce"}
          </DialogTitle>
          <DialogDescription className="text-base">
            {ouverte
              ? "Fiche déjà au catalogue : ne changez son nom que si c'est voulu."
              : inconnu
              ? "La référence est pré-remplie avec le code scanné. Ajoutez la désignation : la pièce sera reconnue au prochain scan."
              : nouvelle
                ? "Une seule saisie pour la référence et le code-barres. La pièce est ajoutée au catalogue et à l'intervention."
                : "Le code-barres du sachet permet de retrouver la pièce d'un simple scan."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          {!saisieUnique && <div className={ETIQUETTE}>
            <label htmlFor="catalogue-code">
              Code-barres{nouvelle && <span className="font-normal text-muted-foreground"> (optionnel)</span>}
            </label>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <input
                id="catalogue-code"
                className="field font-mono font-normal read-only:bg-muted"
                value={codeBarres}
                onChange={(e) => setCodeBarres(e.target.value)}
                maxLength={200}
                readOnly={inconnu}
                autoComplete="off"
                required={!nouvelle}
              />
              {!inconnu && (
                <button
                  type="button"
                  className="tap tap-outline aspect-square shrink-0 px-0"
                  aria-label="Scanner le code-barres du sachet"
                  aria-pressed={scan}
                  onClick={() => setScan((s) => !s)}
                >
                  <Barcode className="size-7" aria-hidden />
                </button>
              )}
            </div>
          </div>}
          {scan && (
            <CameraScanner
              mode="code-barres"
              onScan={(texte) => {
                const code = texte.trim();
                if (!code) return false;
                if (saisieUnique) setReference(code);
                else setCodeBarres(code);
                setScan(false);
                return true;
              }}
            />
          )}
          <div className={ETIQUETTE}>
            <label htmlFor="catalogue-reference">{saisieUnique ? "Référence / Code-barres" : "Référence pièce"}</label>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <input
              id="catalogue-reference"
              className="field font-mono font-normal"
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setDoublon(null);
              }}
              maxLength={200}
              autoComplete="off"
              required
            />
            {saisieUnique && (
              <button type="button" className="tap tap-outline aspect-square shrink-0 px-0" aria-label="Scanner le code-barres du sachet" aria-pressed={scan} onClick={() => setScan((s) => !s)}>
                <Barcode className="size-7" aria-hidden />
              </button>
            )}
            </div>
          </div>
          <label className={ETIQUETTE}>
            Désignation
            <input className="field font-normal" value={designation} onChange={(e) => setDesignation(e.target.value)} maxLength={300} autoComplete="off" />
          </label>
          <label className={ETIQUETTE}>
            <span>
              Ancienne(s) référence(s) <span className="font-normal text-muted-foreground">(optionnel)</span>
            </span>
            <input
              className="field font-mono font-normal"
              value={anciennes}
              onChange={(e) => setAnciennes(e.target.value)}
              maxLength={1000}
              autoComplete="off"
              placeholder="Ex: 90128130, 1790128130"
            />
            <span className="text-sm font-normal text-muted-foreground">Séparées par des virgules. Une ancienne référence saisie en intervention sera signalée et comptée avec la nouvelle.</span>
          </label>
          {doublon && (
            <div role="alert" className="flex flex-col gap-2 rounded-xl border-2 border-destructive p-3">
              <p className="font-semibold text-destructive-text">Cette référence existe déjà au catalogue :</p>
              <p className="break-words">
                <span className="font-semibold">{doublon.designation || "Sans désignation"}</span> · réf. <span className="font-mono">{doublon.reference}</span>
              </p>
              <p className="text-sm text-muted-foreground">Rien n'a été modifié.</p>
              {(nouvelle || codeInconnu !== undefined) && onEnregistree && (
                <button
                  type="button"
                  className="tap tap-primary w-full"
                  onClick={() => {
                    onOpenChange(false);
                    onEnregistree(doublon);
                  }}
                >
                  Utiliser cette pièce
                </button>
              )}
              <button type="button" className="tap tap-outline w-full" onClick={() => ouvrirFiche(doublon)}>
                Ouvrir la fiche existante
              </button>
            </div>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : ouverte ? "Enregistrer" : inconnu || nouvelle ? "Ajouter au catalogue et à l'intervention" : piece ? "Enregistrer" : "Ajouter"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
