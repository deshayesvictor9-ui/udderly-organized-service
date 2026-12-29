// Super-Admin : les avis des techniciens sur les réponses de l'assistant IA.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { listerAvisIa } from "@/lib/avis-ia.functions";

export function AvisIa() {
  const lister = useServerFn(listerAvisIa);
  const [ouvert, setOuvert] = useState(false);
  const [inutiles, setInutiles] = useState(true);
  const q = useQuery({ queryKey: ["super-admin", "avis-ia"], queryFn: () => lister(), enabled: ouvert });
  const tous = q.data?.ok ? q.data.avis : [];
  const affiches = inutiles ? tous.filter((a) => a.vote === -1) : tous;
  return (
    <details className="panel mt-5 p-4" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary className="min-h-12 cursor-pointer content-center text-2xl font-bold">Avis sur l'IA Dépannage</summary>
      {q.isPending && ouvert && <p role="status" className="text-muted-foreground">Chargement…</p>}
      {(q.isError || (q.data && !q.data.ok)) && (
        <p role="alert" className="font-semibold">
          {q.data && !q.data.ok ? q.data.erreur : "Les avis n'ont pas pu être chargés."}
        </p>
      )}
      {q.data?.ok && (
        <>
          <p className="mt-2 font-semibold">
            {tous.filter((a) => a.vote === 1).length} « a aidé » · {tous.filter((a) => a.vote === -1).length} « pas utile » (100 derniers avis)
          </p>
          <label className="flex min-h-12 items-center gap-3">
            <input type="checkbox" className="bigcheck" checked={inutiles} onChange={(e) => setInutiles(e.target.checked)} />
            Seulement « pas utile »
          </label>
          {affiches.length === 0 && <p className="text-muted-foreground">Aucun avis à afficher.</p>}
          <ul className="flex flex-col gap-2">
            {affiches.map((a) => (
              <li key={a.id} className="rounded-lg border border-border p-3">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {a.vote === 1 ? <ThumbsUp className="size-5 text-success" aria-label="A aidé" /> : <ThumbsDown className="size-5 text-destructive" aria-label="Pas utile" />}
                  {a.auteur} · {a.concession} · {new Date(a.date).toLocaleDateString("fr-FR")}
                </p>
                {a.commentaire && <p className="mt-1 whitespace-pre-wrap">« {a.commentaire} »</p>}
                <details className="mt-1">
                  <summary className="cursor-pointer text-primary-text underline">Voir la question et la réponse</summary>
                  <p className="mt-1 whitespace-pre-wrap font-semibold">{a.question}</p>
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{a.reponse}</p>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
