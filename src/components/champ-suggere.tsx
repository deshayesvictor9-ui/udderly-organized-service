import { useId, useState, type InputHTMLAttributes } from "react";
import { suggererPieces, type PieceCatalogue } from "@/lib/traite";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onChange: (valeur: string) => void;
  catalogue: PieceCatalogue[];
  /** Le technicien a choisi une pièce du catalogue dans la liste. */
  onChoisir: (piece: PieceCatalogue) => void;
};

/** Champ de saisie avec suggestions du catalogue de pièces, en gros boutons sous le champ. */
export function ChampSuggere({ value, onChange, catalogue, onChoisir, ...champ }: Props) {
  const liste = useId();
  const [ouvert, setOuvert] = useState(false);
  const suggestions = ouvert ? suggererPieces(catalogue, value) : [];

  return (
    <div className="relative min-w-0">
      <input
        {...champ}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
        aria-controls={liste}
        autoComplete="off"
        onChange={(e) => {
          setOuvert(true);
          onChange(e.target.value);
        }}
        onBlur={() => setOuvert(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOuvert(false);
        }}
      />
      <ul
        id={liste}
        role="listbox"
        aria-label="Pièces du catalogue"
        hidden={suggestions.length === 0}
        className="absolute left-0 top-full z-30 mt-1 w-full min-w-64 overflow-hidden rounded-xl border-2 border-primary bg-popover text-popover-foreground shadow-lg"
      >
        {suggestions.map((p) => (
          <li key={p.id} role="option" aria-selected={false} className="border-b border-border last:border-b-0">
            <button
              type="button"
              tabIndex={-1}
              className="flex min-h-13 w-full flex-col justify-center px-3 py-1.5 text-left font-normal hover:bg-secondary"
              // Le champ garde le focus : le choix se fait sans refermer le clavier du téléphone.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setOuvert(false);
                onChoisir(p);
              }}
            >
              <span className="truncate font-mono font-bold">{p.reference}</span>
              {p.designation && <span className="truncate text-sm text-muted-foreground">{p.designation}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
