import { ArrowRight, Barcode, Check, Minus, Pencil, Plus, ScanBarcode, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChampSuggere } from "@/components/champ-suggere";
import { EmpruntPiece } from "@/components/emprunt-piece";
import { BasculeFacturation, TempsAFacturer } from "@/components/facturation";
import { PieceCatalogueDialog } from "@/components/piece-catalogue-dialog";
import { RecherchePieces } from "@/components/recherche-pieces";
import { ScanPieceDialog } from "@/components/scan-piece-dialog";
import { usePreferences } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import {
  ajouterPieceScannee,
  AUTRE_EQUIPEMENT,
  BADGE_PIECE_MOINS_UN_AN,
  BADGE_SOUS_SEUIL,
  formatMinutes,
  normaliserReference,
  pieceAFacturer,
  TEMPS_PIECE,
  type RegleFacturation,
  ciblePiece,
  etatPiece,
  grouperPieces,
  preRemplissagePiece,
  quantiteAjustee,
  formatDateCourte,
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
  const { catalogue } = useStore({ catalogue: true });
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
 * scan d'un sachet, recherche dans le catalogue, saisie à la main.
 * Une pièce ajoutée s'ouvre en grand (robots, quantité, cases) ; « Valider la pièce » la replie sur une petite ligne,
 * et la recherche sert à la suivante. Les lignes d'une même référence forment UNE pièce : une ligne par robot coché.
 * `contexte` (intervention) : robots cochés, date et historique ; la garantie « pièce de moins d'un an » est jugée robot par robot.
 * `garantie` (sans contexte) : le robot est sous garantie constructeur ; chaque pièce la suit tant que sa case n'a pas été touchée.
 */
export function SelecteurPieces({ pieces, onChange, garantie, prefixe = "piece", contexte, regle }: { pieces: Piece[]; onChange: (pieces: Piece[]) => void; garantie: boolean; prefixe?: string; contexte?: ContextePieces; /** Facturation sans contexte (« Marquer fait ») ; avec contexte, elle est dans `contexte.facturation`. */ regle?: RegleFacturation | undefined }) {
  const { catalogue, catalogueCharge, chercherPieceScannee } = useStore({ catalogue: true });
  const { preferences } = usePreferences();
  // Scan d'un sachet : `ligne` vaut le numéro de la ligne à remplir, ou null pour une nouvelle pièce.
  const [scan, setScan] = useState<{ ligne: number | null } | null>(null);
  const [inconnu, setInconnu] = useState<{ code: string; ligne: number | null } | null>(null);
  // « Créer une nouvelle pièce » depuis la recherche : texte tapé, rangé en référence ou en nom.
  const [creation, setCreation] = useState<{ reference: string; designation: string } | null>(null);
  // Pièces affichées en grand (repérées par leur première ligne) ; les autres sont validées, donc repliées.
  const [ouverts, setOuverts] = useState<readonly number[]>([]);
  // Lignes de la pièce dont la référence est en cours de saisie : gardées à part tant que la frappe n'est pas finie.
  const [saisieRef, setSaisieRef] = useState<readonly number[] | null>(null);

  // Cibles possibles d'une pièce : les robots cochés, puis « Autre » s'il l'est.
  const cibles: { id: string | null; nom: string }[] = contexte ? [...contexte.robots.map((r) => ({ id: r.id as string | null, nom: r.nom })), ...(contexte.autre ? [{ id: null, nom: "Autre" }] : [])] : [];
  const groupes = grouperPieces(pieces, saisieRef ?? []);
  const majPiece = (index: number, patch: Partial<Piece>) => onChange(pieces.map((x, n) => (n === index ? { ...x, ...patch } : x)));
  const majGroupe = (g: readonly number[], patch: Partial<Piece>) => onChange(pieces.map((x, n) => (g.includes(n) ? { ...x, ...patch } : x)));

  /** Retire des lignes en gardant le repère des pièces ouvertes (les numéros de ligne se décalent). */
  function retirer(lignes: readonly number[]) {
    const apres = (n: number) => n - lignes.filter((r) => r < n).length;
    const gardees = (g: readonly number[]) => g.filter((n) => !lignes.includes(n)).map(apres);
    setOuverts(ouverts.flatMap((o) => gardees(groupes.find((g) => g[0] === o) ?? []).slice(0, 1)));
    const saisie = gardees(saisieRef ?? []);
    setSaisieRef(saisie.length ? saisie : null);
    onChange(pieces.filter((_, n) => !lignes.includes(n)));
  }

  /** Coche ou décoche un robot pour une pièce : une ligne par robot, même quantité. Il en reste toujours au moins un. */
  function basculerRobot(g: readonly number[], cible: string | null) {
    if (!contexte) return;
    const dessus = g.filter((n) => ciblePiece(pieces[n]!, contexte) === cible);
    if (dessus.length > 0) {
      if (dessus.length === g.length) return void toast.info("Une pièce reste rattachée à au moins un robot.");
      return retirer(dessus);
    }
    const modele = pieces[g[0] ?? 0];
    if (!modele) return;
    if (saisieRef?.includes(g[0] ?? -1)) setSaisieRef([...saisieRef, pieces.length]);
    // Le choix de facturation suit la pièce ; le temps, lui, n'est jamais recopié (il serait compté deux fois).
    onChange([...pieces, { reference: modele.reference, designation: modele.designation, quantite: modele.quantite, aRecommander: modele.aRecommander, equipementId: cible, ...(modele.empruntA ? { empruntA: modele.empruntA } : {}), ...(modele.aFacturer === undefined ? {} : { aFacturer: modele.aFacturer }) }]);
  }

  /** Rouvre une pièce validée (appui sur sa ligne ou sur le crayon) ; les autres se replient. */
  function rouvrir(premiere: number) {
    setSaisieRef(null);
    setOuverts([premiere]);
  }

  /** « Valider la pièce » : elle se replie, et la recherche est prête pour la suivante. */
  function valider(g: readonly number[]) {
    if (!pieces[g[0] ?? -1]?.reference.trim()) return void toast.error("Indiquez la référence de la pièce, ou retirez-la.");
    setOuverts(ouverts.filter((o) => o !== g[0]));
    if (saisieRef?.includes(g[0] ?? -1)) setSaisieRef(null);
  }

  /** Pièce reconnue : nouvelle ligne, ou +1 sur la ligne qui porte déjà cette référence (d'abord sur le robot qui ne l'a pas encore). */
  function ajouterPiece(piece: { reference: string; designation: string }, ligne: number | null) {
    const resultat = ajouterPieceScannee(pieces, piece, preferences.recommanderParDefaut, ligne ?? undefined, contexte);
    let apres = resultat.pieces;
    // Scan depuis une pièce posée sur plusieurs robots : toutes ses lignes prennent la référence scannée.
    const remplie = ligne !== null && resultat.quantite === null ? apres[ligne] : undefined;
    const soeurs = remplie ? (groupes.find((g) => g.includes(ligne ?? -1)) ?? []) : [];
    if (remplie && soeurs.length > 1) apres = apres.map((x, n) => (soeurs.includes(n) ? { ...x, reference: remplie.reference, designation: remplie.designation } : x));
    // La pièce touchée s'ouvre seule ; les autres se replient.
    const touchee = apres.length > pieces.length ? pieces.length : apres.findIndex((x, n) => x !== pieces[n]);
    const groupe = grouperPieces(apres).find((g) => g.includes(touchee));
    setSaisieRef(null);
    setOuverts(groupe?.[0] !== undefined ? [groupe[0]] : []);
    onChange(apres);
    if (resultat.quantite !== null) toast.success(`${piece.reference} : quantité passée à ${resultat.quantite}`);
    else if (resultat.cible !== undefined) toast.success(`${piece.reference} ajoutée — ${cibles.find((c) => c.id === resultat.cible)?.nom ?? ""}`);
    else toast.success(`${piece.reference} ajoutée`);
  }

  async function traiterCode(code: string, ligne: number | null) {
    let connue = trouverParCodeBarres(catalogue, code);
    if (!connue && !catalogueCharge) {
      try { connue = (await chercherPieceScannee(code)) ?? undefined; }
      catch { /* Sans réseau, conserver l’identification manuelle existante. */ }
    }
    if (connue) return ajouterPiece(connue, ligne);
    // Code inconnu, ou catalogue pas encore chargé (pas de réseau) : le technicien identifie la pièce,
    // qui rejoint l'intervention même si le catalogue n'a pas pu être mis à jour.
    setInconnu({ code, ligne });
  }

  return (
    <>
      {pieces.some((p) => !p.reference.trim()) && <p role="alert" className="mt-2 text-destructive-text">Référence manquante : complétez chaque pièce ou supprimez sa ligne avant l’envoi.</p>}
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className="tap-sm tap-primary" onClick={() => setScan({ ligne: null })}>
          <ScanBarcode className="size-5 shrink-0" aria-hidden />
          Scanner un sachet
        </button>
        <button
          type="button"
          className="tap-sm tap-outline border-dashed"
          onClick={() => {
            setOuverts([pieces.length]);
            setSaisieRef([pieces.length]);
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
        {groupes.map((g, gi) => {
          const premiere = g[0] ?? 0;
          const p = pieces[premiere];
          if (!p) return null;
          const no = gi + 1;
          const lignes = g.map((n) => {
            const x = pieces[n] ?? p;
            const etat = contexte ? etatPiece(x, contexte) : null;
            const aFacturer = etat ? etat.aFacturer : regle ? pieceAFacturer(x, "robot", regle) : null;
            return { n, etat, aFacturer, sousGarantie: etat ? etat.sousGarantie : (x.sousGarantie ?? garantie) };
          });
          const facturation = contexte ? contexte.facturation : regle;
          const factureQuelquePart = lignes.some((l) => l.aFacturer === true);
          const minutesFacturees = facturation?.dureeComptee ? 0 : lignes.reduce((total, l) => total + (l.aFacturer ? (pieces[l.n]?.tempsFacturableMinutes ?? 0) : 0), 0);
          const enSaisie = saisieRef?.includes(premiere) ?? false;
          const ouverte = ouverts.includes(premiere) || enSaisie || !p.reference.trim();
          const robots = [...new Set(lignes.flatMap((l) => (l.etat ? [l.etat.equipementId ? l.etat.robot : AUTRE_EQUIPEMENT] : [])))];
          const garantieQuelquePart = lignes.some((l) => l.sousGarantie);
          // Même référence déjà posée sur ce robot depuis moins d'un an : signalé, sans bloquer.
          const dejaPosee = lignes.flatMap((l) => (l.etat?.posePrecedente ? [{ n: l.n, date: l.etat.posePrecedente, robot: l.etat.robot }] : []));
          const alerteDejaPosee = dejaPosee.map((d) => (
            <p key={d.n} role="alert" className="col-span-2 mb-1 flex items-start gap-1.5 rounded-lg border-2 border-warning bg-warning-soft px-2 py-1.5 text-sm font-semibold leading-snug text-warning-soft-foreground">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0">
                Déjà posée sur ce robot{cibles.length > 1 ? ` (${d.robot})` : ""} le {formatDateCourte(d.date)} — vérifier garantie pièce ou panne récurrente
              </span>
            </p>
          ));

          // Emprunt à un collègue (intervention seulement) : une icône discrète, la même sur la pièce repliée ou ouverte.
          const emprunt = contexte ? <EmpruntPiece no={no} preteur={p.empruntA ?? null} onChange={(empruntA) => majGroupe(g, { empruntA })} /> : null;

          if (!ouverte) {
            return (
              <li key={premiere} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-lg border border-border bg-background py-0.5 pl-2">
                {/* Un appui sur la ligne rouvre la pièce, comme le crayon. */}
                <button type="button" className="min-h-10 min-w-0 rounded-md text-left text-xs leading-snug hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" title="Modifier cette pièce" onClick={() => rouvrir(premiere)}>
                  <span className="sr-only">Pièce {no} : </span>
                  <span className="break-all font-mono font-bold">{p.reference}</span>
                  {p.designation.trim() && <span className="text-muted-foreground"> · {p.designation}</span>}
                  <span className="font-bold"> · × {g.reduce((total, n) => total + (pieces[n]?.quantite ?? 0), 0)}</span>
                  {robots.length > 0 && <span className="ml-1.5 inline-block rounded-full bg-secondary px-1.5 font-semibold">{robots.join(" + ")}</span>}
                  {lignes.length > 1 && <span className="ml-1.5 font-semibold">{lignes.map(l => `${l.etat?.robot || AUTRE_EQUIPEMENT} : ${pieces[l.n]?.quantite ?? 0}`).join(" · ")}</span>}
                  {p.aRecommander && <span className="ml-1.5 inline-block rounded-full border border-destructive px-1.5 font-semibold text-destructive">À commander</span>}
                  {garantieQuelquePart && <span className="ml-1.5 inline-block rounded-full bg-warranty px-1.5 font-semibold text-warranty-foreground">Garantie</span>}
                  {factureQuelquePart && <span className="ml-1.5 inline-block rounded-full bg-warning px-1.5 font-semibold text-warning-foreground">À facturer{minutesFacturees > 0 ? ` · ${formatMinutes(minutesFacturees)}` : ""}</span>}
                </button>
                <div className="flex items-center">
                  {emprunt}
                  <button
                    type="button"
                    className={ICONE + " text-primary hover:bg-secondary"}
                    aria-label={`Modifier la pièce ${no}`}
                    onClick={() => rouvrir(premiere)}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </button>
                  <button type="button" className={ICONE + " text-destructive hover:bg-destructive/10"} aria-label={`Supprimer la pièce ${no}`} onClick={() => retirer(g)}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                {alerteDejaPosee}
              </li>
            );
          }

          const majReference = (patch: Partial<Piece>) => {
            if (!enSaisie) setSaisieRef(g);
            majGroupe(g, patch);
          };
          return (
            <li key={premiere} className="rounded-lg border-2 border-primary bg-background px-2 py-1.5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
                <p className="min-w-0 py-1 text-sm leading-tight">
                  <span className="sr-only">Pièce {no} : </span>
                  {p.reference.trim() ? <span className="break-all font-mono font-bold">{p.reference}</span> : <span className="font-semibold text-muted-foreground">Nouvelle pièce</span>}
                  {p.designation.trim() && <span className="text-muted-foreground"> · {p.designation}</span>}
                  {cibles.length === 1 && robots[0] && <span className="ml-1.5 inline-block rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold">{robots[0]}</span>}
                </p>
                <div className="flex items-center">
                  {emprunt}
                  {p.reference.trim() && (
                    <button type="button" className={ICONE + " text-primary hover:bg-secondary"} aria-label={`Modifier la référence de la pièce ${no}`} aria-expanded={enSaisie} onClick={() => setSaisieRef(enSaisie ? null : g)}>
                      <Pencil className="size-5" aria-hidden />
                    </button>
                  )}
                  <button type="button" className={ICONE + " text-destructive hover:bg-destructive/10"} aria-label={`Supprimer la pièce ${no}`} onClick={() => retirer(g)}>
                    <Trash2 className="size-5" aria-hidden />
                  </button>
                </div>
              </div>

              {(enSaisie || !p.reference.trim()) && (
                <div className="mb-1.5 grid gap-1.5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5">
                      <ChampSuggere
                        id={`${prefixe}-ref-${premiere}`}
                        className="field-sm font-mono"
                        value={p.reference}
                        onChange={(reference) => majReference({ reference })}
                        catalogue={catalogue}
                        onChoisir={(c) => majReference({ reference: c.reference, designation: c.designation || p.designation })}
                        aria-label={`Référence de la pièce ${no}`}
                        placeholder="Référence"
                      />
                      <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label={`Scanner le code-barres de la pièce ${no}`} onClick={() => setScan({ ligne: premiere })}>
                        <Barcode className="size-5" aria-hidden />
                      </button>
                    </div>
                    <AncienneReference reference={p.reference} onAppliquer={(c) => majReference({ reference: c.reference, designation: c.designation || p.designation })} />
                  </div>
                  <ChampSuggere
                    id={`${prefixe}-designation-${premiere}`}
                    className="field-sm"
                    value={p.designation}
                    onChange={(designation) => majReference({ designation })}
                    catalogue={catalogue}
                    onChoisir={(c) => majReference({ reference: c.reference, designation: c.designation || p.designation })}
                    aria-label={`Désignation de la pièce ${no} (optionnelle)`}
                    placeholder="Désignation (optionnelle)"
                  />
                </div>
              )}

              {contexte && cibles.length > 1 && (
                <div role="group" aria-label={`Robots de la pièce ${no}`} className="mb-1.5 flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-xs font-semibold text-muted-foreground">Posée sur :</span>
                  {cibles.map((c) => {
                    const choisie = lignes.some((l) => l.etat?.equipementId === c.id);
                    return (
                      <button
                        key={c.id ?? "autre"}
                        type="button"
                        role="checkbox"
                        aria-checked={choisie}
                        onClick={() => basculerRobot(g, c.id)}
                        className={"flex min-h-9 items-center gap-1 rounded-full border-2 px-2.5 text-xs font-bold focus-visible:outline-3 focus-visible:outline-ring " + (choisie ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")}
                      >
                        {choisie && <Check className="size-3.5 shrink-0" aria-hidden />}
                        {c.nom}
                      </button>
                    );
                  })}
                </div>
              )}

              {alerteDejaPosee}
              {lignes.map(
                (l) =>
                  l.etat?.posePrecedente && (
                    <p key={l.n} role="status" className="mb-1 text-xs">
                      <span className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold " + (l.sousGarantie ? "bg-warranty text-warranty-foreground" : "border border-warranty text-foreground")}>
                        <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
                        {l.sousGarantie ? `${BADGE_PIECE_MOINS_UN_AN} • Garantie` : `${BADGE_PIECE_MOINS_UN_AN} (${facturation ? (l.aFacturer ? "à facturer" : "non facturée") : "garantie décochée"})`}
                      </span>
                    </p>
                  ),
              )}

              {lignes.length > 1 && <div className="flex flex-wrap gap-2">{lignes.map(l => <label key={l.n} className="flex items-center gap-2 text-sm font-semibold">{l.etat?.robot || AUTRE_EQUIPEMENT}<input type="number" min={1} inputMode="numeric" className="field-sm w-16" aria-label={`Quantité ${l.etat?.robot || AUTRE_EQUIPEMENT} de la pièce ${no}`} value={pieces[l.n]?.quantite ?? 1} onChange={e => onChange(pieces.map((piece, n) => n === l.n ? { ...piece, quantite: Math.max(1, Math.round(Number(e.target.value)) || 1) } : piece))} /></label>)}</div>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {/* − s'arrête à 1 : seule la corbeille retire la pièce. Le nombre reste saisissable au clavier. */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className="tap-sm tap-outline aspect-square px-0 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label={`Retirer 1 à la quantité de la pièce ${no}`}
                    disabled={!(p.quantite > 1)}
                    onClick={() => majGroupe(g, { quantite: quantiteAjustee(p.quantite, -1) })}
                  >
                    <Minus className="size-5" aria-hidden />
                  </button>
                  <input
                    id={`${prefixe}-quantite-${premiere}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    aria-label={`Quantité de la pièce ${no}`}
                    className="field-sm w-14 px-1 text-center font-display text-lg font-bold"
                    value={p.quantite || ""}
                    onChange={(e) => majGroupe(g, { quantite: Math.max(0, Math.round(Number(e.target.value)) || 0) })}
                    onBlur={() => !(p.quantite >= 1) && majGroupe(g, { quantite: 1 })}
                  />
                  <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label={`Ajouter 1 à la quantité de la pièce ${no}`} onClick={() => majGroupe(g, { quantite: quantiteAjustee(p.quantite, 1) })}>
                    <Plus className="size-5" aria-hidden />
                  </button>
                  {lignes.length > 1 && <span className="text-xs font-semibold text-muted-foreground">Appliquer à tous les robots</span>}
                </div>
                <label className={CASE}>
                  <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-primary" checked={p.aRecommander} onChange={(e) => majGroupe(g, { aRecommander: e.target.checked })} />
                  À commander
                </label>
                {!facturation && lignes.map((l) => (
                  <label key={l.n} className={CASE}>
                    <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-primary" checked={l.sousGarantie} onChange={(e) => majPiece(l.n, { sousGarantie: e.target.checked })} />
                    {lignes.length > 1 && l.etat ? `Garantie ${l.etat.robot}` : "Garantie"}
                  </label>
                ))}
              </div>
              {facturation && lignes.map((l) => {
                const aFacturer = l.aFacturer === true;
                const nom = lignes.length > 1 ? ` ${l.etat?.robot || AUTRE_EQUIPEMENT}` : "";
                return (
                  <div key={l.n} className="mt-1.5 flex flex-col gap-1.5">
                    {nom && <span className="text-xs font-bold">{nom.trim()}</span>}
                    <BasculeFacturation
                      label={`Facturation de la pièce ${no}${nom}`}
                      aFacturer={aFacturer}
                      garantie={l.sousGarantie}
                      // Repassée à « non facturée » : son temps facturable repart de zéro.
                      onChange={(choix) => majPiece(l.n, choix ? { aFacturer: true } : { aFacturer: false, tempsFacturableMinutes: 0 })}
                    />
                    {aFacturer && facturation.sousSeuil.has(normaliserReference(pieces[l.n]?.reference ?? "")) && (
                      <p className="self-start rounded-full border border-warning bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-soft-foreground">{BADGE_SOUS_SEUIL}</p>
                    )}
                    {aFacturer && !facturation.dureeComptee && (
                      <div className="rounded-lg border-2 border-warning p-2">
                        <TempsAFacturer titre={`Temps passé sur cette pièce (à facturer)${nom}`} minutes={pieces[l.n]?.tempsFacturableMinutes ?? 0} raccourcis={TEMPS_PIECE} onChange={(m) => majPiece(l.n, { aFacturer: true, tempsFacturableMinutes: m })} />
                      </div>
                    )}
                  </div>
                );
              })}
              <button type="button" className="tap-sm tap-primary mt-1.5 w-full" onClick={() => valider(g)}>
                <Check className="size-5 shrink-0" aria-hidden />
                Valider la pièce
              </button>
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
            void traiterCode(code, ligne);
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
