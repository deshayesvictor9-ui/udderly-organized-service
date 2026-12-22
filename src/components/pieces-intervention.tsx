import { ArrowRight, Barcode, Check, CopyPlus, Minus, Pencil, Plus, ScanBarcode, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChampSuggere } from "@/components/champ-suggere";
import { PieceCatalogueDialog } from "@/components/piece-catalogue-dialog";
import { RecherchePieces } from "@/components/recherche-pieces";
import { ScanPieceDialog } from "@/components/qr-dialogs";
import { usePreferences } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import {
  ajouterPieceScannee,
  AUTRE_EQUIPEMENT,
  BADGE_PIECE_MOINS_UN_AN,
  ciblePiece,
  etatPiece,
  normaliserReference,
  preRemplissagePiece,
  quantiteAjustee,
  rappelPosePrecedente,
  remplacementDe,
  trouverParCodeBarres,
  type ContextePieces,
  type Piece,
} from "@/lib/traite";

const PIECE_VIDE: Piece = { reference: "", designation: "", quantite: 1, aRecommander: false };
const ICONE = "flex size-10 shrink-0 items-center justify-center rounded-lg focus-visible:outline-3 focus-visible:outline-ring";
const CASE = "flex min-h-10 cursor-pointer items-center gap-1.5 text-sm font-semibold";

/** Pastille "Ancienne réf → remplacée par ..." quand la référence tapée figure dans les anciennes références d'une pièce. */
function AncienneReference({ reference, onAppliquer }: { reference: string; onAppliquer: (piece: { reference: string; designation: string }) => void }) {
  const { catalogue } = useStore();
  const nouvelle = remplacementDe(catalogue, reference);
  if (!nouvelle) return null;
  return (
    <div role="status" className="flex flex-col gap-1.5 rounded-lg border-2 border-accent bg-accent/15 p-2 text-sm font-normal">
      <p className="leading-snug">
        Ancienne réf → remplacée par <span className="break-all font-mono font-bold">{nouvelle.reference}</span>
        {nouvelle.designation && ` (${nouvelle.designation})`}
      </p>
      <button type="button" className="tap-sm tap-primary w-full" onClick={() => onAppliquer(nouvelle)}>
        <ArrowRight className="size-4 shrink-0" aria-hidden />
        Utiliser la nouvelle référence
      </button>
    </div>
  );
}

/**
 * Sélecteur de pièces partagé par « Nouvelle intervention », la modification et « Marquer fait » (Préventifs) :
 * scan d'un sachet, recherche dans le catalogue, saisie à la main, quantité, plusieurs lignes compactes.
 * `contexte` (intervention) : robots cochés, date et historique ; chaque pièce est rattachée à un robot, et la garantie
 * « pièce de moins d'un an » est recalculée à chaque changement de robot ou de date.
 * `garantie` (sans contexte) : le robot est sous garantie constructeur ; chaque pièce la suit tant que sa case n'a pas été touchée.
 */
export function SelecteurPieces({ pieces, onChange, garantie, prefixe = "piece", contexte }: { pieces: Piece[]; onChange: (pieces: Piece[]) => void; garantie: boolean; prefixe?: string; contexte?: ContextePieces }) {
  const { catalogue } = useStore();
  const { preferences } = usePreferences();
  // Scan d'un sachet : `ligne` vaut le numéro de la ligne à remplir, ou null pour une nouvelle pièce.
  const [scan, setScan] = useState<{ ligne: number | null } | null>(null);
  const [inconnu, setInconnu] = useState<{ code: string; ligne: number | null } | null>(null);
  // « Créer une nouvelle pièce » depuis la recherche : texte tapé, rangé en référence ou en nom.
  const [creation, setCreation] = useState<{ reference: string; designation: string } | null>(null);
  // Lignes dont la référence et la désignation sont ouvertes à la saisie (crayon, ou saisie à la main).
  const [ouvertes, setOuvertes] = useState<ReadonlySet<number>>(new Set());

  // Cibles possibles d'une pièce : les robots cochés, puis « Autre » s'il l'est.
  const cibles: { id: string | null; nom: string }[] = contexte ? [...contexte.robots.map((r) => ({ id: r.id as string | null, nom: r.nom })), ...(contexte.autre ? [{ id: null, nom: "Autre" }] : [])] : [];
  const majPiece = (index: number, patch: Partial<Piece>) => onChange(pieces.map((x, n) => (n === index ? { ...x, ...patch } : x)));
  /** Changer de robot relance la vérification « moins d'un an » : la case Garantie reprend la valeur automatique. */
  const changerRobot = (index: number, equipementId: string | null) =>
    onChange(
      pieces.map((x, n) => {
        if (n !== index) return x;
        const { sousGarantie: _manuelle, ...reste } = x;
        return { ...reste, equipementId };
      }),
    );
  const basculer = (index: number, ouverte: boolean) =>
    setOuvertes((avant) => {
      const apres = new Set(avant);
      if (ouverte) apres.add(index);
      else apres.delete(index);
      return apres;
    });

  /** Pièce reconnue : nouvelle ligne, ou +1 sur la ligne qui porte déjà cette référence (d'abord sur le robot qui ne l'a pas encore). */
  function ajouterPiece(piece: { reference: string; designation: string }, ligne: number | null) {
    const resultat = ajouterPieceScannee(pieces, piece, preferences.recommanderParDefaut, ligne ?? undefined, contexte);
    onChange(resultat.pieces);
    if (resultat.quantite !== null) toast.success(`${piece.reference} : quantité passée à ${resultat.quantite}`);
    else if (resultat.cible !== undefined) toast.success(`${piece.reference} ajoutée — ${cibles.find((c) => c.id === resultat.cible)?.nom ?? ""}`);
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
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="tap-sm tap-primary" onClick={() => setScan({ ligne: null })}>
          <ScanBarcode className="size-5 shrink-0" aria-hidden />
          Scanner un sachet
        </button>
        <button
          type="button"
          className="tap-sm tap-outline border-dashed"
          onClick={() => {
            setOuvertes(new Set([...ouvertes, pieces.length]));
            onChange([...pieces, { ...PIECE_VIDE, aRecommander: preferences.recommanderParDefaut }]);
          }}
        >
          <Plus className="size-5 shrink-0" aria-hidden />
          Saisir à la main
        </button>
      </div>
      <RecherchePieces pieces={pieces} prefixe={prefixe} onAjouter={(piece) => ajouterPiece(piece, null)} onCreer={(texte) => setCreation(preRemplissagePiece(texte))} />
      {pieces.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Aucune pièce pour l'instant.</p>}
      <ul className="mt-2 flex flex-col gap-1.5">
        {pieces.map((p, n) => {
          const etat = contexte ? etatPiece(p, contexte) : null;
          const sousGarantie = etat ? etat.sousGarantie : (p.sousGarantie ?? garantie);
          const saisie = ouvertes.has(n) || !p.reference.trim();
          const ref = normaliserReference(p.reference);
          // « + Autre robot » : proposé tant qu'une cible cochée ne porte pas encore cette référence.
          const prises = contexte ? new Set(pieces.filter((x) => normaliserReference(x.reference) === ref).map((x) => ciblePiece(x, contexte))) : new Set<string | null>();
          const libre = cibles.length > 1 && ref ? cibles.find((c) => !prises.has(c.id)) : undefined;
          return (
            <li key={n} className="rounded-lg border border-border bg-background px-2 py-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
                <p className="min-w-0 py-1 text-sm leading-tight">
                  <span className="sr-only">Pièce {n + 1} : </span>
                  {p.reference.trim() ? <span className="break-all font-mono font-bold">{p.reference}</span> : <span className="font-semibold text-muted-foreground">Nouvelle pièce</span>}
                  {p.designation.trim() && <span className="text-muted-foreground"> · {p.designation}</span>}
                  {etat && cibles.length === 1 && <span className="ml-1.5 inline-block rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold">{etat.equipementId ? etat.robot : AUTRE_EQUIPEMENT}</span>}
                </p>
                <div className="flex">
                  <button type="button" className={ICONE + " text-primary hover:bg-secondary"} aria-label={`Modifier la référence de la pièce ${n + 1}`} aria-expanded={saisie} onClick={() => basculer(n, !ouvertes.has(n))}>
                    {saisie && p.reference.trim() ? <Check className="size-5" aria-hidden /> : <Pencil className="size-5" aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className={ICONE + " text-destructive hover:bg-destructive/10"}
                    aria-label={`Supprimer la pièce ${n + 1}`}
                    onClick={() => {
                      setOuvertes(new Set());
                      onChange(pieces.filter((_, k) => k !== n));
                    }}
                  >
                    <Trash2 className="size-5" aria-hidden />
                  </button>
                </div>
              </div>

              {saisie && (
                <div className="mb-1.5 grid gap-1.5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
                      <ChampSuggere
                        id={`${prefixe}-ref-${n}`}
                        className="field-sm font-mono"
                        value={p.reference}
                        onChange={(reference) => majPiece(n, { reference })}
                        catalogue={catalogue}
                        onChoisir={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })}
                        aria-label={`Référence de la pièce ${n + 1}`}
                        placeholder="Référence"
                      />
                      <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label={`Scanner le code-barres de la pièce ${n + 1}`} onClick={() => setScan({ ligne: n })}>
                        <Barcode className="size-5" aria-hidden />
                      </button>
                    </div>
                    <AncienneReference reference={p.reference} onAppliquer={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })} />
                  </div>
                  <ChampSuggere
                    id={`${prefixe}-designation-${n}`}
                    className="field-sm"
                    value={p.designation}
                    onChange={(designation) => majPiece(n, { designation })}
                    catalogue={catalogue}
                    onChoisir={(c) => majPiece(n, { reference: c.reference, designation: c.designation || p.designation })}
                    aria-label={`Désignation de la pièce ${n + 1} (optionnelle)`}
                    placeholder="Désignation (optionnelle)"
                  />
                </div>
              )}

              {etat?.posePrecedente && (
                <p role="status" className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold " + (sousGarantie ? "bg-warranty text-warranty-foreground" : "border border-warranty text-foreground")}>
                    <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
                    {sousGarantie ? `${BADGE_PIECE_MOINS_UN_AN} • Garantie` : `${BADGE_PIECE_MOINS_UN_AN} (garantie décochée)`}
                  </span>
                  <span className="text-muted-foreground">{rappelPosePrecedente(etat.posePrecedente, etat.robot)}</span>
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {etat && cibles.length > 1 && (
                  <div role="radiogroup" aria-label={`Robot de la pièce ${n + 1}`} className="flex flex-wrap gap-1">
                    {cibles.map((c) => {
                      const choisie = etat.equipementId === c.id;
                      return (
                        <button
                          key={c.id ?? "autre"}
                          type="button"
                          role="radio"
                          aria-checked={choisie}
                          onClick={() => changerRobot(n, c.id)}
                          className={"min-h-9 rounded-full border-2 px-2.5 text-xs font-bold focus-visible:outline-3 focus-visible:outline-ring " + (choisie ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")}
                        >
                          {c.nom}
                        </button>
                      );
                    })}
                  </div>
                )}
                {/* − s'arrête à 1 : seule la corbeille retire la pièce. Le nombre reste saisissable au clavier. */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="tap-sm tap-outline aspect-square px-0 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={`Retirer 1 à la quantité de la pièce ${n + 1}`}
                    disabled={!(p.quantite > 1)}
                    onClick={() => majPiece(n, { quantite: quantiteAjustee(p.quantite, -1) })}
                  >
                    <Minus className="size-5" aria-hidden />
                  </button>
                  <input
                    id={`${prefixe}-quantite-${n}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    aria-label={`Quantité de la pièce ${n + 1}`}
                    className="field-sm w-14 px-1 text-center font-display text-lg font-bold"
                    value={p.quantite || ""}
                    onChange={(e) => majPiece(n, { quantite: Math.max(0, Math.round(Number(e.target.value)) || 0) })}
                    onBlur={() => !(p.quantite >= 1) && majPiece(n, { quantite: 1 })}
                  />
                  <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label={`Ajouter 1 à la quantité de la pièce ${n + 1}`} onClick={() => majPiece(n, { quantite: quantiteAjustee(p.quantite, 1) })}>
                    <Plus className="size-5" aria-hidden />
                  </button>
                </div>
                <label className={CASE}>
                  <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-primary" checked={sousGarantie} onChange={(e) => majPiece(n, { sousGarantie: e.target.checked })} />
                  Garantie
                </label>
                <label className={CASE}>
                  <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-primary" checked={p.aRecommander} onChange={(e) => majPiece(n, { aRecommander: e.target.checked })} />
                  À commander
                </label>
                {libre && (
                  <button
                    type="button"
                    className="flex min-h-9 items-center gap-1 rounded px-1 text-xs font-semibold text-primary underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-ring"
                    aria-label={`Ajouter la pièce ${n + 1} sur un autre robot`}
                    onClick={() => onChange([...pieces, { reference: p.reference, designation: p.designation, quantite: 1, aRecommander: p.aRecommander, equipementId: libre.id }])}
                  >
                    <CopyPlus className="size-4 shrink-0" aria-hidden />
                    Autre robot
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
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
        <PieceCatalogueDialog
          open={creation !== null}
          onOpenChange={(o) => !o && setCreation(null)}
          {...(creation ? { nouvelle: creation } : {})}
          onEnregistree={(piece) => ajouterPiece(piece, null)}
          onHorsLigne={(piece) => ajouterPiece(piece, null)}
        />
      </div>
    </>
  );
}
