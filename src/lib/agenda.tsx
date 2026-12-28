// Agenda dans le navigateur : lecture du planning d'astreinte et écritures immédiates à l'écran.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useMemo } from "react";
import { attribuerJourAstreinte, chargerAgenda, chargerPlanningAlobees, definirRoulement, remplacerSemaineAstreinte, type EtatAgenda, type ResultatAgenda } from "./agenda.functions";
import type { Garde, Personne, Surcharge } from "./agenda-regles";
import { useStore } from "./store";

export function useAgenda() {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerAgenda);
  const roulementServeur = useServerFn(definirRoulement);
  const remplacerServeur = useServerFn(remplacerSemaineAstreinte);
  const jourServeur = useServerFn(attribuerJourAstreinte);
  const cle = useMemo(() => ["agenda", profil.id, profil.concessionId] as const, [profil.id, profil.concessionId]);
  const lecture = useQuery({ queryKey: cle, queryFn: () => charger(), staleTime: 60_000 });

  const executer = useCallback(
    async (appel: () => Promise<ResultatAgenda>, changer?: (s: Surcharge[]) => Surcharge[]) => {
      if (changer) {
        await qc.cancelQueries({ queryKey: cle });
        qc.setQueryData<EtatAgenda>(cle, (avant) => (avant?.etat === "ok" ? { ...avant, surcharges: changer(avant.surcharges) } : avant));
      }
      try {
        const r = await appel();
        if (!r.ok) throw new Error(r.erreur);
      } finally {
        await qc.invalidateQueries({ queryKey: cle });
      }
    },
    [qc, cle],
  );

  const definir = useCallback((reference: string, creneaux: Personne[][], aPartirDe: string | null = null) => executer(() => roulementServeur({ data: { reference, creneaux, aPartirDe } })), [executer, roulementServeur]);
  const remplacer = useCallback((semaine: string, techs: Personne[] | null) => executer(() => remplacerServeur({ data: { semaine, techs } })), [executer, remplacerServeur]);
  const attribuer = useCallback(
    (semaine: string, jour: number, garde: Garde) =>
      executer(
        () => jourServeur({ data: { semaine, jour, garde } }),
        (s) => [...s.filter((x) => !(x.semaine === semaine && x.jour === jour)), ...(garde ? [{ semaine, jour, techs: [], garde }] : [])],
      ),
    [executer, jourServeur],
  );

  return { etat: lecture.data, charge: lecture.data !== undefined, erreur: lecture.isError, recharger: () => void lecture.refetch(), definir, remplacer, attribuer };
}

/** Interventions planifiées de la semaine : demandées au serveur seulement quand la clé Alobees est enregistrée. */
export function usePlanningAlobees(semaine: string, configure: boolean) {
  const { profil } = useStore();
  const charger = useServerFn(chargerPlanningAlobees);
  const lecture = useQuery({ queryKey: ["agenda-alobees", profil.id, profil.concessionId, semaine], queryFn: () => charger({ data: { semaine } }), enabled: configure, staleTime: 5 * 60_000 });
  return configure ? (lecture.data ?? (lecture.isError ? ({ etat: "erreur" } as const) : null)) : ({ etat: "non-configure" } as const);
}
