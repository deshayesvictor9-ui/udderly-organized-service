import { useState } from "react";
import { heureComplete, reconnaitreHeure } from "@/lib/traite";

/**
 * Heure saisie au clavier, sans horloge : « 1830 », « 8h30 », « 8.30 » ou « 18 » deviennent 18:30, 08:30, 08:30 et 18:00
 * dès que la saisie est complète ou en quittant le champ. Une heure impossible (25h, 8h75) est signalée en rouge.
 */
export function ChampHeure({ value, onChange, className, id, invalide = false, label }: { value: string; onChange: (heure: string) => void; className: string; id?: string; /** Signalé par le formulaire (heure obligatoire manquante). */ invalide?: boolean; /** Nom lu par les lecteurs d'écran quand le champ n'est pas dans un <label>. */ label?: string }) {
  const [quitte, setQuitte] = useState(false);
  const impossible = quitte && value.trim() !== "" && reconnaitreHeure(value) === null;
  return (
    <>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        enterKeyHint="done"
        placeholder="18:30"
        maxLength={5}
        aria-label={label}
        aria-invalid={invalide || impossible}
        className={className}
        value={value}
        onFocus={() => setQuitte(false)}
        onChange={(e) => onChange(heureComplete(e.target.value) ?? e.target.value)}
        onBlur={() => {
          setQuitte(true);
          const reconnue = reconnaitreHeure(value);
          if (reconnue && reconnue !== value) onChange(reconnue);
        }}
      />
      {impossible && (
        <span role="alert" className="text-xs font-semibold text-destructive-text">
          Heure impossible : tapez par exemple 1830 ou 8h30.
        </span>
      )}
    </>
  );
}
