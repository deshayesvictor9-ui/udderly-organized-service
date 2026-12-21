// Liste de dépannage « À faire » dans le navigateur : lecture, écritures immédiates à l'écran et signal temps réel de l'équipe.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ajouterAFaire, chargerAFaire, cocherAFaire, effacerCocheesAFaire, supprimerAFaire, type EtatAFaire, type ResultatAFaire } from "./a-faire.functions";
import { useStore } from "./store";
import type { LigneAFaire } from "./traite";

export function useAFaire() {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerAFaire);
  const ajouterServeur = useServerFn(ajouterAFaire);
  const cocherServeur = useServerFn(cocherAFaire);
  const supprimerServeur = useServerFn(supprimerAFaire);
  const effacerServeur = useServerFn(effacerCocheesAFaire);
  const cle = useMemo(() => ["a-faire", profil.id, profil.concessionId] as const, [profil.id, profil.concessionId]);
  // Le signal temps réel rafraîchit la liste ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const liste = useQuery({ queryKey: cle, queryFn: () => charger(), refetchInterval: 60_000 });
  const recu: EtatAFaire | undefined = liste.data;
  const donnees = recu && recu.etat === "ok" ? recu : undefined;

  const canal = donnees?.canal ?? "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "liste" }, () => void qc.invalidateQueries({ queryKey: cle }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, cle]);

  // L'écran réagit tout de suite ; la relecture qui suit chaque écriture rétablit toujours ce que contient la base.
  const executer = useCallback(
    async (changer: (lignes: LigneAFaire[]) => LigneAFaire[], appel: () => Promise<ResultatAFaire>) => {
      await qc.cancelQueries({ queryKey: cle });
      qc.setQueryData<EtatAFaire>(cle, (avant) => (avant?.etat === "ok" ? { ...avant, lignes: changer(avant.lignes) } : avant));
      try {
        const r = await appel();
        if (!r.ok) throw new Error(r.erreur);
      } finally {
        await qc.invalidateQueries({ queryKey: cle });
      }
    },
    [qc, cle],
  );

  const ajouter = useCallback(
    (contenu: string) => {
      const maintenant = new Date().toISOString();
      const provisoire: LigneAFaire = { id: `provisoire-${maintenant}`, contenu, fait: false, faitPar: "", faitLe: null, creePar: profil.nomComplet, creeLe: maintenant };
      return executer((lignes) => [...lignes, provisoire], () => ajouterServeur({ data: { contenu } }));
    },
    [executer, ajouterServeur, profil.nomComplet],
  );
  const cocher = useCallback(
    (ligneId: string, fait: boolean) =>
      executer(
        (lignes) => lignes.map((l) => (l.id === ligneId ? { ...l, fait, faitPar: fait ? profil.nomComplet : "", faitLe: fait ? new Date().toISOString() : null } : l)),
        () => cocherServeur({ data: { ligneId, fait } }),
      ),
    [executer, cocherServeur, profil.nomComplet],
  );
  const supprimer = useCallback((ligneId: string) => executer((lignes) => lignes.filter((l) => l.id !== ligneId), () => supprimerServeur({ data: { ligneId } })), [executer, supprimerServeur]);
  const effacerCochees = useCallback(() => executer((lignes) => lignes.filter((l) => !l.fait), () => effacerServeur()), [executer, effacerServeur]);

  return {
    charge: liste.isSuccess || liste.isError,
    disponible: Boolean(donnees),
    /** Faux quand le Super-Admin consulte une concession cliente. */
    ecriture: donnees?.ecriture ?? false,
    lignes: donnees?.lignes ?? [],
    ajouter,
    cocher,
    supprimer,
    effacerCochees,
  };
}
