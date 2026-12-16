import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import {
  EQUIPEMENTS_DEMO,
  FERMES_DEMO,
  INTERVENTIONS_DEMO,
  NOTES_DEMO,
} from "./demo-data";
import type { Equipement, Ferme, Intervention } from "./traite";

type Store = {
  fermes: Ferme[];
  equipements: Equipement[];
  interventions: Intervention[];
  notes: Record<string, string>;
  ajouterEquipement: (e: Equipement) => void;
  ajouterIntervention: (i: Intervention) => void;
  enregistrerNote: (equipementId: string, texte: string) => void;
  basculerCodial: (interventionId: string) => void;
};

const StoreContext = createContext<Store | null>(null);

// Données de démonstration gardées en mémoire : aucune base de données pour l'instant.
export function StoreProvider({ children }: { children: ReactNode }) {
  const [equipements, setEquipements] = useState<Equipement[]>(EQUIPEMENTS_DEMO);
  const [interventions, setInterventions] = useState<Intervention[]>(INTERVENTIONS_DEMO);
  const [notes, setNotes] = useState<Record<string, string>>(NOTES_DEMO);

  const ajouterEquipement = useCallback((e: Equipement) => {
    setEquipements((prev) => [...prev, e]);
  }, []);
  const ajouterIntervention = useCallback((i: Intervention) => {
    setInterventions((prev) => [i, ...prev]);
  }, []);
  const enregistrerNote = useCallback((equipementId: string, texte: string) => {
    setNotes((prev) => ({ ...prev, [equipementId]: texte }));
  }, []);
  const basculerCodial = useCallback((interventionId: string) => {
    setInterventions((prev) =>
      prev.map((i) => (i.id === interventionId ? { ...i, saisiCodial: !i.saisiCodial } : i)),
    );
  }, []);

  const value = useMemo<Store>(
    () => ({
      fermes: FERMES_DEMO,
      equipements,
      interventions,
      notes,
      ajouterEquipement,
      ajouterIntervention,
      enregistrerNote,
      basculerCodial,
    }),
    [equipements, interventions, notes, ajouterEquipement, ajouterIntervention, enregistrerNote, basculerCodial],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore doit être utilisé dans StoreProvider");
  return ctx;
}
