// Avis « a aidé / pas utile » sur les réponses de l'assistant. L'auteur ne vote que sur ses propres réponses ; le
// Super-Admin seul consulte l'ensemble. Table `ia_votes` écrite par le serveur uniquement.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";

type Client = SupabaseClient<Database>;
const sansTypes = (c: unknown) => c as SupabaseClient;
const absente = (e: { code?: string } | null) => ["42P01", "PGRST205"].includes(e?.code ?? "");

export const AVIS_INACTIFS = "Les avis ne sont pas encore activés : exécutez le script SQL « six-ameliorations » dans Supabase.";
export const COMMENTAIRE_MAX = 1000;

export type Vote = 1 | -1;
export type MonAvis = { messageId: string; vote: Vote; commentaire: string };
export type AvisRecu = { id: string; vote: Vote; commentaire: string; question: string; reponse: string; auteur: string; concession: string; date: string };

export async function voter(supabase: Client, admin: Client, userId: string, avis: { messageId: string; vote: Vote; commentaire: string }): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const acces = await accesAFaire(supabase);
  if (!acces?.ecriture) return { ok: false, erreur: "Vote impossible pendant la consultation d'une concession." };
  // Lu avec les droits de l'appelant : seules ses propres réponses sont visibles.
  const message = await sansTypes(supabase).from("ia_messages").select("id, role, contenu, conversation_id, concession_id, created_at").eq("id", avis.messageId).eq("user_id", userId).maybeSingle();
  const m = message.data as { id: string; role: string; contenu: string; conversation_id: string; concession_id: string; created_at: string } | null;
  if (message.error || !m || m.role !== "reponse" || m.concession_id !== acces.concessionId) return { ok: false, erreur: "Cette réponse n'est pas accessible avec ce compte." };
  const question = await sansTypes(supabase).from("ia_messages").select("contenu").eq("conversation_id", m.conversation_id).eq("role", "question").lte("created_at", m.created_at).order("created_at", { ascending: false }).limit(1).maybeSingle();

  const ecrit = await sansTypes(admin)
    .from("ia_votes")
    .upsert(
      {
        message_id: m.id,
        user_id: userId,
        concession_id: acces.concessionId,
        vote: avis.vote,
        // Un pouce haut efface le commentaire d'un ancien pouce bas.
        commentaire: avis.vote === -1 ? avis.commentaire.trim().slice(0, COMMENTAIRE_MAX) || null : null,
        question: (question.data as { contenu: string } | null)?.contenu ?? "",
        reponse: m.contenu,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "message_id,user_id" },
    );
  if (!ecrit.error) return { ok: true };
  if (absente(ecrit.error)) return { ok: false, erreur: AVIS_INACTIFS };
  console.error("voter:", ecrit.error.message);
  return { ok: false, erreur: "Votre avis n'a pas pu être enregistré. Réessayez." };
}

/** Mes avis sur ces réponses ; vide tant que la table n'existe pas. */
export async function mesAvis(supabase: Client, userId: string, messageIds: string[]): Promise<MonAvis[]> {
  if (messageIds.length === 0) return [];
  const lu = await sansTypes(supabase).from("ia_votes").select("message_id, vote, commentaire").eq("user_id", userId).in("message_id", messageIds);
  if (lu.error) {
    if (!absente(lu.error)) console.error("mesAvis:", lu.error.message);
    return [];
  }
  return ((lu.data ?? []) as { message_id: string; vote: Vote; commentaire: string | null }[]).map((v) => ({ messageId: v.message_id, vote: v.vote, commentaire: v.commentaire ?? "" }));
}

/** Super-Admin seul (vérifié avec ses droits) : les 100 derniers avis, toutes concessions. */
export async function tousLesAvis(supabase: Client, admin: Client): Promise<{ ok: true; avis: AvisRecu[] } | { ok: false; erreur: string }> {
  const superAdmin = await supabase.rpc("is_super_admin");
  if (superAdmin.error || superAdmin.data !== true) throw new Error("Forbidden : action réservée au Super-Admin.");
  const lu = await sansTypes(admin).from("ia_votes").select("id, vote, commentaire, question, reponse, user_id, concession_id, updated_at").order("updated_at", { ascending: false }).limit(100);
  if (lu.error) return { ok: false, erreur: absente(lu.error) ? AVIS_INACTIFS : "Les avis n'ont pas pu être chargés." };
  const lignes = (lu.data ?? []) as { id: string; vote: Vote; commentaire: string | null; question: string; reponse: string; user_id: string; concession_id: string; updated_at: string }[];
  if (lignes.length === 0) return { ok: true, avis: [] };
  const [profils, concessions] = await Promise.all([
    admin.from("profiles").select("id, full_name").in("id", [...new Set(lignes.map((l) => l.user_id))]),
    admin.from("concessions").select("id, name").in("id", [...new Set(lignes.map((l) => l.concession_id))]),
  ]);
  const noms = new Map((profils.data ?? []).map((p) => [p.id, p.full_name]));
  const maisons = new Map((concessions.data ?? []).map((c) => [c.id, c.name]));
  return {
    ok: true,
    avis: lignes.map((l) => ({ id: l.id, vote: l.vote, commentaire: l.commentaire ?? "", question: l.question, reponse: l.reponse, auteur: noms.get(l.user_id) ?? "Ancien membre", concession: maisons.get(l.concession_id) ?? "—", date: l.updated_at })),
  };
}
