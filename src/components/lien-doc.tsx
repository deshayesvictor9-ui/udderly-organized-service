import { ExternalLink, FileText } from "lucide-react";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import type { DocTechnique } from "@/lib/traite";

/** Ouvre le PDF dans un nouvel onglet (lecteur du téléphone ou du navigateur). */
export function LienDoc({ doc, className, children }: { doc: Pick<DocTechnique, "chemin" | "titre">; className: string; children: ReactNode }) {
  const { liensDocs } = useStore();
  const lien = liensDocs[doc.chemin];
  if (!lien) {
    return (
      <span className={className + " cursor-wait opacity-60"} role="status">
        {children}
      </span>
    );
  }
  return (
    <a href={lien} target="_blank" rel="noopener noreferrer" className={className} aria-label={`Ouvrir ${doc.titre} (PDF, nouvel onglet)`}>
      {children}
    </a>
  );
}

/** Documents de la bibliothèque qui concernent un équipement. */
export function ListeDocs({ docs, charge, vide }: { docs: DocTechnique[]; charge: boolean; vide?: string }) {
  if (!charge) return <p className="panel p-6 text-center text-lg text-muted-foreground">Chargement des documents…</p>;
  if (docs.length === 0) {
    return <p className="panel p-6 text-center text-lg">{vide ?? "Aucun document pour cet équipement."} L'admin en ajoute dans Paramètres, onglet « Docs techniques ».</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {docs.map((d) => (
        <li key={d.id}>
          <LienDoc
            doc={d}
            className="panel grid min-h-18 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 p-4 hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
          >
            <FileText className="size-8 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 font-display text-xl font-bold leading-tight">{d.titre}</span>
            <ExternalLink className="size-6 shrink-0 text-primary" aria-hidden />
          </LienDoc>
        </li>
      ))}
    </ul>
  );
}
