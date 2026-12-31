import { useStore } from "@/lib/store";
import { techniciensProposes } from "@/lib/traite";

/** « Technicien » d'une intervention : un collègue actif de la concession, pour saisir aussi à sa place. */
export function ChoixTechnicien({ id, valeur, onChange, invalide = false }: { id: string; valeur: string; onChange: (nom: string) => void; invalide?: boolean }) {
  const { equipe = [], profil } = useStore();
  return (
    <select id={id} className="field min-h-11 font-normal text-foreground" value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={invalide} aria-required>
      <option value="" disabled>
        Choisir un technicien…
      </option>
      {techniciensProposes(equipe, profil.id, valeur).map((nom) => (
        <option key={nom} value={nom}>
          {nom}
        </option>
      ))}
    </select>
  );
}
