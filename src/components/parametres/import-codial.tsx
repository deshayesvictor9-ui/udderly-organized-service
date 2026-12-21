import { FileSpreadsheet } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useStore } from "@/lib/store";
import { decoderCsv, devinerColonnesCodial, resumeImportCodial, tableauCsv } from "@/lib/traite";

const TAILLE_MAX = 15_000_000;
const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

/** Lit un fichier .xlsx, .xls ou .csv en tableau de cellules (texte), lignes vides retirées. */
async function lireTableau(fichier: File): Promise<string[][]> {
  const octets = await fichier.arrayBuffer();
  if (/\.csv$/i.test(fichier.name) || fichier.type === "text/csv") return tableauCsv(decoderCsv(octets));
  // Le lecteur Excel n'est chargé qu'au moment d'un import.
  const XLSX = await import("xlsx");
  const classeur = XLSX.read(octets, { type: "array" });
  const feuille = classeur.Sheets[classeur.SheetNames[0] ?? ""];
  if (!feuille) return [];
  // Valeurs brutes : une référence numérique reste « 90914402 », jamais « 9,09E+07 ».
  const lignes = XLSX.utils.sheet_to_json<unknown[]>(feuille, { header: 1, raw: true, defval: "", blankrows: false });
  return lignes.map((l) => l.map((c) => (c === null || c === undefined ? "" : String(c).trim()))).filter((l) => l.some((c) => c !== ""));
}

type Etape =
  | { nom: "colonnes"; fichier: string; entete: string[]; corps: string[][]; iReference: number; iDesignation: number }
  | { nom: "import"; faites: number; total: number }
  | { nom: "bilan"; texte: string; erreur: boolean };

/** Bouton « Importer depuis Codial (Excel / CSV) » : choix des colonnes, aperçu, import par lots avec progression, résumé. */
export function ImportCodial() {
  const { importerCodial } = useStore();
  const champ = useRef<HTMLInputElement>(null);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [lecture, setLecture] = useState(false);

  async function ouvrir(fichier: File) {
    if (fichier.size > TAILLE_MAX) return setEtape({ nom: "bilan", texte: "Fichier trop volumineux (15 Mo au plus).", erreur: true });
    setLecture(true);
    try {
      const [entete, ...corps] = await lireTableau(fichier);
      if (!entete || corps.length === 0) return setEtape({ nom: "bilan", texte: "Ce fichier ne contient aucune ligne de pièce sous sa ligne de titres.", erreur: true });
      const devine = devinerColonnesCodial(entete);
      setEtape({ nom: "colonnes", fichier: fichier.name, entete, corps, iReference: devine.reference, iDesignation: devine.designation });
    } catch {
      setEtape({ nom: "bilan", texte: "Ce fichier n'a pas pu être lu. Exportez-le depuis Codial en .xlsx ou .csv puis réessayez.", erreur: true });
    } finally {
      setLecture(false);
    }
  }

  async function importer(e: Extract<Etape, { nom: "colonnes" }>) {
    setEtape({ nom: "import", faites: 0, total: 0 });
    try {
      const bilan = await importerCodial(e.corps, e.iReference, e.iDesignation, (faites, total) => setEtape({ nom: "import", faites, total }));
      setEtape({ nom: "bilan", texte: `${resumeImportCodial(bilan)}.`, erreur: false });
    } catch {
      setEtape({ nom: "bilan", texte: "L'import s'est arrêté en cours de route. Vérifiez le réseau puis relancez-le : les pièces déjà importées ne seront pas doublées.", erreur: true });
    }
  }

  const colonnes = etape?.nom === "colonnes" ? etape : null;
  const nomColonne = (n: number) => colonnes?.entete[n]?.trim() || `Colonne ${n + 1}`;

  return (
    <>
      <button type="button" className="tap tap-primary mt-2 w-full" onClick={() => champ.current?.click()} disabled={lecture}>
        <FileSpreadsheet className="size-6 shrink-0" aria-hidden />
        {lecture ? "Lecture du fichier…" : "Importer depuis Codial (Excel / CSV)"}
      </button>
      <input
        ref={champ}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        aria-label="Fichier Excel ou CSV exporté de Codial"
        onChange={(e) => {
          const choisi = e.target.files?.[0];
          e.target.value = "";
          if (choisi) void ouvrir(choisi);
        }}
      />

      {/* Pendant l'import, la fenêtre ne se ferme pas : la progression reste visible jusqu'au résumé. */}
      <Dialog open={etape !== null} onOpenChange={(o) => !o && etape?.nom !== "import" && setEtape(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Importer depuis Codial</DialogTitle>
            <DialogDescription className="text-base">
              {colonnes
                ? `${colonnes.fichier} · ${colonnes.corps.length} ligne${colonnes.corps.length > 1 ? "s" : ""}. Indiquez quelles colonnes reprendre.`
                : etape?.nom === "import"
                  ? "Import en cours, gardez cette fenêtre ouverte."
                  : "Résultat de l'import."}
            </DialogDescription>
          </DialogHeader>

          {colonnes && (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (colonnes.iReference >= 0) void importer(colonnes);
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={ETIQUETTE}>
                  Colonne « Référence »
                  <select className="field font-normal" value={colonnes.iReference} onChange={(e) => setEtape({ ...colonnes, iReference: Number(e.target.value) })} required>
                    <option value={-1} disabled>
                      Choisir une colonne…
                    </option>
                    {colonnes.entete.map((_, n) => (
                      <option key={n} value={n}>
                        {nomColonne(n)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={ETIQUETTE}>
                  Colonne « Nom / Désignation »
                  <select className="field font-normal" value={colonnes.iDesignation} onChange={(e) => setEtape({ ...colonnes, iDesignation: Number(e.target.value) })}>
                    <option value={-1}>Aucune (références seules)</option>
                    {colonnes.entete.map((_, n) => (
                      <option key={n} value={n}>
                        {nomColonne(n)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div>
                <h3 className="font-semibold">Aperçu des 5 premières lignes</h3>
                <div className="mt-1.5 overflow-x-auto rounded-xl border-2 border-border">
                  <table className="w-full text-left">
                    <thead className="bg-secondary">
                      <tr>
                        <th scope="col" className="px-3 py-2">Référence</th>
                        <th scope="col" className="px-3 py-2">Nom / Désignation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {colonnes.corps.slice(0, 5).map((l, n) => (
                        <tr key={n} className="border-t border-border">
                          <td className="break-all px-3 py-2 font-mono font-bold">{(colonnes.iReference >= 0 && l[colonnes.iReference]) || <span className="font-sans font-normal text-muted-foreground">—</span>}</td>
                          <td className="px-3 py-2">{(colonnes.iDesignation >= 0 && l[colonnes.iDesignation]) || <span className="text-muted-foreground">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="text-sm text-muted-foreground">
                Une référence déjà au catalogue garde son code-barres et ses anciennes références : seul son nom est mis à jour. Les lignes sans référence et les doublons sont ignorés. Les interventions déjà enregistrées ne changent pas.
              </p>
              {colonnes.iReference >= 0 && colonnes.iReference === colonnes.iDesignation && (
                <p role="alert" className="rounded-lg border-2 border-destructive bg-destructive/10 px-3 py-2 font-semibold text-destructive">
                  La même colonne est choisie pour la référence et pour le nom.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className="tap tap-outline w-full" onClick={() => setEtape(null)}>
                  Annuler
                </button>
                <button type="submit" className="tap tap-primary w-full" disabled={colonnes.iReference < 0 || colonnes.iReference === colonnes.iDesignation}>
                  Importer {colonnes.corps.length} ligne{colonnes.corps.length > 1 ? "s" : ""}
                </button>
              </div>
            </form>
          )}

          {etape?.nom === "import" && (
            <div className="flex flex-col gap-2" role="status">
              <Progress value={etape.total > 0 ? Math.round((etape.faites / etape.total) * 100) : 0} className="h-4" aria-label="Progression de l'import" />
              <p className="font-semibold">{etape.total > 0 ? `${etape.faites} / ${etape.total} pièces` : "Comparaison avec le catalogue…"}</p>
            </div>
          )}

          {etape?.nom === "bilan" && (
            <div className="flex flex-col gap-4">
              <p
                role={etape.erreur ? "alert" : "status"}
                className={"rounded-lg border-2 px-3 py-2.5 text-lg font-semibold " + (etape.erreur ? "border-destructive bg-destructive/10 text-destructive" : "border-success bg-success/10")}
              >
                {etape.texte}
              </p>
              <button type="button" className="tap tap-primary w-full" onClick={() => setEtape(null)}>
                Fermer
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
