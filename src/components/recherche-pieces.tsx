import { Plus, Search, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useRecherchePieces } from "@/lib/store";
import { motsRecherche, normaliserReference, RECHERCHE_PIECES_MIN, surlignerRecherche, type Piece, type PieceCatalogue } from "@/lib/traite";

/** Texte avec les mots recherchés mis en évidence. */
function Surligne({ texte, mots }: { texte: string; mots: string[] }) {
  return (
    <>
      {surlignerRecherche(texte, mots).map((m, n) =>
        m.trouve ? (
          <mark key={n} className="rounded-sm bg-accent/30 text-inherit">
            {m.texte}
          </mark>
        ) : (
          <span key={n}>{m.texte}</span>
        ),
      )}
    </>
  );
}

/**
 * Recherche d'une pièce par nom ou référence (plusieurs mots, dans n'importe quel ordre) : un appui sur un résultat
 * l'ajoute à l'intervention, le champ se vide et garde le curseur pour la pièce suivante.
 */
export function RecherchePieces({
  pieces,
  onAjouter,
  onCreer,
  prefixe,
  onTexteChange,
  libelleCreation = "Créer une nouvelle pièce",
}: {
  /** Pièces déjà dans l'intervention, pour signaler celles qui y sont. */
  pieces: Piece[];
  onAjouter: (piece: PieceCatalogue) => void;
  /** « Créer une nouvelle pièce », avec le texte tapé. */
  onCreer: (texte: string) => void;
  prefixe: string;
  /** Permet à l'ajout manuel de conserver un nom libre sans sélectionner le catalogue. */
  onTexteChange?: (texte: string) => void;
  libelleCreation?: string;
}) {
  const [texte, setTexte] = useState("");
  const champ = useRef<HTMLInputElement>(null);
  const liste = useId();
  const { resultats, actif, chargement } = useRecherchePieces(texte);
  const mots = motsRecherche(texte);
  const dejaLa = (reference: string) => pieces.find((p) => normaliserReference(p.reference) === normaliserReference(reference))?.quantite ?? 0;

  function changerTexte(valeur: string) {
    setTexte(valeur);
    onTexteChange?.(valeur);
  }

  function choisir(piece: PieceCatalogue) {
    onAjouter(piece);
    changerTexte("");
    champ.current?.focus();
  }

  return (
    <div className="mt-2">
      <label htmlFor={`${prefixe}-recherche`} className="sr-only">
        Rechercher une pièce
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          ref={champ}
          id={`${prefixe}-recherche`}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={actif}
          aria-controls={liste}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="field-sm pl-9 pr-11 font-normal"
          placeholder="Rechercher une pièce (nom ou référence)"
          value={texte}
          onChange={(e) => changerTexte(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && texte) {
              e.stopPropagation();
              changerTexte("");
            }
            // Entrée ajoute le premier résultat, et ne valide jamais le formulaire d'intervention.
            if (e.key === "Enter") {
              e.preventDefault();
              const premier = resultats[0];
              if (premier) choisir(premier);
            }
          }}
        />
        {texte && (
          <button
            type="button"
            className="absolute right-0 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
            aria-label="Effacer la recherche"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              changerTexte("");
              champ.current?.focus();
            }}
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
      {texte.trim().length > 0 && texte.trim().length < RECHERCHE_PIECES_MIN && <p className="mt-1 text-sm text-muted-foreground">Tapez au moins {RECHERCHE_PIECES_MIN} caractères.</p>}
      <div id={liste} hidden={!actif} className="mt-2 overflow-hidden rounded-xl border-2 border-primary bg-popover text-popover-foreground shadow-lg">
        <ul role="listbox" aria-label="Pièces trouvées" aria-busy={chargement} className="max-h-80 overflow-y-auto overscroll-contain">
          {resultats.map((p) => {
            const quantite = dejaLa(p.reference);
            return (
              <li key={p.id} role="option" aria-selected={false} className="border-b border-border">
                <button
                  type="button"
                  className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-1.5 text-left text-sm font-normal hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none"
                  // Le champ garde le curseur : le clavier du téléphone reste ouvert pour la pièce suivante.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choisir(p)}
                >
                  <span className="min-w-0">
                    <span className="inline-block max-w-full break-all rounded-md bg-primary/10 px-2 py-0.5 font-mono font-bold text-primary">
                      <Surligne texte={p.reference} mots={mots} />
                    </span>
                    <span className="mt-0.5 line-clamp-2 leading-snug">
                      {p.designation ? <Surligne texte={p.designation} mots={mots} /> : <span className="text-muted-foreground">Sans désignation</span>}
                    </span>
                  </span>
                  {quantite > 0 ? (
                    <span className="shrink-0 rounded-full bg-accent/20 px-2.5 py-1 text-sm font-bold">× {quantite} · +1</span>
                  ) : (
                    <Plus className="size-6 shrink-0 text-primary" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {resultats.length === 0 && (
          <p role="status" className="px-3 py-3 text-muted-foreground">
            {chargement ? "Recherche…" : "Aucune pièce ne correspond dans le catalogue."}
          </p>
        )}
        <button
          type="button"
          className="flex min-h-12 w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-primary underline-offset-4 hover:bg-secondary hover:underline focus-visible:bg-secondary focus-visible:outline-none"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            onCreer(texte);
            changerTexte("");
          }}
        >
          <Plus className="size-5 shrink-0" aria-hidden />
          {libelleCreation}
        </button>
      </div>
    </div>
  );
}
