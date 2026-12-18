// Bloc astreinte côté serveur. Les comptes n'ont aucun accès direct à ces tables : chaque lecture et chaque écriture
// passe par ici, après vérification du rôle, de la concession visible et du mode lecture seule du Super-Admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { lireEtatAcces, type ArchiveBloc, type LigneBloc, type SessionBloc } from "./traite";

type Client = SupabaseClient<Database>;
/** `ecriture` est faux quand le Super-Admin consulte une concession cliente. */
export type AccesBloc = { concessionId: string; ecriture: boolean };
type Reponse = { data: unknown; error: { message: string } | null };

function verifier<R extends Reponse>(res: R, quoi: string): Extract<R, { error: null }>["data"] {
  if (res.error) {
    console.error(`bloc astreinte (${quoi}):`, res.error.message);
    throw new Error("bloc_indisponible");
  }
  return res.data as Extract<R, { error: null }>["data"];
}

/** Équipe dépannage seulement (technicien, admin ou Super-Admin), sur la concession visible, lue avec les droits de l'appelant. */
export async function accesBloc(supabase: Client, userId: string): Promise<AccesBloc | null> {
  const [concession, tech, admin, superAdmin, acces] = await Promise.all([
    supabase.rpc("current_concession_id"),
    supabase.rpc("has_role", { _user_id: userId, _role: "tech" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("is_super_admin"),
    supabase.rpc("etat_acces"),
  ]);
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (concession.error || !concession.data || !etat || etat.suspendue) return null;
  if (tech.data !== true && admin.data !== true && superAdmin.data !== true) return null;
  return { concessionId: concession.data, ecriture: !etat.inspection };
}

async function noms(ids: (string | null)[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (uniques.length === 0) return new Map();
  const profils = verifier(await supabaseAdmin.from("profiles").select("id, full_name").in("id", uniques), "noms");
  return new Map(profils.map((p) => [p.id, p.full_name]));
}

const COLONNES_SESSION = "id, title, is_active, created_by, created_at";
type LigneSession = { id: string; title: string; is_active: boolean; created_by: string | null; created_at: string };
const versSession = (s: LigneSession, nom: Map<string, string>): SessionBloc => ({ id: s.id, titre: s.title, active: s.is_active, creeLe: s.created_at, creePar: nom.get(s.created_by ?? "") ?? "" });

/** La session ouverte de la concession (la plus ancienne si deux ont été ouvertes en même temps). */
async function sessionActive(concessionId: string): Promise<LigneSession | null> {
  return verifier(
    await supabaseAdmin.from("on_call_notes").select(COLONNES_SESSION).eq("concession_id", concessionId).eq("is_active", true).order("created_at").order("id").limit(1).maybeSingle(),
    "session",
  );
}

async function lignesDe(sessionId: string): Promise<LigneBloc[]> {
  const lignes = verifier(
    await supabaseAdmin.from("on_call_note_items").select("id, ferme_name, content, is_done, done_by, done_at, created_by, created_at").eq("note_id", sessionId).order("created_at").order("id").limit(1000),
    "lignes",
  );
  const nom = await noms(lignes.flatMap((l) => [l.done_by, l.created_by]));
  return lignes.map((l) => ({
    id: l.id,
    ferme: l.ferme_name ?? "",
    contenu: l.content,
    fait: l.is_done,
    faitPar: nom.get(l.done_by ?? "") ?? "",
    faitLe: l.done_at,
    creePar: nom.get(l.created_by ?? "") ?? "",
    creeLe: l.created_at,
  }));
}

/** Session ouverte et ses lignes, plus les 20 dernières sessions clôturées avec leur avancement. */
export async function lireBloc(concessionId: string): Promise<{ session: SessionBloc | null; lignes: LigneBloc[]; archives: ArchiveBloc[] }> {
  const [active, closes] = await Promise.all([
    sessionActive(concessionId),
    supabaseAdmin.from("on_call_notes").select("id, title, created_at").eq("concession_id", concessionId).eq("is_active", false).order("created_at", { ascending: false }).limit(20),
  ]);
  const archives = verifier(closes, "archives");
  const avancement = archives.length ? verifier(await supabaseAdmin.from("on_call_note_items").select("note_id, is_done").in("note_id", archives.map((a) => a.id)).limit(5000), "avancement") : [];
  const [lignes, nom] = await Promise.all([active ? lignesDe(active.id) : [], noms([active?.created_by ?? null])]);
  return {
    session: active ? versSession(active, nom) : null,
    lignes,
    archives: archives.map((a) => {
      const siennes = avancement.filter((l) => l.note_id === a.id);
      return { id: a.id, titre: a.title, creeLe: a.created_at, total: siennes.length, faits: siennes.filter((l) => l.is_done).length };
    }),
  };
}

/** Une session de la concession (ouverte ou clôturée) avec ses lignes ; null si elle n'est pas dans cette concession. */
export async function lireSession(concessionId: string, sessionId: string): Promise<{ session: SessionBloc; lignes: LigneBloc[] } | null> {
  const s = verifier(await supabaseAdmin.from("on_call_notes").select(COLONNES_SESSION).eq("id", sessionId).eq("concession_id", concessionId).maybeSingle(), "session");
  if (!s) return null;
  const [lignes, nom] = await Promise.all([lignesDe(s.id), noms([s.created_by])]);
  return { session: versSession(s, nom), lignes };
}

/** Ouvre une session ; s'il y en a déjà une ouverte, c'est elle qui est gardée. */
export async function ouvrir(concessionId: string, userId: string, titre: string): Promise<void> {
  if (await sessionActive(concessionId)) return;
  verifier(await supabaseAdmin.from("on_call_notes").insert({ concession_id: concessionId, title: titre, created_by: userId }).select("id").single(), "ouverture");
}

/** Renomme, clôture ou rouvre une session de la concession ; faux si elle est introuvable. */
export async function modifierSession(concessionId: string, sessionId: string, valeurs: { title?: string; is_active?: boolean }): Promise<boolean> {
  const maj = verifier(
    await supabaseAdmin.from("on_call_notes").update({ ...valeurs, updated_at: new Date().toISOString() }).eq("id", sessionId).eq("concession_id", concessionId).select("id").maybeSingle(),
    "session",
  );
  return Boolean(maj);
}

/** Ajoute une ligne à la session ouverte de la concession ; faux si cette session n'est plus ouverte. */
export async function ajouter(concessionId: string, userId: string, sessionId: string, ferme: string, contenu: string): Promise<boolean> {
  const active = await sessionActive(concessionId);
  if (active?.id !== sessionId) return false;
  verifier(await supabaseAdmin.from("on_call_note_items").insert({ note_id: sessionId, concession_id: concessionId, ferme_name: ferme || null, content: contenu, created_by: userId }).select("id").single(), "ajout");
  return true;
}

/** Ligne d'une session encore ouverte de la concession : les sessions clôturées ne se modifient plus. */
async function ligneModifiable(concessionId: string, ligneId: string): Promise<boolean> {
  const ligne = verifier(await supabaseAdmin.from("on_call_note_items").select("id, note_id").eq("id", ligneId).eq("concession_id", concessionId).maybeSingle(), "ligne");
  if (!ligne) return false;
  const session = verifier(await supabaseAdmin.from("on_call_notes").select("is_active").eq("id", ligne.note_id).eq("concession_id", concessionId).maybeSingle(), "session");
  return session?.is_active === true;
}

/** Coche (qui et quand) ou décoche une ligne. */
export async function cocher(concessionId: string, userId: string, ligneId: string, fait: boolean): Promise<boolean> {
  if (!(await ligneModifiable(concessionId, ligneId))) return false;
  verifier(
    await supabaseAdmin
      .from("on_call_note_items")
      .update({ is_done: fait, done_by: fait ? userId : null, done_at: fait ? new Date().toISOString() : null })
      .eq("id", ligneId)
      .eq("concession_id", concessionId)
      .select("id")
      .single(),
    "case",
  );
  return true;
}

export async function retirer(concessionId: string, ligneId: string): Promise<boolean> {
  if (!(await ligneModifiable(concessionId, ligneId))) return false;
  verifier(await supabaseAdmin.from("on_call_note_items").delete().eq("id", ligneId).eq("concession_id", concessionId), "suppression");
  return true;
}

/** Canal temps réel de la concession, dérivé avec la clé du serveur : impossible à deviner, et sans aucun contenu. */
export async function canalBloc(concessionId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("bloc_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`bloc-astreinte:${concessionId}`)));
  return `lf-bloc-${[...signature.slice(0, 20)].map((o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel (Supabase Realtime, diffusion) : le bloc a changé. Un échec ne bloque jamais l'écriture. */
export async function prevenirBloc(concessionId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle) return;
  try {
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, body: JSON.stringify({ messages: [{ topic: await canalBloc(concessionId), event: "bloc", payload: {} }] }) });
    if (!res.ok) console.error("bloc astreinte (signal):", res.status);
  } catch (e) {
    console.error("bloc astreinte (signal):", e instanceof Error ? e.message : e);
  }
}
