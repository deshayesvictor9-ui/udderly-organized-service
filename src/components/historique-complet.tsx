import { History } from "lucide-react";
import { useStore } from "@/lib/store";
import { formatDate } from "@/lib/traite";

/** Chronologie et Secrétariat : rappelle que seuls les 12 derniers mois sont chargés et récupère les archives à la demande. */
export function HistoriqueComplet() {
  const { debutHistorique, chargementHistorique, chargerHistoriqueComplet } = useStore();
  if (!debutHistorique) {
    return (
      <p role="status" className="mt-4 text-sm text-muted-foreground">
        Historique complet chargé (archives comprises).
      </p>
    );
  }
  return (
    <div className="panel mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="leading-snug">
        <span className="font-semibold">Interventions des 12 derniers mois</span> (depuis le {formatDate(debutHistorique)}). Les archives plus anciennes ne sont pas chargées.
      </p>
      <button type="button" className="tap tap-outline shrink-0" disabled={chargementHistorique} onClick={() => void chargerHistoriqueComplet()}>
        <History className="size-6 shrink-0" aria-hidden />
        {chargementHistorique ? "Chargement…" : "Charger l'historique complet"}
      </button>
    </div>
  );
}
