// « Pièces reçues / Stock camion » dans le navigateur : une seule lecture partagée (menu, barre du bas, page),
// écritures immédiates à l'écran et signal temps réel des autres appareils du même compte.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ajouterPieceCamion, ajusterPieceCamion, annulerReceptionPiece, chargerStockCamion, confirmerReception, retirerPieceCamion, type EtatStock, type ResultatStock } from "./stock-camion.functions";
import type { ContenuStock } from "./stock-camion.server";
import { stockApres, type CommandeCamion, type LigneStock, type PieceSaisie } from "./stock-regles";
import { useStore } from "./store";

export type ValeurStockCamion = {
  charge: boolean;
  /** Faux tant que les tables ne sont pas accessibles au serveur, ou sans réseau au premier chargement. */
  disponible: boolean;
  /** Faux quand le Super-Admin consulte une concession cliente. */
  ecriture: boolean;
  attente: CommandeCamion[];
  recues: CommandeCamion[];
  stock: LigneStock[];
  /** Nombre de pièces en attente de réception (pastille des menus). */
  aRecevoir: number;
  recevoir: (id: string) => Promise<void>;
  annulerReception: (id: string) => Promise<void>;
  ajouter: (piece: PieceSaisie) => Promise<void>;
  ajuster: (id: string, delta: number) => Promise<void>;
  retirer: (id: string) => Promise<void>;
};

const refus = () => Promise.reject(new Error("« Stock camion » est indisponible."));
/** Hors de l'application connectée : rien n'est disponible, rien ne plante. */
const ABSENT: ValeurStockCamion = { charge: true, disponible: false, ecriture: false, attente: [], recues: [], stock: [], aRecevoir: 0, recevoir: refus, annulerReception: refus, ajouter: refus, ajuster: refus, retirer: refus };
export const ContexteStockCamion = createContext<ValeurStockCamion>(ABSENT);
export const useStockCamion = () => useContext(ContexteStockCamion);

/** `actif` : l'onglet est affiché dans le menu de ce compte, ou sa page est ouverte ; sinon rien n'est chargé. */
export function StockCamionProvider({ actif, children }: { actif: boolean; children: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerStockCamion);
  const recevoirServeur = useServerFn(confirmerReception);
  const annulerServeur = useServerFn(annulerReceptionPiece);
  const ajouterServeur = useServerFn(ajouterPieceCamion);
  const ajusterServeur = useServerFn(ajusterPieceCamion);
  const retirerServeur = useServerFn(retirerPieceCamion);
  const cle = useMemo(() => ["stock-camion", profil.id, profil.concessionId] as const, [profil.id, profil.concessionId]);
  // Le signal temps réel rafraîchit la liste ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const liste = useQuery({ queryKey: cle, queryFn: () => charger(), refetchInterval: 5 * 60_000, enabled: actif });
  const recu: EtatStock | undefined = liste.data;
  const donnees = recu && recu.etat === "ok" ? recu : undefined;

  const canal = donnees?.canal ?? "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "stock" }, () => void qc.invalidateQueries({ queryKey: cle }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, cle]);

  // L'écran réagit tout de suite ; la relecture qui suit chaque écriture rétablit toujours ce que contient la base.
  const executer = useCallback(
    async (changer: (contenu: ContenuStock) => ContenuStock, appel: () => Promise<ResultatStock>) => {
      await qc.cancelQueries({ queryKey: cle });
      qc.setQueryData<EtatStock>(cle, (avant) => (avant?.etat === "ok" ? { ...avant, ...changer(avant) } : avant));
      try {
        const r = await appel();
        if (!r.ok) throw new Error(r.erreur);
      } finally {
        await qc.invalidateQueries({ queryKey: cle });
      }
    },
    [qc, cle],
  );
  const recevoir = useCallback(
    (id: string) =>
      executer((c) => {
        const ligne = c.attente.find((l) => l.id === id);
        return ligne ? { ...c, attente: c.attente.filter((l) => l.id !== id), recues: [{ ...ligne, recue: true, recueLe: new Date().toISOString() }, ...c.recues] } : c;
      }, () => recevoirServeur({ data: { id } })),
    [executer, recevoirServeur],
  );
  const annulerReception = useCallback(
    (id: string) =>
      executer((c) => {
        const ligne = c.recues.find((l) => l.id === id);
        return ligne ? { ...c, recues: c.recues.filter((l) => l.id !== id), attente: [{ ...ligne, recue: false, recueLe: null }, ...c.attente] } : c;
      }, () => annulerServeur({ data: { id } })),
    [executer, annulerServeur],
  );
  const ajouter = useCallback((piece: PieceSaisie) => executer((c) => c, () => ajouterServeur({ data: piece })), [executer, ajouterServeur]);
  const ajuster = useCallback(
    (id: string, delta: number) => executer((c) => ({ ...c, stock: c.stock.map((l) => (l.id === id ? { ...l, quantite: stockApres(l.quantite, delta) } : l)) }), () => ajusterServeur({ data: { id, delta } })),
    [executer, ajusterServeur],
  );
  const retirer = useCallback((id: string) => executer((c) => ({ ...c, stock: c.stock.filter((l) => l.id !== id) }), () => retirerServeur({ data: { id } })), [executer, retirerServeur]);

  const valeur = useMemo<ValeurStockCamion>(() => {
    const attente = donnees?.attente ?? [];
    return {
      charge: liste.isSuccess || liste.isError,
      disponible: Boolean(donnees),
      ecriture: donnees?.ecriture ?? false,
      attente,
      recues: donnees?.recues ?? [],
      stock: donnees?.stock ?? [],
      aRecevoir: attente.length,
      recevoir,
      annulerReception,
      ajouter,
      ajuster,
      retirer,
    };
  }, [donnees, liste.isSuccess, liste.isError, recevoir, annulerReception, ajouter, ajuster, retirer]);
  return <ContexteStockCamion.Provider value={valeur}>{children}</ContexteStockCamion.Provider>;
}
