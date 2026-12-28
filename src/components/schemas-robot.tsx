// Fiche robot : les documents du stockage qui concernent ce robot (modèle et année), puis les communs.
import { useMemo, useState } from "react";
import { LigneDocument, useOuvertureDocument } from "@/components/ligne-document";
import {
  contenuDossier,
  filAriane,
  rechercherDocuments,
  type FichierDocument,
} from "@/lib/documents-regles";
import { ChevronRight, Folder } from "lucide-react";
import type { DocumentsRobot } from "@/lib/documents-robots";
import type { Modele } from "@/lib/traite";

export function SchemasRobot({
  documents,
  modele,
}: {
  documents: DocumentsRobot;
  modele: Modele | null;
}) {
  const actions = useOuvertureDocument();
  const [q, setQ] = useState("");
  const [dossier, setDossier] = useState("");
  const { selonAnnee, communs, annee } = documents;
  const tous = useMemo(() => [...selonAnnee, ...communs], [selonAnnee, communs]);
  const resultats = useMemo(() => rechercherDocuments(tous, q), [tous, q]);
  const famille = modele === "VMS Classic" ? "Classic" : modele === "VMS V300" ? "V300" : null;
  const contenu = useMemo(() => contenuDossier(tous, [], dossier), [tous, dossier]);
  const liste = (fichiers: FichierDocument[], avecDossier: boolean) => (
    <ul className="flex flex-col gap-2">
      {fichiers.map((f) => (
        <LigneDocument key={f.cle} fichier={f} avecDossier={avecDossier} actions={actions} />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      {
        <input
          type="search"
          className="field"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher un schéma…"
          aria-label="Chercher dans les documents de ce robot"
          autoComplete="off"
        />
      }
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
          {selonAnnee.length > 0 && !annee && (
            <p className="rounded-lg bg-secondary p-3 font-medium">
              Année de ce robot inconnue : tous les schémas {famille ?? ""} sont affichés.
              Choisissez sa tranche d'années avec « Modifier ».
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {famille ?? "Robot"}
            {annee ? ` · ${annee}` : ""} · Documents adaptés et documents communs
          </p>
          <nav
            aria-label="Dossiers des documents du robot"
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              className="tap min-h-12 px-2 text-primary-text"
              onClick={() => setDossier("")}
            >
              Documents
            </button>
            {filAriane(dossier).map((m) => (
              <span key={m.chemin} className="flex min-w-0 items-center">
                <ChevronRight className="size-4 shrink-0" aria-hidden />
                <button
                  type="button"
                  className="tap min-h-12 break-words px-2 text-left text-primary-text"
                  onClick={() => setDossier(m.chemin)}
                  aria-current={m.chemin === dossier ? "page" : undefined}
                >
                  {m.nom}
                </button>
              </span>
            ))}
          </nav>
          {contenu.dossiers.map((d) => (
            <button
              key={d.chemin}
              type="button"
              className="panel flex min-h-16 items-center gap-3 p-3 text-left hover:bg-secondary"
              onClick={() => setDossier(d.chemin)}
            >
              <Folder className="size-8 shrink-0 text-primary-text" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-lg font-bold">{d.nom}</span>
                <span className="text-sm text-muted-foreground">
                  {d.fichiers} fichier{d.fichiers > 1 ? "s" : ""}
                </span>
              </span>
              <ChevronRight className="size-6 shrink-0" aria-hidden />
            </button>
          ))}
          {liste(contenu.fichiers, false)}
          {!contenu.dossiers.length && !contenu.fichiers.length && (
            <p role="status">Aucun document dans ce dossier.</p>
          )}
        </>
      )}
      {actions.dialogue}
    </div>
  );
}
