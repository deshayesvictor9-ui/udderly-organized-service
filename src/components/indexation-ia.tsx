// « Indexer pour l'IA » dans les Docs techniques (administrateurs) : un fichier ou tout un dossier, page par page.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, CheckCircle2, Loader2, Square } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { FichierDocument } from "@/lib/documents-regles";
import { etatIndexation, indexerDocument } from "@/lib/indexation.functions";
import { useStore } from "@/lib/store";
import { estAdminConcession } from "@/lib/traite";

export const estPdf = (f: Pick<FichierDocument, "nom">) => /\.pdf$/i.test(f.nom);
type Progression = { fait: number; total: number; nom: string; page: number; pages: number };

export function useIndexationIa() {
  const { profil } = useStore();
  const admin = estAdminConcession(profil);
  const qc = useQueryClient();
  const lire = useServerFn(etatIndexation);
  const indexer = useServerFn(indexerDocument);
  const cle = ["indexation-ia", profil.id, profil.concessionId] as const;
  const etat = useQuery({ queryKey: cle, queryFn: () => lire(), enabled: admin, staleTime: 60_000 });
  const [progression, setProgression] = useState<Progression | null>(null);
  const arret = useRef(false);
  // Quitter l'écran arrête l'indexation après la page en cours.
  useEffect(() => () => void (arret.current = true), []);

  const fichiers = etat.data?.etat === "ok" ? etat.data.fichiers : null;
  const index = useMemo(() => new Map((fichiers ?? []).map((f) => [f.chemin, f])), [fichiers]);
  const aJour = (f: FichierDocument) => {
    const i = index.get(f.cle);
    return Boolean(i && i.etat !== "en_cours" && Number(i.taille) === f.taille);
  };

  /** `forcer` : relit même un fichier déjà indexé et inchangé. */
  async function lancer(demandes: FichierDocument[], forcer: boolean) {
    const liste = demandes.filter((f) => estPdf(f) && (forcer || !aJour(f)));
    if (liste.length === 0) return void toast.info("Tout est déjà indexé.");
    if (progression) return;
    arret.current = false;
    let reussis = 0;
    let sansTexte = 0;
    let sansSens = false;
    const echecs: string[] = [];
    for (const [n, f] of liste.entries()) {
      if (arret.current) break;
      let page: number | null = 1;
      let pages = 0;
      let relances = 0;
      while (page !== null && !arret.current) {
        setProgression({ fait: n, total: liste.length, nom: f.nom, page, pages });
        try {
          const r: Awaited<ReturnType<typeof indexer>> = await indexer({ data: { cle: f.cle, page, forcer } });
          if (!r.ok) {
            echecs.push(`${f.nom} : ${r.erreur}`);
            break;
          }
          pages = r.pages;
          sansSens = sansSens || r.sansSens === true;
          page = r.suivante;
          if (page === null) {
            reussis += 1;
            if (r.morceaux === 0) sansTexte += 1;
          }
        } catch {
          // Coupure réseau ou appel trop long : la même page est retentée une fois.
          if (relances++ > 0) {
            echecs.push(`${f.nom} : interrompu (réseau)`);
            break;
          }
        }
      }
    }
    setProgression(null);
    await qc.invalidateQueries({ queryKey: cle });
    if (reussis > 0) toast.success(`${reussis} document${reussis > 1 ? "s" : ""} indexé${reussis > 1 ? "s" : ""} pour l'IA`);
    if (sansTexte > 0) toast.info(`${sansTexte} PDF sans texte lisible (plan ou photo) : l'IA ne peut pas les lire.`, { duration: 10_000 });
    if (sansSens) toast.info("Indexation faite par mots seulement : Google limite la recherche par sens avec votre clé.", { duration: 10_000 });
    if (echecs.length > 0) toast.error(`${echecs.length} échec${echecs.length > 1 ? "s" : ""}. ${echecs.slice(0, 3).join(" — ")}`, { duration: 20_000 });
  }

  return { admin, etat: etat.data, index, aJour, lancer, progression, arreter: () => void (arret.current = true) };
}

export type IndexationIa = ReturnType<typeof useIndexationIa>;

export function ProgressionIndexation({ indexation }: { indexation: IndexationIa }) {
  if (!indexation.admin) return null;
  const p = indexation.progression;
  if (indexation.etat?.etat === "base-absente") return <p className="panel p-3 text-base text-muted-foreground">« Indexer pour l'IA » : exécutez d'abord le script SQL de l'assistant dans Supabase.</p>;
  if (!p) return null;
  return (
    <div role="status" className="panel flex items-center gap-3 border-2 border-primary p-3">
      <Loader2 className="size-7 shrink-0 animate-spin text-primary-text motion-reduce:animate-none" aria-hidden />
      <p className="min-w-0 flex-1 break-words font-semibold leading-tight">
        Indexation {p.fait + 1}/{p.total} : {p.nom}
        <span className="block text-sm font-normal text-muted-foreground">{p.pages > 0 ? `Page ${p.page} sur ${p.pages}. ` : ""}Gardez cet écran ouvert.</span>
      </p>
      <button type="button" className="tap tap-outline min-h-12 px-3 text-base" onClick={indexation.arreter}>
        <Square className="size-5" aria-hidden />
        Arrêter
      </button>
    </div>
  );
}

export function IndexerFichier({ fichier, indexation }: { fichier: FichierDocument; indexation: IndexationIa }) {
  if (!indexation.admin || indexation.etat?.etat !== "ok" || !estPdf(fichier)) return null;
  const connu = indexation.index.get(fichier.cle);
  const fait = indexation.aJour(fichier);
  return (
    <button type="button" disabled={indexation.progression !== null} onClick={() => void indexation.lancer([fichier], true)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60">
      {fait ? <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden /> : <Bot className="size-5 shrink-0" aria-hidden />}
      {fait ? (connu?.etat === "sans_texte" ? "Sans texte lisible — Réindexer" : "Indexé pour l'IA — Réindexer") : "Indexer pour l'IA"}
    </button>
  );
}

export function IndexerDossier({ fichiers, indexation, libelle }: { fichiers: FichierDocument[]; indexation: IndexationIa; libelle: string }) {
  if (!indexation.admin || indexation.etat?.etat !== "ok") return null;
  const pdfs = fichiers.filter(estPdf);
  if (pdfs.length === 0) return null;
  const restants = pdfs.filter((f) => !indexation.aJour(f)).length;
  return (
    <button type="button" className="tap tap-outline w-full text-base" disabled={indexation.progression !== null || restants === 0} onClick={() => void indexation.lancer(pdfs, false)}>
      <Bot className="size-5 shrink-0" aria-hidden />
      {restants === 0 ? `${libelle} : déjà indexé pour l'IA` : `Indexer ${libelle.toLowerCase()} pour l'IA (${restants} PDF)`}
    </button>
  );
}
