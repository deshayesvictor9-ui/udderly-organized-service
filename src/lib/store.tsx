import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { toast } from "sonner";
import * as donnees from "./donnees";
import type { SaisieEquipement, SaisieFerme, SaisieIntervention } from "./donnees";
import type { Equipement, Ferme, Intervention, Profil } from "./traite";

type Store = {
  profil: Profil;
  fermes: Ferme[];
  equipements: Equipement[];
  interventions: Intervention[];
  enregistrerFerme: (f: SaisieFerme) => Promise<string>;
  enregistrerEquipement: (e: SaisieEquipement) => Promise<string>;
  ajouterIntervention: (i: SaisieIntervention) => Promise<void>;
  enregistrerNote: (equipementId: string, texte: string) => Promise<void>;
  basculerCodial: (interventionId: string) => void;
};

const StoreContext = createContext<Store | null>(null);

// Les clés portent l'utilisateur : le cache d'un compte n'est jamais relu par un autre.
const cles = (userId: string) => ({
  profil: ["profil", userId] as const,
  fermes: ["fermes", userId] as const,
  equipements: ["equipements", userId] as const,
  interventions: ["interventions", userId] as const,
});

function Etat({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center text-lg">
      {children}
    </main>
  );
}

// Toutes les données viennent de Supabase ; les écrans passent par useStore().
export function StoreProvider({ children, userId, onDeconnexion }: { children: ReactNode; userId: string; onDeconnexion: () => void }) {
  const qc = useQueryClient();
  const CLES = useMemo(() => cles(userId), [userId]);
  const profil = useQuery({ queryKey: CLES.profil, queryFn: () => donnees.chargerProfil(userId) });
  const pret = profil.data?.id === userId;
  const fermes = useQuery({ queryKey: CLES.fermes, queryFn: donnees.chargerFermes, enabled: pret });
  const equipements = useQuery({ queryKey: CLES.equipements, queryFn: donnees.chargerEquipements, enabled: pret });
  const interventions = useQuery({ queryKey: CLES.interventions, queryFn: donnees.chargerInterventions, enabled: pret });

  const enregistrerFerme = useCallback(
    async (f: SaisieFerme) => {
      const id = await donnees.enregistrerFerme(f);
      await qc.invalidateQueries({ queryKey: CLES.fermes });
      return id;
    },
    [qc, CLES],
  );
  const enregistrerEquipement = useCallback(
    async (e: SaisieEquipement) => {
      const id = await donnees.enregistrerEquipement(e);
      await qc.invalidateQueries({ queryKey: CLES.equipements });
      return id;
    },
    [qc, CLES],
  );
  const ajouterIntervention = useCallback(
    async (i: SaisieIntervention) => {
      await donnees.creerIntervention(i);
      await qc.invalidateQueries({ queryKey: CLES.interventions });
    },
    [qc, CLES],
  );
  const enregistrerNote = useCallback(
    async (equipementId: string, texte: string) => {
      await donnees.enregistrerNote(equipementId, texte);
      qc.setQueryData<Equipement[]>(CLES.equipements, (prev) =>
        prev?.map((e) => (e.id === equipementId ? { ...e, notes: texte } : e)),
      );
    },
    [qc, CLES],
  );
  const basculerCodial = useCallback(
    (interventionId: string) => {
      const actuelle = qc.getQueryData<Intervention[]>(CLES.interventions)?.find((i) => i.id === interventionId);
      if (!actuelle) return;
      const appliquer = (saisi: boolean) =>
        qc.setQueryData<Intervention[]>(CLES.interventions, (prev) =>
          prev?.map((i) => (i.id === interventionId ? { ...i, saisiCodial: saisi } : i)),
        );
      appliquer(!actuelle.saisiCodial);
      donnees.marquerCodial(interventionId, !actuelle.saisiCodial).catch(() => {
        appliquer(actuelle.saisiCodial);
        toast.error("La case n'a pas pu être enregistrée. Vérifiez le réseau et réessayez.");
      });
    },
    [qc, CLES],
  );

  const value = useMemo<Store | null>(
    () =>
      profil.data?.id === userId && fermes.data && equipements.data && interventions.data
        ? {
            profil: profil.data,
            fermes: fermes.data,
            equipements: equipements.data,
            interventions: interventions.data,
            enregistrerFerme,
            enregistrerEquipement,
            ajouterIntervention,
            enregistrerNote,
            basculerCodial,
          }
        : null,
    [userId, profil.data, fermes.data, equipements.data, interventions.data, enregistrerFerme, enregistrerEquipement, ajouterIntervention, enregistrerNote, basculerCodial],
  );

  if (profil.isError || fermes.isError || equipements.isError || interventions.isError) {
    return (
      <Etat>
        <p role="alert" className="font-semibold">
          Les données n'ont pas pu être chargées. Vérifiez le réseau.
        </p>
        <button type="button" className="tap tap-action w-full" onClick={() => void qc.invalidateQueries()}>
          Réessayer
        </button>
      </Etat>
    );
  }
  if (profil.isSuccess && !profil.data) {
    return (
      <Etat>
        <p role="alert" className="font-semibold">
          Ce compte n'est rattaché à aucune concession.
        </p>
        <button type="button" className="tap tap-outline w-full" onClick={onDeconnexion}>
          Se déconnecter
        </button>
      </Etat>
    );
  }
  if (!value) {
    return (
      <Etat>
        <p role="status" className="text-muted-foreground">
          Chargement…
        </p>
      </Etat>
    );
  }
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore doit être utilisé dans StoreProvider");
  return ctx;
}
