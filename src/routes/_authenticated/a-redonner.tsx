import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check, ChevronDown, Lock, Minus, Plus, RotateCcw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { styleTeinte } from "@/components/couleur-liste";
import { Page } from "@/components/page";
import { RecherchePieces } from "@/components/recherche-pieces";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useARedonner } from "@/lib/a-redonner";
import { useStore } from "@/lib/store";
import { colleguesPret, filtrerARedonner, formatDate, libellePieceARedonner, phraseRestitution, prenomDe, quantiteAjustee, teinteDe, type FiltreARedonner, type PieceARedonner } from "@/lib/traite";

const DESCRIPTION = "Pièces empruntées entre collègues : qui doit redonner quoi, à qui.";
const FILTRES: { id: FiltreARedonner; label: string }[] = [
  { id: "tout", label: "Tout" },
  { id: "je-dois", label: "Je dois redonner" },
  { id: "on-me-doit", label: "On me doit" },
];

export const Route = createFileRoute("/_authenticated/a-redonner")({
  // `vue` : « je-dois » ou « on-me-doit » ; absent = tout.
  validateSearch: (s: Record<string, unknown>): { vue?: FiltreARedonner } => (s["vue"] === "je-dois" || s["vue"] === "on-me-doit" ? { vue: s["vue"] } : {}),
  head: () => ({
    meta: [
      { title: "Pièces à redonner — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Pièces à redonner — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PiecesARedonner,
});

const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "a-redonner" });
const PUCE = "flex min-h-11 items-center gap-1.5 rounded-full border-2 px-3 py-1 font-display text-sm font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring ";

function PiecesARedonner() {
  const { profil } = useStore();
  const { charge, disponible, ecriture, lignes, couleurs, redonner, remettre } = useARedonner();
  const { vue = "tout" } = Route.useSearch();
  const naviguer = Route.useNavigate();
  const [ajout, setAjout] = useState(false);
  const [aConfirmer, setAConfirmer] = useState<PieceARedonner | null>(null);
  const [aRemettre, setARemettre] = useState<PieceARedonner | null>(null);
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false);

  const attente = lignes.filter((l) => !l.rendue);
  const visibles = filtrerARedonner(attente, vue, profil.id);
  const rendues = filtrerARedonner(lignes.filter((l) => l.rendue), vue, profil.id).sort((a, b) => (b.rendueLe ?? "").localeCompare(a.rendueLe ?? ""));

  const nom = (id: string | null, nomComplet: string) => (
    <span style={styleTeinte(teinteDe(id, couleurs))} className="teinte teinte-badge inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-bold">
      <span aria-hidden className="teinte-point size-2.5 shrink-0 rounded-full" />
      <span className="truncate">{prenomDe(nomComplet) || "?"}</span>
    </span>
  );

  const carte = (l: PieceARedonner) => (
    <li key={l.id} className={"panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-3 py-2 " + (l.rendue ? "opacity-80" : "")}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
          {nom(l.emprunteurId, l.emprunteur)}
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <ArrowRight className="size-4 shrink-0" aria-hidden />
            {l.rendue ? "a redonné à" : "doit redonner à"}
          </span>
          {nom(l.preteurId, l.preteur)}
        </p>
        <p className={"mt-1 break-words text-base font-semibold leading-tight " + (l.rendue ? "line-through decoration-1" : "")}>{libellePieceARedonner(l)}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {l.rendue && l.rendueLe ? `Redonnée le ${formatDate(l.rendueLe.slice(0, 10))} · empruntée le ` : ""}
          {formatDate(l.creeLe.slice(0, 10))}
          {l.fermeNom && ` · ${l.fermeNom}`}
        </p>
      </div>
      {ecriture &&
        (l.rendue ? (
          <button type="button" className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setARemettre(l)}>
            <RotateCcw className="size-4 shrink-0" aria-hidden />
            <span className="max-sm:sr-only">Remettre en attente</span>
          </button>
        ) : (
          <button type="button" className="tap-sm tap-outline px-3" onClick={() => setAConfirmer(l)}>
            <Check className="size-5 shrink-0" aria-hidden />
            Redonnée
          </button>
        ))}
    </li>
  );

  return (
    <Page>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h1 className="text-2xl font-bold lg:text-3xl">Pièces à redonner</h1>
        {disponible && ecriture && (
          <button type="button" className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring" onClick={() => setAjout(true)}>
            <Plus className="size-4 shrink-0" aria-hidden />
            Ajout manuel
          </button>
        )}
      </div>

      {charge && !disponible ? (
        <p className="panel mt-4 p-5 text-center text-lg" role="alert">
          « Pièces à redonner » n'est pas encore accessible. Vérifiez le réseau, ou demandez à l'administrateur d'ouvrir l'accès à cette liste.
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
          <div role="group" aria-label="Filtrer les pièces" className="mt-3 flex flex-wrap gap-1.5">
            {FILTRES.map((f) => {
              const actif = vue === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={actif}
                  onClick={() => void naviguer({ to: ".", search: f.id === "tout" ? {} : { vue: f.id }, replace: true })}
                  className={PUCE + (actif ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")}
                >
                  {f.label}
                  <span className="font-sans text-xs font-semibold tabular-nums opacity-80">{filtrerARedonner(attente, f.id, profil.id).length}</span>
                </button>
              );
            })}
          </div>

          {visibles.length === 0 ? (
            <p className="panel mt-4 p-5 text-center text-lg">{attente.length === 0 ? "Aucune pièce à redonner. Tout est en ordre." : "Rien dans cette vue."}</p>
          ) : (
            <ul aria-label="Pièces en attente" className="mt-3 flex flex-col gap-1.5">
              {visibles.map(carte)}
            </ul>
          )}

          {rendues.length > 0 && (
            <section aria-label="Historique des pièces redonnées" className="mt-6 border-t border-border pt-3">
              <button
                type="button"
                aria-expanded={historiqueOuvert}
                aria-controls="historique-redonnees"
                onClick={() => setHistoriqueOuvert(!historiqueOuvert)}
                className="flex min-h-12 items-center gap-2 rounded-lg text-left text-lg font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring"
              >
                <ChevronDown className={"size-5 shrink-0 transition-transform " + (historiqueOuvert ? "rotate-180" : "")} aria-hidden />
                Historique — Pièces redonnées ({rendues.length})
              </button>
              {historiqueOuvert && (
                <ul id="historique-redonnees" className="mt-2 flex flex-col gap-1.5">
                  {rendues.map(carte)}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {/* Deuxième étape obligatoire : « Redonnée » ne valide jamais seul. */}
      <AlertDialog open={aConfirmer !== null} onOpenChange={(o) => !o && setAConfirmer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Confirmer la restitution</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base text-foreground">{aConfirmer && phraseRestitution(aConfirmer)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="tap tap-primary"
              onClick={() => {
                if (aConfirmer) redonner(aConfirmer.id).then(() => toast.success("Pièce redonnée"), signaler);
                setAConfirmer(null);
              }}
            >
              Valider
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aRemettre !== null} onOpenChange={(o) => !o && setARemettre(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Remettre cette pièce en attente ?</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base text-foreground">
              {aRemettre && `${libellePieceARedonner(aRemettre)} — ${prenomDe(aRemettre.emprunteur)} devra de nouveau la redonner à ${prenomDe(aRemettre.preteur)}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="tap tap-primary"
              onClick={() => {
                if (aRemettre) remettre(aRemettre.id).then(() => toast.success("Pièce remise en attente"), signaler);
                setARemettre(null);
              }}
            >
              Remettre en attente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AjoutManuel open={ajout} onOpenChange={setAjout} />
    </Page>
  );
}

/** Pièce empruntée hors intervention : recherche dans le catalogue ou texte libre, quantité, collègue prêteur. */
function AjoutManuel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { profil } = useStore();
  const { equipe, ajouter } = useARedonner();
  const [reference, setReference] = useState("");
  const [designation, setDesignation] = useState("");
  const [texteLibre, setTexteLibre] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [preteurId, setPreteurId] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const collegues = colleguesPret(equipe, profil.id);
  const complet = Boolean((texteLibre.trim() || reference.trim() || designation.trim()) && preteurId);

  function fermer() {
    setReference("");
    setDesignation("");
    setTexteLibre("");
    setQuantite(1);
    setPreteurId("");
    onOpenChange(false);
  }

  async function valider(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!complet || envoi) return;
    setEnvoi(true);
    try {
      await ajouter({ reference: texteLibre.trim() ? "" : reference.trim(), designation: texteLibre.trim() || designation.trim(), quantite: Math.max(1, quantite || 1), preteurId });
      toast.success("Pièce ajoutée à redonner");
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
          <DialogTitle className="font-display text-2xl">Pièce empruntée</DialogTitle>
          <DialogDescription>Une pièce qu'un collègue vous a prêtée hors intervention : vous devrez la lui redonner.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-3">
          <div>
            <RecherchePieces
              pieces={[]}
              prefixe="pret"
              onTexteChange={setTexteLibre}
              libelleCreation="Utiliser ce nom sans référence"
              onAjouter={(p) => {
                setReference(p.reference);
                setDesignation(p.designation);
              }}
              onCreer={(texte) => {
                setReference("");
                setDesignation(texte.trim());
              }}
            />
            <p className="mt-1 text-sm text-muted-foreground">Un simple nom suffit : choisissez le collègue puis ajoutez la pièce, sans référence ni création au catalogue.</p>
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
          <fieldset>
            <legend className="text-sm font-semibold">Prêtée par</legend>
            {collegues.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">Aucun collègue dans l'équipe pour l'instant.</p>
            ) : (
              <div role="radiogroup" aria-label="Collègue prêteur" className="mt-1 flex flex-wrap gap-1.5">
                {collegues.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={preteurId === c.id} onClick={() => setPreteurId(c.id)} className={PUCE + (preteurId === c.id ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")}>
                    {c.nom}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
          <button type="submit" className="tap tap-primary w-full" disabled={!complet || envoi}>
            {envoi ? "Enregistrement…" : "Ajouter à redonner"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
