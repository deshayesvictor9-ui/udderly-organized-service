import { Page } from "@/components/page";
import { useStore } from "@/lib/store";

/** Ne présente jamais une liste vide comme un résultat quand le premier chargement manque. */
export function ChargementInterventions({ titre }: { titre: string }) {
  const { interventionsEnErreur, reessayerInterventions } = useStore();
  return (
    <Page>
      <h1 className="text-4xl font-bold">{titre}</h1>
      <p role={interventionsEnErreur ? "alert" : "status"} className="mt-4 text-muted-foreground">
        {interventionsEnErreur ? "Les interventions n’ont pas pu être chargées. Vérifiez le réseau et réessayez." : "Chargement des interventions…"}
      </p>
      {interventionsEnErreur && <button type="button" className="tap tap-outline mt-3" onClick={reessayerInterventions}>Réessayer</button>}
    </Page>
  );
}