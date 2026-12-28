import { Download, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImportCodial } from "@/components/parametres/import-codial";
import { PieceCatalogueDialog } from "@/components/piece-catalogue-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AIDE_STOCK_CONCESSION, FILTRES_FOURNISSEUR, compteArticles, filtrerArticles, peutImporterCatalogue, prixFr, stockFr, type FiltreFournisseur } from "@/lib/catalogue-regles";
import { useInfosCatalogue, useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import { analyserCsvCatalogue, aujourdhui, voitValeurPieces, decoderCsv, exporterCsvCatalogue, type PieceCatalogue } from "@/lib/traite";

const PAS = 100;
const TAILLE_MAX = 5_000_000;
const puce = (actif: boolean) =>
  "min-h-11 rounded-full border-2 px-3.5 text-sm font-semibold focus-visible:outline-3 focus-visible:outline-ring " +
  (actif ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-secondary");

/** Stock concession (Codial) : vert s'il en reste, gris à zéro, rouge discret en négatif. */
function BadgeStock({ stock }: { stock: number | null }) {
  if (stock === null) return null;
  const teinte = stock > 0 ? "border-success bg-success/10 text-foreground" : stock < 0 ? "border-destructive/50 bg-destructive/10 text-destructive" : "border-border bg-muted text-muted-foreground";
  return (
    <span className={"inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap " + teinte} title={AIDE_STOCK_CONCESSION}>
      Stock concession : {stockFr(stock)}
    </span>
  );
}

export function OngletPieces({ recherche, onRecherche }: { recherche: string; onRecherche: (q: string) => void }) {
  const { catalogue, catalogueCharge, importerCatalogue, supprimerPieceCatalogue, profil } = useStore({ catalogue: true });
  const [ajout, setAjout] = useState(false);
  const [aModifier, setAModifier] = useState<PieceCatalogue | null>(null);
  const [aSupprimer, setASupprimer] = useState<PieceCatalogue | null>(null);
  const [visibles, setVisibles] = useState(PAS);
  const [importEnCours, setImportEnCours] = useState(false);
  const [bilan, setBilan] = useState<{ texte: string; erreur: boolean } | null>(null);
  const fichier = useRef<HTMLInputElement>(null);

  const [fournisseur, setFournisseur] = useState<FiltreFournisseur>("tous");
  const [enStock, setEnStock] = useState(false);
  // Prix et stock concession : lus à part, pour cet onglet seulement.
  const { infos, total } = useInfosCatalogue();

  const filtre = recherche.trim() !== "" || (infos !== null && (fournisseur !== "tous" || enStock));
  const trouvees = filtrerArticles(catalogue, infos, { recherche, fournisseur, enStock });
  const nombreTotal = catalogueCharge ? Math.max(total ?? 0, catalogue.length) : (total ?? 0);

  async function importer(csv: File) {
    setBilan(null);
    if (csv.size > TAILLE_MAX) return setBilan({ texte: "Fichier trop volumineux (5 Mo au plus).", erreur: true });
    setImportEnCours(true);
    try {
      const lu = analyserCsvCatalogue(decoderCsv(await csv.arrayBuffer()));
      if (lu.erreur) return setBilan({ texte: lu.erreur, erreur: true });
      if (lu.lignes.length === 0) return setBilan({ texte: "Aucune pièce à importer dans ce fichier.", erreur: true });
      const total = await importerCatalogue(lu.lignes);
      const ignorees = lu.ignorees > 0 ? ` ${lu.ignorees} ligne${lu.ignorees > 1 ? "s" : ""} ignorée${lu.ignorees > 1 ? "s" : ""} (code-barres ou référence manquant).` : "";
      setBilan({ texte: `${total} pièce${total > 1 ? "s" : ""} importée${total > 1 ? "s" : ""}/mise${total > 1 ? "s" : ""} à jour.${ignorees}`, erreur: false });
    } catch {
      setBilan({ texte: "L'import a échoué en cours de route. Vérifiez le réseau puis relancez-le : aucune pièce ne sera doublée.", erreur: true });
    } finally {
      setImportEnCours(false);
    }
  }

  async function exporter() {
    const csv = new Blob(["\uFEFF" + exporterCsvCatalogue(catalogue)], { type: "text/csv;charset=utf-8" });
    await remettreFichier(csv, `catalogue-pieces-${aujourdhui()}.csv`);
  }

  async function supprimer(piece: PieceCatalogue) {
    try {
      await supprimerPieceCatalogue(piece.id);
      toast.success(`${piece.reference} retirée du catalogue`);
    } catch {
      toast.error("Suppression impossible. Vérifiez le réseau et réessayez.");
    }
  }

  return (
    <section aria-label="Pièces et codes-barres">
      <label className="relative block">
        <span className="sr-only">Rechercher une pièce</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          className="field pl-13"
          placeholder="Code-barres, référence (même ancienne) ou désignation"
          value={recherche}
          onChange={(e) => {
            setVisibles(PAS);
            onRecherche(e.target.value);
          }}
        />
      </label>

      {infos && (
        <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtres du catalogue">
          {FILTRES_FOURNISSEUR.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={fournisseur === f.id}
              className={puce(fournisseur === f.id)}
              onClick={() => {
                setVisibles(PAS);
                setFournisseur(f.id);
              }}
            >
              {f.libelle}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={enStock}
            className={puce(enStock)}
            onClick={() => {
              setVisibles(PAS);
              setEnStock((v) => !v);
            }}
          >
            En stock concession
          </button>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <button type="button" className="tap tap-action w-full" onClick={() => setAjout(true)}>
          <Plus className="size-7" aria-hidden />
          Ajouter une pièce
        </button>
        <button type="button" className="tap tap-outline w-full" onClick={() => fichier.current?.click()} disabled={importEnCours}>
          <Upload className="size-6" aria-hidden />
          {importEnCours ? "Import…" : "Importer CSV"}
        </button>
        <button type="button" className="tap tap-outline w-full" onClick={() => void exporter()} disabled={catalogue.length === 0}>
          <Download className="size-6" aria-hidden />
          Exporter CSV
        </button>
      </div>
      {/* Import du catalogue : admin, secrétariat et Super-Admin, jamais pendant la consultation d'une concession cliente. */}
      {peutImporterCatalogue(profil) && <ImportCodial />}
      <input
        ref={fichier}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label="Fichier CSV du catalogue"
        onChange={(e) => {
          const choisi = e.target.files?.[0];
          e.target.value = "";
          if (choisi) void importer(choisi);
        }}
      />
      <p className="mt-2 text-sm text-muted-foreground">
        CSV avec les colonnes <span className="font-mono">barcode</span>, <span className="font-mono">part_ref</span>, <span className="font-mono">part_name</span> (ou{" "}
        <span className="font-mono">code_barres</span>, <span className="font-mono">reference</span>, <span className="font-mono">designation</span>), séparées par « ; » ou « , ». Colonne facultative <span className="font-mono">old_refs</span> : anciennes références.
      </p>
      {bilan && (
        <p
          role={bilan.erreur ? "alert" : "status"}
          className={
            "mt-3 rounded-lg border-2 px-3 py-2.5 font-semibold " +
            (bilan.erreur ? "border-destructive bg-destructive/10 text-destructive" : "border-success bg-success/10")
          }
        >
          {bilan.texte}
        </p>
      )}

      <h2 className="mt-6 text-2xl font-bold">
        {filtre ? `${trouvees.length} résultat${trouvees.length > 1 ? "s" : ""}` : `Catalogue — ${compteArticles(nombreTotal)}`}
      </h2>
      {filtre && <p className="text-sm text-muted-foreground">sur {compteArticles(nombreTotal)}</p>}
      {infos && <p className="mt-1 text-sm text-muted-foreground">Stock concession : {AIDE_STOCK_CONCESSION.charAt(0).toLowerCase() + AIDE_STOCK_CONCESSION.slice(1)}.</p>}
      {!catalogueCharge && <p className="mt-2 text-muted-foreground" role="status">Chargement du catalogue…</p>}
      {catalogueCharge && catalogue.length === 0 && (
        <p className="panel mt-3 p-4 text-muted-foreground">
          Aucune pièce pour l'instant. Ajoutez-en une, importez un fichier CSV, ou scannez un sachet pendant une intervention : le catalogue s'enrichit tout seul.
        </p>
      )}
      {catalogue.length > 0 && trouvees.length === 0 && <p className="panel mt-3 p-4 text-muted-foreground">Aucune pièce ne correspond à cette recherche ou à ces filtres.</p>}
      <ul className="mt-3 flex flex-col gap-2">
        {trouvees.slice(0, visibles).map((p) => {
          const i = infos?.get(p.id);
          return (
          <li key={p.id} className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3">
            <div className="min-w-0">
              <p className="truncate font-mono text-lg font-bold">{p.reference}</p>
              <p className="truncate">{p.designation || <span className="text-muted-foreground">Sans désignation</span>}</p>
              {infos && (
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {voitValeurPieces(profil) && <p className="leading-tight">
                    <span className="font-semibold whitespace-nowrap">{prixFr(i?.prixHt, "HT")}</span>
                    {(i?.prixTtc ?? 0) > 0 && <span className="block text-xs whitespace-nowrap text-muted-foreground">{prixFr(i?.prixTtc, "TTC")}</span>}
                  </p>}
                  <BadgeStock stock={i?.stock ?? null} />
                </div>
              )}
              <p className="truncate font-mono text-sm text-muted-foreground">Code-barres : {p.codeBarres}</p>
              {p.anciennesRefs && <p className="truncate font-mono text-sm text-muted-foreground">Ancienne(s) réf. : {p.anciennesRefs}</p>}
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                className="flex size-12 items-center justify-center rounded-lg text-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
                aria-label={`Modifier ${p.reference}`}
                onClick={() => setAModifier(p)}
              >
                <Pencil className="size-6" aria-hidden />
              </button>
              <button
                type="button"
                className="flex size-12 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 focus-visible:outline-3 focus-visible:outline-ring"
                aria-label={`Supprimer ${p.reference}`}
                onClick={() => setASupprimer(p)}
              >
                <Trash2 className="size-6" aria-hidden />
              </button>
            </div>
          </li>
          );
        })}
      </ul>
      {trouvees.length > visibles && (
        <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS)}>
          Afficher plus ({trouvees.length - visibles} restantes)
        </button>
      )}

      <PieceCatalogueDialog open={ajout} onOpenChange={setAjout} />
      <PieceCatalogueDialog open={aModifier !== null} onOpenChange={(o) => !o && setAModifier(null)} {...(aModifier ? { piece: aModifier } : {})} />
      <AlertDialog open={aSupprimer !== null} onOpenChange={(o) => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Supprimer cette pièce ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {aSupprimer?.reference} {aSupprimer?.designation ? `· ${aSupprimer.designation}` : ""} ne sera plus reconnue au scan. Les interventions déjà enregistrées ne changent pas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12 text-base">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12 bg-destructive text-base text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (aSupprimer) void supprimer(aSupprimer);
                setASupprimer(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
