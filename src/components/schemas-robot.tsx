// Fiche robot : les documents du stockage qui concernent ce robot (modèle et année), puis les communs.
import { useMemo, useState } from "react";
import { LigneDocument, useOuvertureDocument } from "@/components/ligne-document";
import { rechercherDocuments, type FichierDocument } from "@/lib/documents-regles";
import type { DocumentsRobot } from "@/lib/documents-robots";
import type { Modele } from "@/lib/traite";

const RECHERCHE_DES = 9;

export function SchemasRobot({ documents, modele }: { documents: DocumentsRobot; modele: Modele | null }) {
  const actions = useOuvertureDocument();
  const [q, setQ] = useState("");
  const { selonAnnee, communs, annee } = documents;
  const tous = useMemo(() => [...selonAnnee, ...communs], [selonAnnee, communs]);
  const resultats = useMemo(() => rechercherDocuments(tous, q), [tous, q]);
  const famille = modele === "VMS Classic" ? "Classic" : modele === "VMS V300" ? "V300" : null;
  // Les documents communs sont rangés par dossier, repliés quand la liste est longue.
  const dossiers = useMemo(() => {
    const groupes = new Map<string, FichierDocument[]>();
    for (const f of communs) {
      const dossier = f.chemin.slice(0, Math.max(0, f.chemin.length - f.nom.length - 1));
      groupes.set(dossier, [...(groupes.get(dossier) ?? []), f]);
    }
    return [...groupes];
  }, [communs]);
  const liste = (fichiers: FichierDocument[], avecDossier: boolean) => (
    <ul className="flex flex-col gap-2">
      {fichiers.map((f) => (
        <LigneDocument key={f.cle} fichier={f} avecDossier={avecDossier} actions={actions} />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      {tous.length >= RECHERCHE_DES && (
        <input type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un schéma…" aria-label="Chercher dans les documents de ce robot" autoComplete="off" />
      )}
      {q.trim() ? (
        resultats.length > 0 ? (
          liste(resultats, true)
        ) : (
          <p className="panel p-4 text-center" role="status">
            Aucun document trouvé.
          </p>
        )
      ) : (
        <>
          {selonAnnee.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xl font-bold">{annee ? `Pour son année (${annee})` : "Selon l'année"}</h3>
              {!annee && (
                <p className="rounded-lg bg-secondary p-3 font-medium">
                  Année de ce robot inconnue : tous les schémas {famille ?? ""} sont affichés. Choisissez sa tranche d'années avec « Modifier ».
                </p>
              )}
              {liste(selonAnnee, true)}
            </section>
          )}
          {communs.length > 0 && (
            <section className="flex flex-col gap-2">
              <h3 className="text-xl font-bold">{famille ? `Pour tous les ${famille}` : "Pour tous les robots"}</h3>
              {dossiers.map(([dossier, fichiers]) =>
                dossier && communs.length >= RECHERCHE_DES ? (
                  <details key={dossier} className="flex flex-col gap-2">
                    <summary className="panel min-h-14 cursor-pointer break-words p-4 font-semibold">
                      {dossier.replaceAll("/", " / ")} ({fichiers.length})
                    </summary>
                    <div className="mt-2">{liste(fichiers, false)}</div>
                  </details>
                ) : (
                  <div key={dossier}>{liste(fichiers, true)}</div>
                ),
              )}
            </section>
          )}
        </>
      )}
      {actions.dialogue}
    </div>
  );
}
