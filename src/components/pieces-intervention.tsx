import { ArrowRight, Barcode, Plus, ScanBarcode, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChampSuggere } from "@/components/champ-suggere";
import { PieceCatalogueDialog } from "@/components/piece-catalogue-dialog";
import { ScanPieceDialog } from "@/components/qr-dialogs";
import { usePreferences } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { ajouterPieceScannee, remplacementDe, trouverParCodeBarres, type Piece } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const PIECE_VIDE: Piece = { reference: "", designation: "", quantite: 1, aRecommander: false };

/** Pastille "Ancienne réf → remplacée par ..." quand la référence tapée figure dans les anciennes références d'une pièce. */
function AncienneReference({ reference, onAppliquer }: { reference: string; onAppliquer: (piece: { reference: string; designation: string }) => void }) {
  const { catalogue } = useStore();
  const nouvelle = remplacementDe(catalogue, reference);
  if (!nouvelle) return null;
  return (
    <div role="status" className="flex flex-col gap-2 rounded-xl border-2 border-accent bg-accent/15 p-2.5 font-normal">
      <p className="leading-snug">
        Ancienne réf → remplacée par <span className="break-all font-mono font-bold">{nouvelle.reference}</span>
        {nouvelle.designation && ` (${nouvelle.designation})`}
      </p>
      <button type="button" className="tap tap-primary min-h-12 w-full text-base" onClick={() => onAppliquer(nouvelle)}>
        <ArrowRight className="size-5 shrink-0" aria-hidden />
        Utiliser la nouvelle référence
      </button>
    </div>
  );
}

/**
 * Sélecteur de pièces partagé par « Nouvelle intervention » et « Marquer fait » (Préventifs) :
 * scan d'un sachet, recherche par référence ou désignation dans le catalogue, ajout d'une pièce absente, quantité, plusieurs lignes.
 * `garantie` : le robot est sous garantie à la date de l'intervention ; chaque pièce la suit tant que sa case n'a pas été touchée.
 */
export function SelecteurPieces({ pieces, onChange, garantie, prefixe = "piece" }: { pieces: Piece[]; onChange: (pieces: Piece[]) => void; garantie: boolean; prefixe?: string }) {
  const { catalogue } = useStore();
  const { preferences } = usePreferences();
  // Scan d'un sachet : `ligne` vaut le numéro de la ligne à remplir, ou null pour une nouvelle pièce.
  const [scan, setScan] = useState<{ ligne: number | null } | null>(null);
  const [inconnu, setInconnu] = useState<{ code: string; ligne: number | null } | null>(null);

  const majPiece = (index: number, patch: Partial<Piece>) => onChange(pieces.map((x, n) => (n === index ? { ...x, ...patch } : x)));

  /** Pièce reconnue : nouvelle ligne, ou +1 sur la ligne qui porte déjà cette référence. */
  function ajouterPiece(piece: { reference: string; designation: string }, ligne: number | null) {
    const resultat = ajouterPieceScannee(pieces, piece, preferences.recommanderParDefaut, ligne ?? undefined);
    onChange(resultat.pieces);
    if (resultat.quantite !== null) toast.success(`${piece.reference} : quantité passée à ${resultat.quantite}`);
    else toast.success(`${piece.reference} ajoutée`);
  }

  function traiterCode(code: string, ligne: number | null) {
    const connue = trouverParCodeBarres(catalogue, code);
    if (connue) return ajouterPiece(connue, ligne);
    // Code inconnu, ou catalogue pas encore chargé (pas de réseau) : le technicien identifie la pièce,
    // qui rejoint l'intervention même si le catalogue n'a pas pu être mis à jour.
    setInconnu({ code, ligne });
  }

  return (
    <>
      <button type="button" className="tap tap-primary mt-3 min-h-16 w-full text-xl" onClick={() => setScan({ ligne: null })}>
        <ScanBarcode className="size-8" aria-hidden />
        Scanner un sachet
      </button>
      {pieces.length === 0 && <p className="mt-1 text-muted-foreground">Aucune pièce pour l'instant.</p>}
      <ul className="mt-3 flex flex-col gap-4">
        {pieces.map((p, n) => (
          <li key={n} className="rounded-xl border-2 border-border bg-background p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-lg font-bold">Pièce {n + 1}</span>
              <button
                type="button"
                className="flex size-12 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 focus-visible:outline-3 focus-visible:outline-ring"
                aria-label={`Supprimer la pièce ${n + 1}`}
                onClick={() => onChange(pieces.filter((_, k) => k !== n))}
              >
                <Trash2 className="size-6" aria-hidden />
              </button>
            </div>
            <div className="mt-1 grid gap-3 sm:grid-cols-[1fr_1.4fr_6.5rem]">
              <div className={ETIQUETTE}>
                <label htmlFor={`${prefixe}-ref-${n}`}>Référence pièce</label>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <ChampSuggere
                    id={`${prefixe}-ref-${n}`}
                    className="field font-mono font-normal"
                    value={p.reference}
                    onChange={(reference) => majPiece(n, { reference })}
                    catalogue={catalogue}
                    onChoisir={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })}
                  />
                  <button type="button" className="tap tap-outline shrink-0 px-0 aspect-square" aria-label={`Scanner le code-barres de la pièce ${n + 1}`} onClick={() => setScan({ ligne: n })}>
                    <Barcode className="size-7" aria-hidden />
                  </button>
                </div>
                <AncienneReference reference={p.reference} onAppliquer={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })} />
              </div>
              <div className={ETIQUETTE}>
                <label htmlFor={`${prefixe}-designation-${n}`}>
                  Désignation <span className="font-normal text-muted-foreground">(optionnelle)</span>
                </label>
                <ChampSuggere
                  id={`${prefixe}-designation-${n}`}
                  className="field font-normal"
                  value={p.designation}
                  onChange={(designation) => majPiece(n, { designation })}
                  catalogue={catalogue}
                  onChoisir={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })}
                />
              </div>
              <label className={ETIQUETTE}>
                Quantité
                <input type="number" inputMode="numeric" min={1} className="field font-normal" value={p.quantite} onChange={(e) => majPiece(n, { quantite: Number(e.target.value) })} />
              </label>
            </div>
            <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
              <input type="checkbox" className="bigcheck" checked={p.aRecommander} onChange={(e) => majPiece(n, { aRecommander: e.target.checked })} />
              À recommander
            </label>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
              <input type="checkbox" className="bigcheck" checked={p.sousGarantie ?? garantie} onChange={(e) => majPiece(n, { sousGarantie: e.target.checked })} />
              Garantie (à conserver)
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="tap tap-outline mt-4 w-full border-dashed" onClick={() => onChange([...pieces, { ...PIECE_VIDE, aRecommander: preferences.recommanderParDefaut }])}>
        <Plus className="size-7" aria-hidden />
        Ajouter une pièce
      </button>
      {/* Les fenêtres ci-dessous ont leur propre formulaire : leur validation ne doit pas valider le formulaire qui contient ce sélecteur. */}
      <div onSubmit={(e) => e.stopPropagation()}>
        <ScanPieceDialog
          open={scan !== null}
          onOpenChange={(o) => !o && setScan(null)}
          onReference={(code) => {
            const ligne = scan?.ligne ?? null;
            setScan(null);
            traiterCode(code, ligne);
          }}
        />
        <PieceCatalogueDialog
          open={inconnu !== null}
          onOpenChange={(o) => !o && setInconnu(null)}
          {...(inconnu ? { codeInconnu: inconnu.code } : {})}
          onEnregistree={(piece) => ajouterPiece(piece, inconnu?.ligne ?? null)}
          onHorsLigne={(piece) => ajouterPiece(piece, inconnu?.ligne ?? null)}
        />
      </div>
    </>
  );
}
