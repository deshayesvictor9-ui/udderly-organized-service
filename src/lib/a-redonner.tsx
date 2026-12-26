// « Pièces à redonner » dans le navigateur : une seule lecture partagée (menu, barre du bas, page, formulaire),
// écritures immédiates à l'écran et signal temps réel de l'équipe.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ajouterPieceARedonner, chargerARedonner, remettrePieceEnAttente, validerRestitution, type EtatARedonner, type ResultatARedonner } from "./a-redonner.functions";
import type { MembrePret } from "./a-redonner.server";
import { useStore } from "./store";
import { couleursEquipe, nombreARedonner, type PieceARedonner } from "./traite";

export type SaisieManuelle = { reference: string; designation: string; quantite: number; preteurId: string };
export type ValeurARedonner = {
  charge: boolean;
  /** Faux tant que la table n'est pas accessible au serveur, ou sans réseau au premier chargement. */
  disponible: boolean;
  /** Faux quand le Super-Admin consulte une concession cliente. */
  ecriture: boolean;
  lignes: PieceARedonner[];
  equipe: MembrePret[];
  couleurs: Record<string, string>;
  /** Nombre de pièces en attente que le compte connecté doit redonner (pastille des menus). */
  aRendre: number;
  ajouter: (saisie: SaisieManuelle) => Promise<void>;
  redonner: (id: string) => Promise<void>;
  remettre: (id: string) => Promise<void>;
};

const refus = () => Promise.reject(new Error("« Pièces à redonner » est indisponible."));
/** Hors de l'application connectée : rien n'est disponible, rien ne plante. */
const ABSENT: ValeurARedonner = { charge: true, disponible: false, ecriture: false, lignes: [], equipe: [], couleurs: {}, aRendre: 0, ajouter: refus, redonner: refus, remettre: refus };
export const ContexteARedonner = createContext<ValeurARedonner>(ABSENT);
export const useARedonner = () => useContext(ContexteARedonner);

export function ARedonnerProvider({ children }: { children: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerARedonner);
  const ajouterServeur = useServerFn(ajouterPieceARedonner);
  const validerServeur = useServerFn(validerRestitution);
  const remettreServeur = useServerFn(remettrePieceEnAttente);
  const cle = useMemo(() => ["a-redonner", profil.id, profil.concessionId] as const, [profil.id, profil.concessionId]);
  // Le signal temps réel rafraîchit la liste ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const liste = useQuery({ queryKey: cle, queryFn: () => charger(), refetchInterval: 5 * 60_000 });
  const recu: EtatARedonner | undefined = liste.data;
  const donnees = recu && recu.etat === "ok" ? recu : undefined;

  const canal = donnees?.canal ?? "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "pieces" }, () => void qc.invalidateQueries({ queryKey: cle }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, cle]);

  // L'écran réagit tout de suite ; la relecture qui suit chaque écriture rétablit toujours ce que contient la base.
  const executer = useCallback(
    async (changer: (lignes: PieceARedonner[]) => PieceARedonner[], appel: () => Promise<ResultatARedonner>) => {
      await qc.cancelQueries({ queryKey: cle });
      qc.setQueryData<EtatARedonner>(cle, (avant) => (avant?.etat === "ok" ? { ...avant, lignes: changer(avant.lignes) } : avant));
      try {
        const r = await appel();
        if (!r.ok) throw new Error(r.erreur);
      } finally {
        await qc.invalidateQueries({ queryKey: cle });
      }
    },
    [qc, cle],
  );
  const ajouter = useCallback((saisie: SaisieManuelle) => executer((lignes) => lignes, () => ajouterServeur({ data: saisie })), [executer, ajouterServeur]);
  const redonner = useCallback(
    (id: string) => executer((lignes) => lignes.map((l) => (l.id === id ? { ...l, rendue: true, rendueLe: new Date().toISOString() } : l)), () => validerServeur({ data: { id } })),
    [executer, validerServeur],
  );
  const remettre = useCallback((id: string) => executer((lignes) => lignes.map((l) => (l.id === id ? { ...l, rendue: false, rendueLe: null } : l)), () => remettreServeur({ data: { id } })), [executer, remettreServeur]);

  const valeur = useMemo<ValeurARedonner>(() => {
    const lignes = donnees?.lignes ?? [];
    const equipe = donnees?.equipe ?? [];
    return {
      charge: liste.isSuccess || liste.isError,
      disponible: Boolean(donnees),
      ecriture: donnees?.ecriture ?? false,
      lignes,
      equipe,
      couleurs: couleursEquipe(equipe),
      aRendre: nombreARedonner(lignes, profil.id),
      ajouter,
      redonner,
      remettre,
    };
  }, [donnees, liste.isSuccess, liste.isError, profil.id, ajouter, redonner, remettre]);
  return <ContexteARedonner.Provider value={valeur}>{children}</ContexteARedonner.Provider>;
}
