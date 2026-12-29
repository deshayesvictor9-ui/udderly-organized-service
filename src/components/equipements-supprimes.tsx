// Fiche ferme (Admin / Super-Admin) : équipements supprimés, à restaurer en un clic.
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { estSupprime, libelleModele, SUFFIXE_SUPPRIME } from "@/lib/traite";

export function EquipementsSupprimes({ fermeId }: { fermeId: string }) {
  const { tousEquipements, restaurerEquipement } = useStore();
  const [enCours, setEnCours] = useState<string | null>(null);
  const supprimes = tousEquipements.filter((e) => e.fermeId === fermeId && estSupprime(e));
  if (supprimes.length === 0) return null;

  async function restaurer(id: string) {
    setEnCours(id);
    try {
      const r = await restaurerEquipement(id);
      toast.success(r.renomme ? `Équipement restauré sous « ${r.nom} » : son ancien nom est déjà pris.` : `« ${r.nom} » est de nouveau en service.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "La restauration a échoué.");
    } finally {
      setEnCours(null);
    }
  }

  return (
    <details className="panel mt-3 p-3">
      <summary className="min-h-12 cursor-pointer content-center text-xl font-bold text-muted-foreground">Équipements supprimés ({supprimes.length})</summary>
      <ul className="mt-2 flex flex-col gap-2">
        {supprimes.map((e) => {
          const nom = e.nom.slice(0, -SUFFIXE_SUPPRIME.length);
          return (
            <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <span className="min-w-0">
                <span className="block truncate text-lg font-semibold">{nom}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {libelleModele(e) || e.categorie}
                  {e.numeroSerie && ` · N° ${e.numeroSerie}`}
                </span>
              </span>
              <button type="button" className="tap tap-outline min-h-12 px-3 text-base" disabled={enCours !== null} aria-label={`Restaurer ${nom}`} onClick={() => void restaurer(e.id)}>
                <RotateCcw className="size-5 shrink-0" aria-hidden />
                {enCours === e.id ? "Restauration…" : "Restaurer"}
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
