// Bloc astreinte dans le navigateur : session ouverte, lignes à cocher et signal temps réel partagé par l'équipe.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  ajouterLigneBloc,
  chargerBloc,
  chargerSessionBloc,
  cocherLigneBloc,
  modifierSessionBloc,
  ouvrirSessionBloc,
  supprimerLigneBloc,
  type EtatBloc,
  type ResultatBloc,
  type SessionArchivee,
} from "./bloc-astreinte.functions";
import { useStore } from "./store";
import { accesBlocAstreinte, compterBloc, type ArchiveBloc, type LigneBloc, type SessionBloc } from "./traite";

type Valeur = {
  /** Le compte fait partie de l'équipe dépannage (l'onglet lui est proposé). */
  autorise: boolean;
  /** false tant que la base refuse l'accès aux tables du bloc. */
  disponible: boolean;
  charge: boolean;
  /** Faux quand le Super-Admin consulte une concession cliente. */
  ecriture: boolean;
  session: SessionBloc | null;
  lignes: LigneBloc[];
  archives: ArchiveBloc[];
  /** Lignes restant à faire dans la session ouverte : pastille du menu. */
  aFaire: number;
  ouvrirSession: (titre: string) => Promise<void>;
  renommerSession: (sessionId: string, titre: string) => Promise<void>;
  /** `active: false` clôture la session, `true` la rouvre. */
  basculerSession: (sessionId: string, active: boolean) => Promise<void>;
  ajouterLigne: (sessionId: string, fermeId: string | null, contenu: string) => Promise<void>;
  cocherLigne: (ligneId: string, fait: boolean) => Promise<void>;
  supprimerLigne: (ligneId: string) => Promise<void>;
};

const Contexte = createContext<Valeur | null>(null);
const RACINE = "bloc-astreinte";

/** Monté sous le StoreProvider, sur les pages connectées (rendues dans le navigateur). */
export function BlocAstreinteProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const autorise = accesBlocAstreinte(profil);
  const charger = useServerFn(chargerBloc);
  const ouvrirServeur = useServerFn(ouvrirSessionBloc);
  const modifierServeur = useServerFn(modifierSessionBloc);
  const ajouterServeur = useServerFn(ajouterLigneBloc);
  const cocherServeur = useServerFn(cocherLigneBloc);
  const supprimerServeur = useServerFn(supprimerLigneBloc);
  const base = useMemo(() => [RACINE, userId, profil.concessionId] as const, [userId, profil.concessionId]);
  const cle = useMemo(() => [...base, "ouverte"] as const, [base]);
  // Le signal temps réel rafraîchit le bloc ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const bloc = useQuery({ queryKey: cle, queryFn: () => charger(), enabled: autorise, refetchInterval: 120_000 });
  const recu: EtatBloc | undefined = bloc.data;
  const donnees = recu && recu.etat === "ok" ? recu : undefined;

  const canal = donnees?.canal ?? "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "bloc" }, () => void qc.invalidateQueries({ queryKey: base }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, base]);

  // Chaque écriture relit le bloc, qu'elle ait réussi ou non : l'écran revient toujours à ce que contient la base.
  const executer = useCallback(
    async (appel: Promise<ResultatBloc>) => {
      try {
        const r = await appel;
        if (!r.ok) throw new Error(r.erreur);
      } finally {
        await qc.invalidateQueries({ queryKey: base });
      }
    },
    [qc, base],
  );

  const ouvrirSession = useCallback((titre: string) => executer(ouvrirServeur({ data: { titre } })), [executer, ouvrirServeur]);
  const renommerSession = useCallback((sessionId: string, titre: string) => executer(modifierServeur({ data: { sessionId, titre } })), [executer, modifierServeur]);
  const basculerSession = useCallback((sessionId: string, active: boolean) => executer(modifierServeur({ data: { sessionId, active } })), [executer, modifierServeur]);
  const ajouterLigne = useCallback((sessionId: string, fermeId: string | null, contenu: string) => executer(ajouterServeur({ data: { sessionId, fermeId, contenu } })), [executer, ajouterServeur]);
  const supprimerLigne = useCallback((ligneId: string) => executer(supprimerServeur({ data: { ligneId } })), [executer, supprimerServeur]);
  const cocherLigne = useCallback(
    (ligneId: string, fait: boolean) => {
      // La case réagit tout de suite ; la relecture qui suit rétablit l'état réel en cas de refus.
      qc.setQueryData<EtatBloc>(cle, (avant) =>
        avant?.etat === "ok"
          ? { ...avant, lignes: avant.lignes.map((l) => (l.id === ligneId ? { ...l, fait, faitPar: fait ? profil.nomComplet : "", faitLe: fait ? new Date().toISOString() : null } : l)) }
          : avant,
      );
      return executer(cocherServeur({ data: { ligneId, fait } }));
    },
    [qc, cle, profil.nomComplet, executer, cocherServeur],
  );

  const valeur = useMemo<Valeur>(
    () => ({
      autorise,
      disponible: Boolean(donnees),
      charge: !autorise || bloc.isSuccess || bloc.isError,
      ecriture: donnees?.ecriture ?? false,
      session: donnees?.session ?? null,
      lignes: donnees?.lignes ?? [],
      archives: donnees?.archives ?? [],
      aFaire: donnees?.session ? compterBloc(donnees.lignes)["a-faire"] : 0,
      ouvrirSession,
      renommerSession,
      basculerSession,
      ajouterLigne,
      cocherLigne,
      supprimerLigne,
    }),
    [autorise, donnees, bloc.isSuccess, bloc.isError, ouvrirSession, renommerSession, basculerSession, ajouterLigne, cocherLigne, supprimerLigne],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useBlocAstreinte(): Valeur {
  const valeur = useContext(Contexte);
  if (!valeur) throw new Error("useBlocAstreinte doit être utilisé sous BlocAstreinteProvider");
  return valeur;
}

/** Une session clôturée, relue à la demande (elle suit aussi le signal temps réel). */
export function useSessionArchivee(sessionId: string | null): { donnees: SessionArchivee | undefined; charge: boolean } {
  const { profil } = useStore();
  const lire = useServerFn(chargerSessionBloc);
  const q = useQuery({
    queryKey: [RACINE, profil.id, profil.concessionId, "session", sessionId ?? ""],
    queryFn: () => lire({ data: { sessionId: sessionId ?? "" } }),
    enabled: Boolean(sessionId),
  });
  return { donnees: q.isError ? { ok: false, erreur: "La session n'a pas pu être chargée. Vérifiez le réseau." } : q.data, charge: !sessionId || q.isSuccess || q.isError };
}
