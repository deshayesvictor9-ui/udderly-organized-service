import { createFileRoute } from "@tanstack/react-router";
import { Check, ChevronDown, Lock, Minus, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PastilleNonLus } from "@/components/chat";
import { Page } from "@/components/page";
import { RecherchePieces } from "@/components/recherche-pieces";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStockCamion } from "@/lib/stock-camion";
import { filtrerStock, libellePieceCamion, phraseReception, type CommandeCamion, type LigneStock, type VueStock } from "@/lib/stock-regles";
import { formatDate, preRemplissagePiece, quantiteAjustee } from "@/lib/traite";

const DESCRIPTION = "Suivi personnel : pièces commandées à recevoir et contenu de votre camion.";

export const Route = createFileRoute("/_authenticated/stock-camion")({
  // `vue` : « stock » (absent = pièces à recevoir) ; `tout` : montre aussi les références tombées à 0 ; `q` : recherche dans le camion.
  validateSearch: (s: Record<string, unknown>): { vue?: VueStock; tout?: boolean; q?: string } => ({
    ...(s["vue"] === "stock" ? { vue: "stock" as const } : {}),
    ...(s["tout"] === true || s["tout"] === "true" ? { tout: true } : {}),
    ...(typeof s["q"] === "string" && s["q"] ? { q: s["q"].slice(0, 100) } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Stock camion — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Stock camion — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StockCamion,
});

const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "stock-camion" });
const PUCE = "flex min-h-11 items-center gap-1.5 rounded-full border-2 px-3 py-1 font-display text-sm font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring ";
const puce = (actif: boolean) => PUCE + (actif ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary");
const DISCRET = "flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring ";

function StockCamion() {
  const { charge, disponible, ecriture, attente, aRecevoir } = useStockCamion();
  const { vue = "a-recevoir" } = Route.useSearch();
  const naviguer = Route.useNavigate();
  const onglet = (id: VueStock, label: string, nombre: number) => (
    <button
      type="button"
      role="tab"
      id={`onglet-${id}`}
      aria-selected={vue === id}
      aria-controls="contenu-stock"
      onClick={() => void naviguer({ to: ".", search: id === "stock" ? { vue: "stock" } : {}, replace: true })}
      className={"tap min-h-12 gap-2 px-2 text-base " + (vue === id ? "tap-primary" : "text-primary-text hover:bg-secondary")}
    >
      {label}
      <PastilleNonLus nombre={nombre} />
    </button>
  );

  return (
    <Page>
      <h1 className="text-2xl font-bold lg:text-3xl">Pièces reçues / Stock camion</h1>
      <p className="text-sm text-muted-foreground">Suivi personnel : vous seul voyez vos pièces à recevoir et votre camion.</p>

      {charge && !disponible ? (
        <p className="panel mt-4 p-5 text-center text-lg" role="alert">
          « Stock camion » n'est pas encore accessible. Vérifiez le réseau, ou demandez à l'administrateur d'ouvrir l'accès à cette liste.
        </p>
      ) : !charge ? (
        <p className="mt-5 text-muted-foreground">Chargement…</p>
      ) : (
        <>
          {!ecriture && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
              <Lock className="size-5 shrink-0" aria-hidden />
              Mode Super-Admin : consultation seule.
            </p>
          )}
          <div role="tablist" aria-label="Pièces à recevoir ou stock camion" className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-primary bg-card p-1.5">
            {onglet("a-recevoir", "Pièces à recevoir", aRecevoir)}
            {onglet("stock", "Mon stock camion", 0)}
          </div>
          <div role="tabpanel" id="contenu-stock" aria-labelledby={`onglet-${vue}`} className="mt-3">
            {vue === "stock" ? <MonCamion /> : <ARecevoir attente={attente} />}
          </div>
        </>
      )}
    </Page>
  );
}

/** Pièces commandées lors de mes interventions : « Reçue » ne valide jamais seul, la confirmation est obligatoire. */
function ARecevoir({ attente }: { attente: CommandeCamion[] }) {
  const { ecriture, recues, recevoir, annulerReception } = useStockCamion();
  const [aConfirmer, setAConfirmer] = useState<CommandeCamion | null>(null);
  const [aAnnuler, setAAnnuler] = useState<CommandeCamion | null>(null);
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);

  const carte = (l: CommandeCamion) => (
    <li key={l.id} className={"panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-2 " + (l.recue ? "opacity-80" : "")}>
      <div className="min-w-0">
        <p className={"break-words text-base font-semibold leading-tight " + (l.recue ? "line-through decoration-1" : "")}>{libellePieceCamion(l)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {l.recue && l.recueLe ? `Reçue le ${formatDate(l.recueLe.slice(0, 10))} · commandée le ` : ""}
          {formatDate(l.creeLe.slice(0, 10))}
          {l.fermeNom && ` · ${l.fermeNom}`}
        </p>
      </div>
      {ecriture &&
        (l.recue ? (
          <button type="button" className={DISCRET + "text-muted-foreground hover:text-foreground"} onClick={() => setAAnnuler(l)}>
            <RotateCcw className="size-4 shrink-0" aria-hidden />
            <span className="max-sm:sr-only">Annuler la réception</span>
          </button>
        ) : (
          <button type="button" className="tap-sm tap-outline px-3" onClick={() => setAConfirmer(l)}>
            <Check className="size-5 shrink-0" aria-hidden />
            Reçue
          </button>
        ))}
    </li>
  );

  return (
    <>
      {attente.length === 0 ? (
        <p className="panel p-5 text-center text-lg">Aucune pièce à recevoir. Les pièces cochées « À commander » dans vos interventions arriveront ici.</p>
      ) : (
        <ul aria-label="Pièces à recevoir" className="flex flex-col gap-1.5">
          {attente.map(carte)}
        </ul>
      )}

      {recues.length > 0 && (
        <section aria-label="Historique des pièces reçues" className="mt-6 border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={historiqueOuvert}
            aria-controls="historique-recues"
            onClick={() => setHistoriqueOuvert(!historiqueOuvert)}
            className="flex min-h-12 items-center gap-2 rounded-lg text-left text-lg font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring"
          >
            <ChevronDown className={"size-5 shrink-0 transition-transform " + (historiqueOuvert ? "rotate-180" : "")} aria-hidden />
            Historique — Pièces reçues ({recues.length})
          </button>
          {historiqueOuvert && (
            <ul id="historique-recues" className="mt-2 flex flex-col gap-1.5">
              {recues.map(carte)}
            </ul>
          )}
        </section>
      )}

      {/* Deuxième étape obligatoire : « Reçue » ne valide jamais seul. */}
      <AlertDialog open={aConfirmer !== null} onOpenChange={(o) => !o && setAConfirmer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Confirmer la réception</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base text-foreground">{aConfirmer && phraseReception(aConfirmer)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="tap tap-primary"
              onClick={() => {
                if (aConfirmer) recevoir(aConfirmer.id).then(() => toast.success("Pièce reçue : ajoutée à votre camion"), signaler);
                setAConfirmer(null);
              }}
            >
              <Check className="size-6 shrink-0" aria-hidden />
              Valider — Mis dans mon camion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aAnnuler !== null} onOpenChange={(o) => !o && setAAnnuler(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Annuler cette réception ?</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base text-foreground">
              {aAnnuler && `${libellePieceCamion(aAnnuler)} — la pièce redevient « à recevoir » et sa quantité est retirée de votre camion.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Garder reçue</AlertDialogCancel>
            <AlertDialogAction
              className="tap tap-primary"
              onClick={() => {
                if (aAnnuler) annulerReception(aAnnuler.id).then(() => toast.success("Réception annulée"), signaler);
                setAAnnuler(null);
              }}
            >
              Annuler la réception
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Contenu de mon camion : recherche, ruptures, ajustement rapide, retrait confirmé. */
function MonCamion() {
  const { ecriture, stock, ajuster, retirer } = useStockCamion();
  const { tout = false, q = "" } = Route.useSearch();
  const naviguer = Route.useNavigate();
  const [ajout, setAjout] = useState(false);
  const [aRetirer, setARetirer] = useState<LigneStock | null>(null);
  const visibles = filtrerStock(stock, q, tout);
  const ruptures = stock.filter((l) => l.quantite === 0).length;
  // Recherche et filtre vivent dans l'adresse : un champ vide ou « En stock » n'y laisse rien.
  const afficher = (voirTout: boolean, texte: string) => void naviguer({ to: ".", search: { vue: "stock", ...(voirTout ? { tout: true } : {}), ...(texte ? { q: texte } : {}) }, replace: true });
  const filtrer = (voirTout: boolean) => afficher(voirTout, q);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <label className="relative block">
          <span className="sr-only">Rechercher dans mon camion</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            className="field-sm w-full pl-10"
            placeholder="Référence ou désignation"
            value={q}
            onChange={(e) => afficher(tout, e.target.value)}
          />
        </label>
        {ecriture && (
          <button type="button" className={DISCRET + "text-primary-text"} onClick={() => setAjout(true)}>
            <Plus className="size-4 shrink-0" aria-hidden />
            Ajouter une pièce
          </button>
        )}
      </div>
      <div role="group" aria-label="Filtrer le camion" className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={!tout} className={puce(!tout)} onClick={() => filtrer(false)}>
          En stock
          <span className="font-sans text-xs font-semibold tabular-nums opacity-80">{stock.length - ruptures}</span>
        </button>
        <button type="button" aria-pressed={tout} className={puce(tout)} onClick={() => filtrer(true)}>
          Tout voir
          <span className="font-sans text-xs font-semibold tabular-nums opacity-80">{stock.length}</span>
        </button>
      </div>

      {visibles.length === 0 ? (
        <p className="panel mt-3 p-5 text-center text-lg">
          {stock.length === 0 ? "Votre camion est vide pour l'instant. Validez une pièce reçue ou ajoutez-en une." : q ? "Aucune pièce ne correspond." : "Aucune pièce en stock. « Tout voir » montre les ruptures."}
        </p>
      ) : (
        <ul aria-label="Pièces de mon camion" className="mt-3 flex flex-col gap-1.5">
          {visibles.map((l) => (
            <li key={l.id} className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-2">
              <div className="min-w-0">
                {l.reference && <p className="break-all font-mono text-sm font-semibold leading-tight text-primary-text">{l.reference}</p>}
                <p className="break-words text-base font-semibold leading-tight">{l.designation}</p>
              </div>
              <div className="flex items-center gap-1">
                {ecriture && (
                  <button type="button" className="tap-sm tap-outline aspect-square px-0 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Retirer 1 : ${l.designation}`} disabled={l.quantite <= 0} onClick={() => ajuster(l.id, -1).catch(signaler)}>
                    <Minus className="size-5" aria-hidden />
                  </button>
                )}
                <span
                  aria-label={`Quantité : ${l.quantite}${l.quantite === 0 ? " (rupture)" : ""}`}
                  className={"min-w-11 rounded-full border-2 px-2 py-1 text-center font-display text-lg font-bold tabular-nums " + (l.quantite > 0 ? "border-success bg-success/10 text-success" : "border-warning bg-warning-soft text-warning-soft-foreground")}
                >
                  {l.quantite}
                </span>
                {ecriture && (
                  <>
                    <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label={`Ajouter 1 : ${l.designation}`} onClick={() => ajuster(l.id, 1).catch(signaler)}>
                      <Plus className="size-5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-3 focus-visible:outline-ring"
                      aria-label={`Retirer du camion : ${l.designation}`}
                      onClick={() => setARetirer(l)}
                    >
                      <Trash2 className="size-5" aria-hidden />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={aRetirer !== null} onOpenChange={(o) => !o && setARetirer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Retirer cette pièce du camion ?</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base text-foreground">
              {aRetirer && `${libellePieceCamion(aRetirer)} — la référence disparaît de votre stock camion.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="tap bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (aRetirer) retirer(aRetirer.id).then(() => toast.success("Pièce retirée du camion"), signaler);
                setARetirer(null);
              }}
            >
              Retirer du camion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AjoutCamion open={ajout} onOpenChange={setAjout} />
    </>
  );
}

/** Pièce ajoutée à la main au camion : recherche dans le catalogue ou texte libre, puis quantité. */
function AjoutCamion({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { ajouter } = useStockCamion();
  const [reference, setReference] = useState("");
  const [designation, setDesignation] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [envoi, setEnvoi] = useState(false);
  const complet = Boolean(reference.trim() || designation.trim());

  function fermer() {
    setReference("");
    setDesignation("");
    setQuantite(1);
    onOpenChange(false);
  }

  async function valider(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!complet || envoi) return;
    setEnvoi(true);
    try {
      await ajouter({ reference: reference.trim(), designation: designation.trim(), quantite: Math.max(1, quantite || 1) });
      toast.success("Pièce ajoutée à votre camion");
      fermer();
    } catch (err) {
      signaler(err);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? onOpenChange(true) : !envoi && fermer())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Ajouter une pièce au camion</DialogTitle>
          <DialogDescription>Une pièce déjà dans votre camion : cherchez-la dans le catalogue ou saisissez-la librement.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-3">
          <div>
            <RecherchePieces
              pieces={[]}
              prefixe="camion"
              onAjouter={(p) => {
                setReference(p.reference);
                setDesignation(p.designation);
              }}
              onCreer={(texte) => {
                const p = preRemplissagePiece(texte);
                setReference(p.reference);
                setDesignation(p.designation);
              }}
            />
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-0.5 text-xs font-semibold text-muted-foreground">
                Référence (facultative)
                <input className="field-sm font-mono" value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
              </label>
              <label className="flex flex-col gap-0.5 text-xs font-semibold text-muted-foreground">
                Désignation
                <input className="field-sm" value={designation} maxLength={300} onChange={(e) => setDesignation(e.target.value)} autoComplete="off" />
              </label>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Quantité</span>
            <button type="button" className="tap-sm tap-outline aspect-square px-0 disabled:cursor-not-allowed disabled:opacity-40" aria-label="Retirer 1 à la quantité" disabled={!(quantite > 1)} onClick={() => setQuantite(quantiteAjustee(quantite, -1))}>
              <Minus className="size-5" aria-hidden />
            </button>
            <input type="number" inputMode="numeric" min={1} aria-label="Quantité" className="field-sm w-14 px-1 text-center font-display text-lg font-bold" value={quantite || ""} onChange={(e) => setQuantite(Math.max(0, Math.round(Number(e.target.value)) || 0))} onBlur={() => !(quantite >= 1) && setQuantite(1)} />
            <button type="button" className="tap-sm tap-outline aspect-square px-0" aria-label="Ajouter 1 à la quantité" onClick={() => setQuantite(quantiteAjustee(quantite, 1))}>
              <Plus className="size-5" aria-hidden />
            </button>
          </div>
          <button type="submit" className="tap tap-primary w-full" disabled={!complet || envoi}>
            {envoi ? "Enregistrement…" : "Ajouter à mon camion"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
