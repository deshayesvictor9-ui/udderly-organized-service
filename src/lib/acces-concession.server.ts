// Garde des services payants (dictée, Gemini, e-mails Brevo) : refusés à une concession pas encore acceptée par le
// Super-Admin, ou suspendue. Lu avec les droits de l'appelant ; un doute vaut un refus.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { lireEtatAcces } from "./traite";

export const DEMANDE_EN_ATTENTE = "Votre demande d'accès est en cours de validation : cette fonction sera ouverte après acceptation.";

/** null quand l'accès est ouvert, sinon le motif du refus à afficher. */
export async function refusConcession(supabase: SupabaseClient<Database>): Promise<string | null> {
  const r = await supabase.rpc("etat_acces");
  if (r.error) return "Votre accès n'a pas pu être vérifié. Réessayez.";
  const etat = lireEtatAcces(r.data);
  if (!etat) return "Accès à la concession impossible.";
  if (etat.enAttente) return DEMANDE_EN_ATTENTE;
  if (etat.suspendue) return "L'accès de votre concession est suspendu.";
  return null;
}
