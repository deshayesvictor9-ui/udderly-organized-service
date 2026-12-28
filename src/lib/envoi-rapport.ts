// Suivi, sur l'appareil, de l'envoi du rapport au client : demande d'envoi juste après l'enregistrement d'une
// intervention, et dernier résultat connu par intervention (aucune colonne en base pour cela).
import { useSyncExternalStore } from "react";

export type SuiviEnvoi = { etat: "envoye"; email: string; quand: string } | { etat: "echec"; email: string; quand: string; erreur: string };

const CLE = "laitsfix:rapport-mail:";
const abonnes = new Set<() => void>();
// File des rapports à envoyer : deux validations rapprochées partent toutes les deux, dans l'ordre.
let enAttente: readonly string[] = [];
let version = 0;
const prevenir = () => {
  version++;
  for (const a of abonnes) a();
};
const abonner = (a: () => void) => {
  abonnes.add(a);
  return () => void abonnes.delete(a);
};

/** À appeler une fois l'intervention enregistrée : l'envoi (ou la demande d'adresse) se fait hors du formulaire. */
export function demanderEnvoiRapport(interventionId: string) {
  if (!interventionId || enAttente.includes(interventionId)) return;
  enAttente = [...enAttente, interventionId];
  prevenir();
}
export function oublierDemandeEnvoi(interventionId: string) {
  if (!enAttente.includes(interventionId)) return;
  enAttente = enAttente.filter((id) => id !== interventionId);
  prevenir();
}
const AUCUNE: readonly string[] = [];
/** Interventions dont le rapport attend son envoi, la plus ancienne en tête. */
export const useDemandesEnvoi = (): readonly string[] => useSyncExternalStore(abonner, () => enAttente, () => AUCUNE);

export function lireSuiviEnvoi(interventionId: string): SuiviEnvoi | null {
  try {
    const lu: unknown = JSON.parse(localStorage.getItem(CLE + interventionId) ?? "null");
    if (typeof lu !== "object" || lu === null || !("etat" in lu) || !("email" in lu) || typeof lu.email !== "string") return null;
    const quand = "quand" in lu && typeof lu.quand === "string" ? lu.quand : "";
    if (lu.etat === "envoye") return { etat: "envoye", email: lu.email, quand };
    if (lu.etat === "echec") return { etat: "echec", email: lu.email, quand, erreur: "erreur" in lu && typeof lu.erreur === "string" ? lu.erreur : "" };
    return null;
  } catch {
    return null;
  }
}
export function noterSuiviEnvoi(interventionId: string, suivi: SuiviEnvoi) {
  try {
    localStorage.setItem(CLE + interventionId, JSON.stringify(suivi));
  } catch {
    // Stockage plein ou interdit : le suivi n'est qu'un confort.
  }
  prevenir();
}
/** Dernier envoi connu sur cet appareil pour cette intervention. */
export function useSuiviEnvoi(interventionId: string): SuiviEnvoi | null {
  useSyncExternalStore(abonner, () => version, () => 0);
  return lireSuiviEnvoi(interventionId);
}
