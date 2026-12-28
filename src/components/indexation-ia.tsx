import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { FichierDocument } from "@/lib/documents-regles";
import { compteFile, inchangé, type PreparationPdf } from "@/lib/indexation-file";
import { suivreFile, preparerFile, lancerFile, piloterFile } from "@/lib/indexation-file.functions";
import { useStore } from "@/lib/store";
import { estAdminConcession } from "@/lib/traite";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
export const estPdf = (f: Pick<FichierDocument, "nom">) => /\.pdf$/i.test(f.nom);
export function useIndexationIa() {
  const { profil } = useStore();
  const admin = estAdminConcession(profil);
  const qc = useQueryClient();
  const lire = useServerFn(suivreFile),
    preparer = useServerFn(preparerFile),
    demarrer = useServerFn(lancerFile),
    piloter = useServerFn(piloterFile);
  const cle = ["indexation-file", profil.id, profil.concessionId];
  // Read-only refresh: the browser never runs a worker.
  const suivi = useQuery({
    queryKey: cle,
    queryFn: () => lire(),
    enabled: admin,
    refetchInterval: (q) =>
      q.state.data?.ok &&
      !q.state.data.pause &&
      q.state.data.fichiers.some((f) => f.statut === "en_cours" || f.statut === "en_attente")
        ? 3000
        : false,
  });
  const [preparation, setPreparation] = useState<PreparationPdf[] | null>(null);
  const [forces, setForces] = useState<string[]>([]);
  const prepare = useMutation({
    mutationFn: async (fichiers: FichierDocument[]) =>
      preparer({ data: { cles: fichiers.filter(estPdf).map((f) => f.cle) } }),
    onSuccess: (r) => {
      if (r.ok) {
        setPreparation(r.fichiers);
        setForces([]);
      } else toast.error(r.erreur);
    },
    onError: () => toast.error("Préparation impossible. Vérifiez le réseau."),
  });
  const lance = useMutation({
    mutationFn: () =>
      demarrer({
        data: {
          demandes: (preparation ?? []).map((p) => ({
            cle: p.fichier.cle,
            selectionne: p.selectionne,
            forcer: forces.includes(p.fichier.cle),
          })),
        },
      }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: cle });
      if (r.ok) {
        setPreparation(null);
        toast.success("Indexation lancée en arrière-plan.");
      } else toast.error(r.erreur);
    },
    onError: () =>
      toast.error("Démarrage non confirmé. Cliquez sur Reprendre : la file reste enregistrée."),
  });
  const commande = useMutation({
    mutationFn: (action: "pause" | "reprendre" | "erreurs") => piloter({ data: { action } }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: cle });
      if (!r.ok) toast.error(r.erreur);
    },
    onError: () => toast.error("Commande non confirmée. Réessayez."),
  });
  const fichiers = suivi.data?.ok ? suivi.data.fichiers : [];
  const index = new Map(fichiers.map((f) => [f.r2_key, f]));
  return {
    admin,
    etat: suivi.data?.ok ? { etat: "ok" as const } : undefined,
    erreur:
      suivi.data && !suivi.data.ok
        ? suivi.data.erreur
        : suivi.isError
          ? "Suivi indisponible. Vérifiez le réseau."
          : null,
    index,
    aJour: (f: FichierDocument) => inchangé(f, index.get(f.cle)),
    lancer: (f: FichierDocument[], _forcer: boolean) => prepare.mutate(f),
    progression: prepare.isPending ? {} : null,
    preparation,
    setPreparation,
    forces,
    setForces,
    lance,
    commande,
    fichiers,
    pause: suivi.data?.ok && suivi.data.pause,
    actualiser: () => suivi.refetch(),
  };
}
export type IndexationIa = ReturnType<typeof useIndexationIa>;
export function ProgressionIndexation({ indexation: i }: { indexation: IndexationIa }) {
  if (!i.admin) return null;
  const c = compteFile(i.fichiers);
  const courant = i.fichiers.find((f) => f.statut === "en_cours");
  return (
    <>
      {i.erreur && (
        <div role="alert" className="panel p-3">
          {i.erreur}
          <button className="tap tap-outline mt-2" onClick={() => void i.actualiser()}>
            Actualiser le suivi
          </button>
        </div>
      )}
      {c.total > 0 && (
        <section aria-label="Suivi de l’indexation" className="panel space-y-3 p-4">
          <h3 className="text-xl font-bold">Indexation des PDF {i.pause ? "— En pause" : ""}</h3>
          <p>
            {c.indexe} / {c.total} documents indexés — {c.pourcent} % traités
          </p>
          <progress
            aria-label="Avancement global"
            value={c.terminees}
            max={c.total}
            className="h-3 w-full accent-primary"
          />
          <p className="text-sm text-muted-foreground">
            En attente : {c.en_attente} · En cours : {c.en_cours} · Indexés : {c.indexe} · Ignorés :{" "}
            {c.ignore} · En erreur : {c.erreur}
          </p>
          {courant && (
            <p role="status" className="break-words font-semibold">
              {courant.nom_fichier} — page {courant.pages_indexees} / {courant.pages_totales || "?"}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Vous pouvez fermer cet écran. Une pause prend effet après la tranche en cours.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className="tap tap-outline"
              disabled={i.commande.isPending}
              onClick={() => i.commande.mutate(i.pause ? "reprendre" : "pause")}
            >
              {i.pause ? "Reprendre" : "Mettre en pause"}
            </button>
            <button
              className="tap tap-outline"
              disabled={i.commande.isPending}
              onClick={() => i.commande.mutate("reprendre")}
            >
              Reprendre le traitement
            </button>
            <button
              className="tap tap-outline"
              disabled={i.commande.isPending || c.erreur === 0}
              onClick={() => i.commande.mutate("erreurs")}
            >
              Relancer uniquement les erreurs
            </button>
          </div>
          {c.erreur + c.ignore > 0 && (
            <details>
              <summary className="cursor-pointer py-3 font-semibold">
                Documents ignorés ou en erreur
              </summary>
              <ul className="space-y-2">
                {i.fichiers
                  .filter((f) => f.statut === "erreur" || f.statut === "ignore")
                  .map((f) => (
                    <li key={f.id} className="break-words text-sm">
                      {f.nom_fichier} : {f.erreur_message ?? f.statut}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </section>
      )}
      <PreparationIndexation indexation={i} />
    </>
  );
}
export function PreparationIndexation({ indexation: i }: { indexation: IndexationIa }) {
  return (
    <Dialog
      open={i.preparation !== null}
      onOpenChange={(o) => {
        if (!o && !i.lance.isPending) i.setPreparation(null);
      }}
    >
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Préparer l’indexation IA</DialogTitle>
          <DialogDescription>
            La dernière année de chaque famille est présélectionnée. Les PDF restent dans leur
            dossier ; aucun texte existant n’est supprimé avant la fin de son remplacement.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-3 overflow-y-auto">
          {i.preparation?.map((p) => (
            <div key={p.fichier.cle} className="panel space-y-1 p-3">
              <label className="flex min-h-14 items-center gap-3">
                <input
                  type="checkbox"
                  className="bigcheck shrink-0"
                  checked={p.selectionne}
                  disabled={i.lance.isPending}
                  onChange={(e) =>
                    i.setPreparation(
                      (l) =>
                        l?.map((x) =>
                          x.fichier.cle === p.fichier.cle
                            ? { ...x, selectionne: e.target.checked }
                            : x,
                        ) ?? null,
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <strong className="block">{p.fichier.nom}</strong>
                  <span className="block text-sm text-muted-foreground">
                    {p.motif}
                    {p.annee ? ` — ${p.annee}` : ""}
                  </span>
                  <span className="text-xs text-muted-foreground">{p.fichier.chemin}</span>
                </span>
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={i.forces.includes(p.fichier.cle)}
                  disabled={i.lance.isPending || !p.selectionne}
                  onChange={(e) =>
                    i.setForces((l) =>
                      e.target.checked
                        ? [...l, p.fichier.cle]
                        : l.filter((k) => k !== p.fichier.cle),
                    )
                  }
                />
                Forcer la réindexation de ce fichier
              </label>
            </div>
          ))}
        </div>
        <button
          className="tap tap-primary shrink-0"
          disabled={i.lance.isPending || !i.preparation?.some((p) => p.selectionne)}
          onClick={() => i.lance.mutate()}
        >
          {i.lance.isPending ? "Enregistrement de la file…" : "Lancer l’indexation en arrière-plan"}
        </button>
      </DialogContent>
    </Dialog>
  );
}
export function IndexerFichier({
  fichier,
  indexation: i,
}: {
  fichier: FichierDocument;
  indexation: IndexationIa;
}) {
  if (!i.admin || i.etat?.etat !== "ok" || !estPdf(fichier)) return null;
  return (
    <button
      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-primary-text"
      disabled={i.progression !== null}
      onClick={() => i.lancer([fichier], false)}
    >
      <Bot className="size-5 shrink-0" aria-hidden />
      {i.aJour(fichier) ? "Déjà indexé — Préparer" : "Indexer pour l’IA"}
    </button>
  );
}
export function IndexerDossier({
  fichiers,
  indexation: i,
  libelle,
}: {
  fichiers: FichierDocument[];
  indexation: IndexationIa;
  libelle: string;
}) {
  if (!i.admin || i.etat?.etat !== "ok" || !fichiers.some(estPdf)) return null;
  return (
    <button
      className="tap tap-outline"
      disabled={i.progression !== null}
      onClick={() => i.lancer(fichiers, false)}
    >
      <Bot className="size-5" aria-hidden />
      {libelle} — Préparer l’indexation IA
    </button>
  );
}
