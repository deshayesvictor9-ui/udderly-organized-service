// Règle des 50 € : le prix du catalogue est réservé à certains comptes, le téléphone ne reçoit donc que les références
// sous le seuil, jamais un prix. Jamais importé par un composant.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { normaliserReference, prixSousSeuil } from "./traite";
import { droitValeurPieces } from "./valeur-pieces.server";

const base = supabaseAdmin as unknown as SupabaseClient;

/**
 * Prix HT des seules pièces « À facturer » d'un rapport : secrétariat, ou compte autorisé à voir la valeur des pièces.
 * Les références viennent du rapport lu en base, jamais du navigateur.
 */
export async function prixDesPiecesAFacturer(supabase: SupabaseClient<Database>, userId: string, interventionId: string): Promise<[string, number][]> {
  const secretaire = await supabase.rpc("has_role", { _user_id: userId, _role: "secretaire" });
  if (secretaire.data !== true && !(await droitValeurPieces(supabase, userId))) return [];
  // Rapport lu avec les droits de l'appelant : celui d'une autre concession est invisible.
  const rapport = await supabase.from("interventions").select("concession_id").eq("id", interventionId).maybeSingle();
  if (rapport.error) throw new Error(rapport.error.message);
  if (!rapport.data) return [];
  const pieces = await (supabase as unknown as SupabaseClient).from("intervention_parts").select("part_ref").eq("intervention_id", interventionId).eq("is_billable", true);
  if (pieces.error) throw new Error(pieces.error.message);
  const references = [...new Set((pieces.data ?? []).map((p) => (p as { part_ref: string }).part_ref))];
  if (references.length === 0) return [];
  const lu = await base.from("parts_catalog").select("part_ref, prix_ht").eq("concession_id", rapport.data.concession_id).in("part_ref", references);
  if (lu.error) throw new Error(lu.error.message);
  return ((lu.data ?? []) as { part_ref: string; prix_ht: number | string | null }[]).flatMap((l) => (l.prix_ht === null || !(Number(l.prix_ht) > 0) ? [] : [[l.part_ref, Number(l.prix_ht)] as [string, number]]));
}

/** Parmi `references`, celles (normalisées) dont le prix HT du catalogue de la concession visible est sous le seuil. */
export async function referencesSousSeuil(supabase: SupabaseClient<Database>, references: string[]): Promise<string[]> {
  // La concession est lue avec les droits de l'appelant, jamais reçue du navigateur.
  const concession = await supabase.rpc("current_concession_id");
  if (concession.error) throw new Error(concession.error.message);
  if (!concession.data) return [];
  const lu = await base.from("parts_catalog").select("part_ref, prix_ht").eq("concession_id", concession.data).in("part_ref", references);
  if (lu.error) {
    // Catalogue sans colonne de prix : aucune pièce n'est sous le seuil.
    if (lu.error.code === "42703" || lu.error.code === "PGRST204") return [];
    throw new Error(lu.error.message);
  }
  const lignes = (lu.data ?? []) as { part_ref: string; prix_ht: number | string | null }[];
  return [...new Set(lignes.filter((l) => l.prix_ht !== null && prixSousSeuil(Number(l.prix_ht))).map((l) => normaliserReference(l.part_ref)))];
}
