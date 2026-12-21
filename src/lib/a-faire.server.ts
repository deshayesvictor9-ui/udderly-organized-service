// Liste de dépannage « À faire » côté serveur. Les comptes n'ont aucun accès direct aux tables `on_call_notes` et
// `on_call_note_items` : chaque lecture et chaque écriture passe par ici, après vérification de la concession visible
// et du mode lecture seule du Super-Admin. Rien ici ne touche aux interventions.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { lireEtatAcces, type LigneAFaire } from "./traite";

type Client = SupabaseClient<Database>;
/** `ecriture` est faux quand le Super-Admin consulte une concession cliente. */
export type AccesAFaire = { concessionId: string; ecriture: boolean };
type Reponse = { data: unknown; error: { message: string } | null };

function verifier<R extends Reponse>(res: R, quoi: string): Extract<R, { error: null }>["data"] {
  if (res.error) {
    console.error(`à faire (${quoi}):`, res.error.message);
    throw new Error("a_faire_indisponible");
  }
  return res.data as Extract<R, { error: null }>["data"];
}

/** Toute l'équipe de la concession visible, lue avec les droits de l'appelant (jamais depuis le navigateur). */
export async function accesAFaire(supabase: Client): Promise<AccesAFaire | null> {
  const [concession, acces] = await Promise.all([supabase.rpc("current_concession_id"), supabase.rpc("etat_acces")]);
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (concession.error || !concession.data || !etat || etat.suspendue) return null;
  return { concessionId: concession.data, ecriture: !etat.inspection };
}

/**
 * La note unique de la concession, jamais montrée à l'utilisateur : la plus ancienne note ouverte fait foi.
 * Elle n'est créée que par un compte de la concession (pas par un Super-Admin en simple consultation).
 */
async function noteDeLaConcession(acces: AccesAFaire, userId: string): Promise<string | null> {
  const lire = () => supabaseAdmin.from("on_call_notes").select("id").eq("concession_id", acces.concessionId).eq("is_active", true).order("created_at").order("id").limit(1).maybeSingle();
  const existante = verifier(await lire(), "note");
  if (existante) return existante.id;
  if (!acces.ecriture) return null;
  verifier(await supabaseAdmin.from("on_call_notes").insert({ concession_id: acces.concessionId, title: "Liste de dépannage", created_by: userId }).select("id").single(), "création de la note");
  // Relue après création : si deux appareils l'ont créée en même temps, tous retiennent la même.
  return verifier(await lire(), "note")?.id ?? null;
}

async function noms(ids: (string | null)[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (uniques.length === 0) return new Map();
  const profils = verifier(await supabaseAdmin.from("profiles").select("id, full_name").in("id", uniques), "noms");
  return new Map(profils.map((p) => [p.id, p.full_name]));
}

export async function lireListe(acces: AccesAFaire, userId: string): Promise<LigneAFaire[]> {
  const noteId = await noteDeLaConcession(acces, userId);
  if (!noteId) return [];
  const lignes = verifier(
    await supabaseAdmin.from("on_call_note_items").select("id, content, is_done, done_by, done_at, created_by, created_at").eq("note_id", noteId).eq("concession_id", acces.concessionId).order("created_at").order("id").limit(1000),
    "lignes",
  );
  const nom = await noms(lignes.flatMap((l) => [l.done_by, l.created_by]));
  return lignes.map((l) => ({ id: l.id, contenu: l.content, fait: l.is_done, faitPar: nom.get(l.done_by ?? "") ?? "", faitLe: l.done_at, creePar: nom.get(l.created_by ?? "") ?? "", creeLe: l.created_at }));
}

export async function ajouter(acces: AccesAFaire, userId: string, contenu: string): Promise<boolean> {
  const noteId = await noteDeLaConcession(acces, userId);
  if (!noteId) return false;
  verifier(await supabaseAdmin.from("on_call_note_items").insert({ note_id: noteId, concession_id: acces.concessionId, content: contenu, created_by: userId }).select("id").single(), "ajout");
  return true;
}

/** Coche (qui et quand) ou décoche une ligne de la concession ; faux si elle n'existe plus. */
export async function cocher(acces: AccesAFaire, userId: string, ligneId: string, fait: boolean): Promise<boolean> {
  const maj = verifier(
    await supabaseAdmin
      .from("on_call_note_items")
      .update({ is_done: fait, done_by: fait ? userId : null, done_at: fait ? new Date().toISOString() : null })
      .eq("id", ligneId)
      .eq("concession_id", acces.concessionId)
      .select("id")
      .maybeSingle(),
    "case",
  );
  return Boolean(maj);
}

export async function retirer(acces: AccesAFaire, ligneId: string): Promise<void> {
  verifier(await supabaseAdmin.from("on_call_note_items").delete().eq("id", ligneId).eq("concession_id", acces.concessionId), "suppression");
}

/** « Effacer les cochés » : retire toutes les lignes cochées de la liste de la concession. */
export async function effacerCochees(acces: AccesAFaire, userId: string): Promise<void> {
  const noteId = await noteDeLaConcession(acces, userId);
  if (!noteId) return;
  verifier(await supabaseAdmin.from("on_call_note_items").delete().eq("note_id", noteId).eq("concession_id", acces.concessionId).eq("is_done", true), "ménage");
}

/** Canal temps réel de la concession, dérivé avec la clé du serveur : impossible à deviner, et sans aucun contenu. */
export async function canalAFaire(concessionId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("a_faire_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`a-faire:${concessionId}`)));
  return `lf-afaire-${Array.from(signature.slice(0, 20), (o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel (Supabase Realtime, diffusion) : la liste a changé. Un échec ne bloque jamais l'écriture. */
export async function prevenirAFaire(concessionId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle) return;
  try {
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, body: JSON.stringify({ messages: [{ topic: await canalAFaire(concessionId), event: "liste", payload: {} }] }) });
    if (!res.ok) console.error("à faire (signal):", res.status);
  } catch (e) {
    console.error("à faire (signal):", e instanceof Error ? e.message : e);
  }
}
