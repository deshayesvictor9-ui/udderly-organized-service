import { useEffect, useState } from "react";
import { dateSaisieValide } from "@/lib/stats";

/**
 * Champ date d'une plage : la frappe reste à l'écran, et la période n'est recalculée qu'une fois la date entière
 * (année à partir de 2000).
 */
export function ChampDateBorne({ valeur, min, max, onValide }: { valeur: string; min?: string; max?: string; onValide: (date: string) => void }) {
  const [saisie, setSaisie] = useState(valeur);
  useEffect(() => setSaisie(valeur), [valeur]);
  return (
    <input
      type="date"
      className="field font-normal"
      value={saisie}
      min={min}
      max={max}
      onChange={(e) => {
        setSaisie(e.target.value);
        if (dateSaisieValide(e.target.value) && e.target.value !== valeur) onValide(e.target.value);
      }}
      // Saisie abandonnée en route : le champ revient à la date utilisée.
      onBlur={() => !dateSaisieValide(saisie) && setSaisie(valeur)}
    />
  );
}
