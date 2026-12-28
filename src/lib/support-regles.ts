export const TITRE_SUPPORT = "Idées, questions & bugs";
export const SOUS_TITRE_SUPPORT = "Proposer une amélioration ou signaler un souci";
/** Seul le propriétaire et le Super-Admin sont interlocuteurs, jamais l'admin de concession. */
export function peutLireSupport(proprietaire: string, moi: string, superAdmin: boolean): boolean {
  return proprietaire === moi || superAdmin;
}
