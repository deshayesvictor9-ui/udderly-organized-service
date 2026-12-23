import { Check, Copy, FileSpreadsheet } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useServerFn } from "@tanstack/react-start";
import { colonnesCatalogue } from "@/lib/catalogue.functions";
import {
  CHAMPS_FACULTATIFS,
  ImportInterrompu,
  LIBELLE_CHAMP,
  nombreArticle,
  nombreFr,
  progressionArticles,
  reconnaitreColonnes,
  resumeArticles,
  SQL_COLONNES_CATALOGUE,
  type BilanArticles,
  type ChampArticle,
  type ChampFacultatif,
  type ColonnesArticles,
} from "@/lib/catalogue-regles";
import { useStore } from "@/lib/store";
import { decoderCsv, tableauCsv } from "@/lib/traite";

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
  | { nom: "colonnes"; fichier: string; entete: string[]; corps: string[][]; colonnes: ColonnesArticles; presentes: ChampFacultatif[] }
  | { nom: "import"; faites: number; total: number }
  | { nom: "bilan"; texte: string; erreur: boolean; bilan?: BilanArticles };

const DETAIL_MAX = 100;
const ENCART = "rounded-lg border-2 px-3 py-2.5 font-semibold";

/** Script SQL à lancer soi-même dans Supabase, avec un bouton pour le copier. */
function ScriptColonnes({ manquantes }: { manquantes: ChampFacultatif[] }) {
  const [copie, setCopie] = useState(false);
  return (
    <div className="rounded-xl border-2 border-accent bg-accent/10 p-3">
      <p className="font-semibold">
        {manquantes.map((c) => LIBELLE_CHAMP[c]).join(", ")} : {manquantes.length > 1 ? "ces colonnes n'existent" : "cette colonne n'existe"} pas encore dans le catalogue.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        L'import fonctionne quand même : seules la référence et la désignation seront reprises. Pour tout garder, lancez d'abord ce script une seule fois dans Supabase (SQL Editor), puis rouvrez le fichier.
      </p>
      <pre className="mt-2 overflow-x-auto rounded-lg bg-secondary p-2 text-xs leading-relaxed">{SQL_COLONNES_CATALOGUE}</pre>
      <button
        type="button"
        className="tap-sm tap-outline mt-2"
        onClick={() => {
          void navigator.clipboard
            .writeText(SQL_COLONNES_CATALOGUE)
            .then(() => setCopie(true))
            .catch(() => setCopie(false));
        }}
      >
        {copie ? <Check className="size-5" aria-hidden /> : <Copy className="size-5" aria-hidden />}
        {copie ? "Script copié" : "Copier le script"}
      </button>
    </div>
  );
}

/** Bouton « Importer un catalogue (Excel / CSV) » : colonnes reconnues, aperçu, import par lots de 200 avec progression, bilan détaillé. */
export function ImportCodial() {
  const { importerArticles } = useStore();
  const lireColonnes = useServerFn(colonnesCatalogue);
  const champ = useRef<HTMLInputElement>(null);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [lecture, setLecture] = useState(false);

  async function ouvrir(fichier: File) {
    if (fichier.size > TAILLE_MAX) return setEtape({ nom: "bilan", texte: "Fichier trop volumineux (15 Mo au plus).", erreur: true });
    setLecture(true);
    try {
      const [entete, ...corps] = await lireTableau(fichier);
      if (!entete || corps.length === 0) return setEtape({ nom: "bilan", texte: "Ce fichier ne contient aucune ligne d'article sous sa ligne de titres.", erreur: true });
      // Colonnes facultatives déjà présentes en base ; si la question échoue, seules référence et désignation sont reprises.
      const base = await lireColonnes().catch(() => null);
      if (base && !base.ok) return setEtape({ nom: "bilan", texte: base.erreur, erreur: true });
      setEtape({ nom: "colonnes", fichier: fichier.name, entete, corps, colonnes: reconnaitreColonnes(entete), presentes: base?.presentes ?? [] });
    } catch {
      setEtape({ nom: "bilan", texte: "Ce fichier n'a pas pu être lu. Enregistrez-le en .xlsx ou en .csv (UTF-8) puis réessayez.", erreur: true });
    } finally {
      setLecture(false);
    }
  }

  async function importer(e: Extract<Etape, { nom: "colonnes" }>) {
    setEtape({ nom: "import", faites: 0, total: 0 });
    try {
      const champs = e.presentes.filter((c) => e.colonnes[c] >= 0);
      const bilan = await importerArticles(e.corps, e.colonnes, champs, (faites, total) => setEtape({ nom: "import", faites, total }));
      setEtape({ nom: "bilan", texte: `${resumeArticles(bilan)}.`, erreur: false, bilan });
    } catch (err) {
      const interrompu = err instanceof ImportInterrompu ? err : null;
      const deja = interrompu && interrompu.bilan.crees + interrompu.bilan.misAJour > 0 ? ` Déjà enregistré : ${resumeArticles(interrompu.bilan)}.` : "";
      setEtape({ nom: "bilan", texte: (interrompu?.message ?? "L'import s'est arrêté en cours de route. Relancez-le : aucun article ne sera doublé.") + deja, erreur: true });
    }
  }

  const colonnes = etape?.nom === "colonnes" ? etape : null;
  const nomColonne = (n: number) => colonnes?.entete[n]?.trim() || `Colonne ${n + 1}`;
  const choisir = (c: ChampArticle, n: number) => colonnes && setEtape({ ...colonnes, colonnes: { ...colonnes.colonnes, [c]: n } });
  const reconnus = colonnes ? CHAMPS_FACULTATIFS.filter((c) => colonnes.colonnes[c.champ] >= 0) : [];
  const manquantes = colonnes ? reconnus.filter((c) => !colonnes.presentes.includes(c.champ)).map((c) => c.champ) : [];
  const apercu: ChampArticle[] = ["reference", "designation", ...reconnus.map((c) => c.champ)];
  const ignorees = colonnes ? colonnes.entete.filter((t, n) => t.trim() !== "" && !Object.values(colonnes.colonnes).includes(n)) : [];
  const total = colonnes?.corps.length ?? 0;
  const memeColonne = colonnes !== null && colonnes.colonnes.reference >= 0 && colonnes.colonnes.reference === colonnes.colonnes.designation;

  function cellule(l: string[], c: ChampArticle) {
    const n = colonnes?.colonnes[c] ?? -1;
    const brut = n >= 0 ? (l[n] ?? "").trim() : "";
    if (!brut) return <span className="text-muted-foreground">—</span>;
    const numerique = CHAMPS_FACULTATIFS.find((f) => f.champ === c)?.nombre;
    if (!numerique) return brut;
    const valeur = nombreArticle(brut);
    return valeur === null ? <span className="font-semibold text-destructive">{brut} ?</span> : valeur.toLocaleString("fr-FR", { maximumFractionDigits: 4 });
  }

  return (
    <>
      <button type="button" className="tap tap-primary mt-2 w-full" onClick={() => champ.current?.click()} disabled={lecture}>
        <FileSpreadsheet className="size-6 shrink-0" aria-hidden />
        {lecture ? "Lecture du fichier…" : "Importer un catalogue (Excel / CSV)"}
      </button>
      <input
        ref={champ}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        aria-label="Fichier Excel ou CSV du catalogue d'articles"
        onChange={(e) => {
          const choisi = e.target.files?.[0];
          e.target.value = "";
          if (choisi) void ouvrir(choisi);
        }}
      />

      {/* Pendant l'import, la fenêtre ne se ferme pas : la progression reste visible jusqu'au bilan. */}
      <Dialog open={etape !== null} onOpenChange={(o) => !o && etape?.nom !== "import" && setEtape(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Importer un catalogue d'articles</DialogTitle>
            <DialogDescription className="text-base">
              {colonnes ? colonnes.fichier : etape?.nom === "import" ? "Import en cours, gardez cette fenêtre ouverte." : "Résultat de l'import."}
            </DialogDescription>
          </DialogHeader>

          {colonnes && (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (colonnes.colonnes.reference >= 0 && !memeColonne) void importer(colonnes);
              }}
            >
              <p className="rounded-xl bg-primary px-4 py-3 text-lg font-bold text-primary-foreground">
                {nombreFr(total)} ligne{total > 1 ? "s" : ""} détectée{total > 1 ? "s" : ""}
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className={ETIQUETTE}>
                  Colonne « Référence »
                  <select className="field font-normal" value={colonnes.colonnes.reference} onChange={(e) => choisir("reference", Number(e.target.value))} required>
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
                  Colonne « Désignation »
                  <select className="field font-normal" value={colonnes.colonnes.designation} onChange={(e) => choisir("designation", Number(e.target.value))}>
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
                <h3 className="font-semibold">Colonnes reconnues</h3>
                <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Colonnes reconnues">
                  {reconnus.map(({ champ: c, libelle }) => {
                    const gardee = colonnes.presentes.includes(c);
                    return (
                      <li key={c} className={"rounded-full border-2 px-3 py-1 text-sm font-semibold " + (gardee ? "border-success bg-success/10" : "border-border text-muted-foreground")}>
                        {libelle} ← « {nomColonne(colonnes.colonnes[c])} »{gardee ? "" : " · non enregistrée"}
                      </li>
                    );
                  })}
                  {reconnus.length === 0 && <li className="text-sm text-muted-foreground">Aucune colonne facultative (fournisseur, marque, prix, stock, famille) dans ce fichier.</li>}
                </ul>
                {ignorees.length > 0 && <p className="mt-1.5 text-sm text-muted-foreground">Colonnes laissées de côté : {ignorees.map((t) => `« ${t.trim()} »`).join(", ")}.</p>}
              </div>

              {manquantes.length > 0 && <ScriptColonnes manquantes={manquantes} />}

              <div>
                <h3 className="font-semibold">Aperçu des 5 premières lignes</h3>
                <div className="mt-1.5 overflow-x-auto rounded-xl border-2 border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-secondary">
                      <tr>
                        {apercu.map((c) => (
                          <th key={c} scope="col" className="whitespace-nowrap px-3 py-2">
                            {LIBELLE_CHAMP[c]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {colonnes.corps.slice(0, 5).map((l, n) => (
                        <tr key={n} className="border-t border-border">
                          {apercu.map((c) => (
                            <td key={c} className={"px-3 py-2 " + (c === "reference" ? "break-all font-mono font-bold" : c === "designation" ? "min-w-40" : "whitespace-nowrap")}>
                              {cellule(l, c)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <p className="text-sm text-muted-foreground">
                Une référence déjà au catalogue est simplement mise à jour (même fiche, code-barres et anciennes références gardés), une nouvelle est ajoutée : jamais de doublon. Les interventions, garanties et stocks camion déjà enregistrés ne changent pas.
              </p>
              {memeColonne && (
                <p role="alert" className={ENCART + " border-destructive bg-destructive/10 text-destructive"}>
                  La même colonne est choisie pour la référence et pour la désignation.
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className="tap tap-outline w-full" onClick={() => setEtape(null)}>
                  Annuler
                </button>
                <button type="submit" className="tap tap-primary w-full" disabled={colonnes.colonnes.reference < 0 || memeColonne}>
                  Importer {nombreFr(total)} ligne{total > 1 ? "s" : ""}
                </button>
              </div>
            </form>
          )}

          {etape?.nom === "import" && (
            <div className="flex flex-col gap-2" role="status">
              <Progress value={etape.total > 0 ? Math.round((etape.faites / etape.total) * 100) : 0} className="h-4" aria-label="Progression de l'import" />
              <p className="font-semibold">{etape.total > 0 ? progressionArticles(etape.faites, etape.total) : "Comparaison avec le catalogue…"}</p>
            </div>
          )}

          {etape?.nom === "bilan" && (
            <div className="flex flex-col gap-4">
              <p role={etape.erreur ? "alert" : "status"} className={ENCART + " text-lg " + (etape.erreur ? "border-destructive bg-destructive/10 text-destructive" : "border-success bg-success/10")}>
                {etape.texte}
              </p>
              {etape.bilan && (
                <dl className="grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ["Créés", etape.bilan.crees],
                      ["Mis à jour", etape.bilan.misAJour],
                      ["Ignorées", etape.bilan.ignorees.length],
                    ] as const
                  ).map(([libelle, n]) => (
                    <div key={libelle} className="panel p-3">
                      <dd className={"font-display text-3xl font-bold " + (libelle === "Ignorées" && n > 0 ? "text-destructive" : "text-primary")}>{nombreFr(n)}</dd>
                      <dt className="text-sm font-semibold text-muted-foreground">{libelle}</dt>
                    </div>
                  ))}
                </dl>
              )}
              {etape.bilan && etape.bilan.ignorees.length > 0 && (
                <div>
                  <h3 className="font-semibold">Lignes ignorées</h3>
                  <ul className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border-2 border-border text-sm" aria-label="Lignes ignorées">
                    {etape.bilan.ignorees.slice(0, DETAIL_MAX).map((l) => (
                      <li key={`${l.ligne}-${l.raison}`} className="border-b border-border px-3 py-1.5 last:border-b-0">
                        <span className="font-semibold">Ligne {nombreFr(l.ligne)}</span>
                        {l.reference && <span className="font-mono"> · {l.reference}</span>} : <span className="text-destructive">{l.raison}</span>
                      </li>
                    ))}
                  </ul>
                  {etape.bilan.ignorees.length > DETAIL_MAX && <p className="mt-1 text-sm text-muted-foreground">… et {nombreFr(etape.bilan.ignorees.length - DETAIL_MAX)} autres lignes.</p>}
                </div>
              )}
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
