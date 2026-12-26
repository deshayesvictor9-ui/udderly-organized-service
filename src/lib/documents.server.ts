// Documents côté base : droits de l'appelant, dossier R2 de la concession (`concessions.r2_prefix`) et raccourcis
// (`liens_documents`). Les raccourcis passent par le compte de l'appelant : la base les cloisonne elle-même.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { normaliserPrefixe, type LienDocument } from "./documents-regles";

type Client = SupabaseClient<Database>;
// La colonne et la table sont créées par le propriétaire et ne figurent pas encore dans les types générés.
const sansTypes = (c: unknown) => c as SupabaseClient;

export type AccesDocuments = { concessionId: string; superAdmin: boolean; /** Administrateur ou Super-Admin. */ admin: boolean; /** Ajout et suppression des raccourcis. */ gestion: boolean };

/** Colonne ou table pas encore créée (script SQL pas encore lancé). */
export class BaseDocumentsAbsente extends Error {}
export class DossierDejaPris extends Error {}

function verifier(erreur: { code?: string; message: string } | null, quoi: string): void {
  if (!erreur) return;
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(erreur.code ?? "")) throw new BaseDocumentsAbsente();
  if (erreur.code === "23505") throw new DossierDejaPris();
  console.error(`documents (${quoi}):`, erreur.message);
  throw new Error("documents_indisponibles");
}

export async function accesDocuments(supabase: Client, userId: string): Promise<AccesDocuments | null> {
  const [acces, admin, superAdmin] = await Promise.all([accesAFaire(supabase), supabase.rpc("has_role", { _user_id: userId, _role: "admin" }), supabase.rpc("is_super_admin")]);
  if (!acces) return null;
  const estAdmin = admin.data === true || superAdmin.data === true;
  return { concessionId: acces.concessionId, superAdmin: superAdmin.data === true, admin: estAdmin, gestion: acces.ecriture && estAdmin };
}

/** Dossier de la concession dans le stockage ; null : aucun dossier attribué, donc aucun fichier. */
export async function prefixeDe(concessionId: string): Promise<string | null> {
  const lu = await sansTypes(supabaseAdmin).from("concessions").select("r2_prefix").eq("id", concessionId).maybeSingle();
  verifier(lu.error, "dossier");
  return normaliserPrefixe((lu.data as { r2_prefix: string | null } | null)?.r2_prefix);
}

export async function enregistrerPrefixe(concessionId: string, prefixe: string | null): Promise<void> {
  const ecrit = await sansTypes(supabaseAdmin).from("concessions").update({ r2_prefix: prefixe }).eq("id", concessionId).select("id").single();
  verifier(ecrit.error, "enregistrement du dossier");
}

export async function lireLiens(supabase: Client): Promise<LienDocument[]> {
  const lu = await sansTypes(supabase).from("liens_documents").select("id, titre, categorie, url").order("titre").limit(500);
  verifier(lu.error, "raccourcis");
  return (lu.data ?? []) as LienDocument[];
}

export async function creerLien(supabase: Client, lien: Omit<LienDocument, "id">): Promise<void> {
  // La concession est posée par la base (valeur par défaut), jamais par le navigateur.
  const ecrit = await sansTypes(supabase).from("liens_documents").insert(lien);
  verifier(ecrit.error, "ajout d'un raccourci");
}

export async function retirerLien(supabase: Client, id: string): Promise<boolean> {
  const ecrit = await sansTypes(supabase).from("liens_documents").delete().eq("id", id).select("id");
  verifier(ecrit.error, "suppression d'un raccourci");
  return (ecrit.data ?? []).length > 0;
}
