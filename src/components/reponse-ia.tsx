// Affichage d'une réponse de l'assistant : texte mis en forme (sans HTML venu de l'IA) et « 3. Sources utilisées ».
import { AlertTriangle, BookOpen, ExternalLink, FileText, Globe, History, Lightbulb } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import type { SourceDoc, SourcesReponse } from "@/lib/assistant-regles";
import { formatDate } from "@/lib/traite";

const PUCE = "mx-0.5 inline-flex items-center rounded-md border border-border bg-secondary px-1.5 align-baseline text-sm font-bold text-secondary-foreground";

/** **gras** et repères [D1], [H2], [Général]. */
function enLigne(texte: string, docs: Map<string, SourceDoc>, ouvrir: (d: SourceDoc) => void): ReactNode[] {
  return texte.split(/(\*\*[^*]+\*\*|\[[^\]\n]{1,60}\])/g).map((morceau, i) => {
    if (/^\*\*[^*]+\*\*$/.test(morceau)) return <strong key={i}>{enLigne(morceau.slice(2, -2), docs, ouvrir)}</strong>;
    const repere = /^\[([^\]]+)\]$/.exec(morceau)?.[1];
    if (!repere) return <Fragment key={i}>{morceau}</Fragment>;
    const parties = repere.split(/[,;]/).map((p) => p.trim());
    if (!parties.every((p) => /^([DH]\d{1,2}|g[ée]n[ée]ral)$/i.test(p))) return <Fragment key={i}>{morceau}</Fragment>;
    return (
      <Fragment key={i}>
        {parties.map((p) => {
          const doc = docs.get(p);
          return doc ? (
            <button key={p} type="button" className={PUCE + " min-h-7 text-primary-text underline"} onClick={() => ouvrir(doc)} title={`${doc.nom} — page ${doc.page}`}>
              {p}
            </button>
          ) : (
            <span key={p} className={PUCE}>
              {/^g/i.test(p) ? "Général" : p}
            </span>
          );
        })}
      </Fragment>
    );
  });
}

type Bloc = { type: "titre"; texte: string } | { type: "texte"; texte: string } | { type: "liste"; ordonnee: boolean; lignes: { texte: string; retrait: boolean; numero?: number }[] };

function blocs(texte: string): Bloc[] {
  const resultat: Bloc[] = [];
  for (const brute of texte.split("\n")) {
    const ligne = brute.trimEnd();
    if (!ligne.trim() || /^-{3,}$/.test(ligne.trim())) continue;
    const titre = /^#{1,4}\s+(.*)$/.exec(ligne);
    const puce = /^(\s*)(?:[-*•]|(\d{1,2})[.)])\s+(.*)$/.exec(ligne);
    if (titre) resultat.push({ type: "titre", texte: titre[1]! });
    else if (puce) {
      const item = { texte: puce[3]!, retrait: puce[1]!.length >= 2, ...(puce[2] ? { numero: Number(puce[2]) } : {}) };
      const dernier = resultat[resultat.length - 1];
      if (dernier?.type === "liste") dernier.lignes.push(item);
      else resultat.push({ type: "liste", ordonnee: Boolean(puce[2]), lignes: [item] });
    } else resultat.push({ type: "texte", texte: ligne.trim() });
  }
  return resultat;
}

export function ReponseIa({ contenu, sources, ouvrirDoc }: { contenu: string; sources: SourcesReponse | null; ouvrirDoc: (d: SourceDoc) => void }) {
  const docs = new Map((sources?.docs ?? []).map((d) => [d.ref, d]));
  const ligne = (t: string) => enLigne(t, docs, ouvrirDoc);
  return (
    <div className="flex flex-col gap-2 text-lg leading-snug wrap-anywhere">
      {blocs(contenu).map((b, i) =>
        b.type === "titre" ? (
          <h3 key={i} className="mt-2 text-xl font-bold leading-tight text-primary-text first:mt-0">
            {ligne(b.texte)}
          </h3>
        ) : b.type === "texte" ? (
          <p key={i}>{ligne(b.texte)}</p>
        ) : (
          <ul key={i} className="flex flex-col gap-1.5">
            {b.lignes.map((l, n) => (
              <li key={n} className={"grid grid-cols-[1.75rem_minmax(0,1fr)] gap-1 " + (l.retrait ? "ml-7" : "")}>
                <span aria-hidden={l.numero === undefined} className="font-bold text-primary-text">
                  {l.numero !== undefined ? `${l.numero}.` : "•"}
                </span>
                <span>{ligne(l.texte)}</span>
              </li>
            ))}
          </ul>
        ),
      )}
      {sources && <Sources sources={sources} ouvrirDoc={ouvrirDoc} />}
    </div>
  );
}

function Groupe({ titre, icone: Icone, children }: { titre: string; icone: typeof FileText; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="flex items-center gap-2 text-base font-bold">
        <Icone className="size-5 shrink-0 text-primary-text" aria-hidden />
        {titre}
      </h4>
      {children}
    </div>
  );
}

function Sources({ sources, ouvrirDoc }: { sources: SourcesReponse; ouvrirDoc: (d: SourceDoc) => void }) {
  const aucune = !sources.docs.length && !sources.cas.length && !sources.web.length;
  return (
    <section aria-label="Sources utilisées" className="mt-2 flex flex-col gap-3 border-t border-border pt-3 text-base">
      <h3 className="text-xl font-bold leading-tight text-primary-text">3. Sources utilisées</h3>
      {sources.docs.length > 0 && (
        <Groupe titre="Documentation officielle" icone={BookOpen}>
          <ul className="flex flex-col gap-1">
            {sources.docs.map((d) => (
              <li key={d.ref}>
                <button type="button" onClick={() => ouvrirDoc(d)} className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-border px-2 py-1 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
                  <span className={PUCE}>{d.ref}</span>
                  <span className="min-w-0 flex-1 break-words font-semibold text-primary-text">
                    {d.nom} — page {d.page}
                  </span>
                  <ExternalLink className="size-5 shrink-0" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </Groupe>
      )}
      {sources.cas.length > 0 && (
        <Groupe titre="Historique atelier" icone={History}>
          <ul className="flex flex-col gap-1.5">
            {sources.cas.map((c) => (
              <li key={c.ref} className="rounded-lg border border-border px-2 py-1.5">
                <span className={PUCE}>{c.ref}</span> <span className="font-semibold">{formatDate(c.date)}</span> · {c.modele}
                {c.ferme && ` · ${c.ferme}`}
                <span className="block text-muted-foreground">{c.probleme}</span>
                {c.pieces.length > 0 && <span className="block text-sm">Pièces : {c.pieces.join(", ")}</span>}
              </li>
            ))}
          </ul>
        </Groupe>
      )}
      {sources.web.length > 0 && (
        <Groupe titre="Recherche web" icone={Globe}>
          <ul className="flex flex-col gap-1">
            {sources.web.map((w) => (
              <li key={w.url}>
                <a href={w.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 break-all text-primary-text underline">
                  {w.titre}
                </a>
              </li>
            ))}
          </ul>
        </Groupe>
      )}
      {/* Bloc de suggestions fourni par Google, isolé : il ne peut rien exécuter dans l'application. */}
      {sources.suggestionsGoogle && <iframe title="Suggestions de recherche Google" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank">${sources.suggestionsGoogle}`} className="h-16 w-full rounded-lg border-0 bg-card" />}
      {(sources.general || aucune) && (
        <Groupe titre="Connaissances générales de l'IA — à vérifier" icone={Lightbulb}>
          <p className="text-muted-foreground">{aucune ? "Aucun document ni ancien dépannage cité : à confirmer dans la documentation." : "Les passages marqués « Général » ne viennent ni de vos documents ni de votre historique."}</p>
        </Groupe>
      )}
      {sources.aVerifier.length > 0 && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-destructive p-2 font-semibold text-destructive-text">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>Référence absente de vos documents et de votre historique, à vérifier avant de commander : {sources.aVerifier.join(", ")}</span>
        </p>
      )}
    </section>
  );
}
