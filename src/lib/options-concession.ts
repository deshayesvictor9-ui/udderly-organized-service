// Réglages Super-Admin de la concession affichée, côté écran (le serveur les vérifie de son côté).
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lireOptionsConcession } from "./options-concession.functions";
import { useStore } from "./store";

export const cleOptions = (concessionId: string) => ["options-concession", concessionId] as const;

export function useOptionsConcession() {
  const { profil } = useStore();
  const lire = useServerFn(lireOptionsConcession);
  return useQuery({ queryKey: cleOptions(profil.concessionId), queryFn: () => lire(), staleTime: 5 * 60_000, retry: 1 });
}
