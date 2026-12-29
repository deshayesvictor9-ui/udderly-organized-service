// Liste dépannage côté serveur. Les comptes n'ont aucun accès direct aux tables `on_call_notes` et
// `on_call_note_items` : chaque lecture et chaque écriture passe par ici, après vérification de la concession visible
// et du mode lecture seule du Super-Admin. Rien ici ne touche aux interventions.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { couleurListeValide, lireEtatAcces, type LigneAFaire } from "./traite";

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
  if (concession.error || !concession.data || !etat || etat.suspendue || etat.enAttente) return null;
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

export type MembreListe = { id: string; nom: string; /** Couleur choisie dans Paramètres, null : attribuée automatiquement. */ couleur: string | null };
export type ContenuListe = { lignes: LigneAFaire[]; equipe: MembreListe[]; maCouleur: string | null };

export async function lireListe(acces: AccesAFaire, userId: string): Promise<ContenuListe> {
  // L'équipe (dans l'ordre d'arrivée) sert à attribuer une couleur à chacun ; le compte connecté peut ne pas en faire partie (visite Super-Admin).
  const [profils, moi, noteId] = await Promise.all([
    supabaseAdmin.from("profiles").select("id, full_name, list_color").eq("concession_id", acces.concessionId).order("created_at").order("id"),
    supabaseAdmin.from("profiles").select("list_color").eq("id", userId).maybeSingle(),
    noteDeLaConcession(acces, userId),
  ]);
  const equipe = verifier(profils, "équipe").map((p) => ({ id: p.id, nom: p.full_name, couleur: couleurListeValide(p.list_color) }));
  const maCouleur = couleurListeValide(verifier(moi, "couleur")?.list_color);
  if (!noteId) return { lignes: [], equipe, maCouleur };
  const lignes = verifier(
    await supabaseAdmin
      .from("on_call_note_items")
      .select("id, content, is_done, done_by, done_at, created_by, created_at, assigned_to, assigned_name, assigned_at, ferme_id")
      .eq("note_id", noteId)
      .eq("concession_id", acces.concessionId)
      .order("created_at")
      .order("id")
      .limit(1000),
    "lignes",
  );
  const nom = await noms(lignes.flatMap((l) => [l.done_by, l.created_by, l.assigned_to]));
  return {
    equipe,
    maCouleur,
    lignes: lignes.map((l) => ({
      id: l.id,
      contenu: l.content,
      fait: l.is_done,
      faitPar: nom.get(l.done_by ?? "") ?? "",
      faitParId: l.done_by,
      faitLe: l.done_at,
      creePar: nom.get(l.created_by ?? "") ?? "",
      creeLe: l.created_at,
      prisParId: l.assigned_to,
      prisPar: l.assigned_to ? l.assigned_name || nom.get(l.assigned_to) || "" : "",
      prisLe: l.assigned_at,
      fermeId: l.ferme_id,
    })),
  };
}

/**
 * « Je prends » / libérer. `attendu` est le preneur que l'appareil voyait (null : libre) : si un collègue a pris ou
 * libéré la ligne entre-temps, rien n'est écrit et la réponse est fausse. On ne libère jamais que sa propre ligne.
 */
export async function prendre(acces: AccesAFaire, userId: string, ligneId: string, pris: boolean, attendu: string | null): Promise<boolean> {
  const nom = pris ? ((await noms([userId])).get(userId) ?? "") : "";
  const requete = supabaseAdmin
    .from("on_call_note_items")
    .update(pris ? { assigned_to: userId, assigned_name: nom, assigned_at: new Date().toISOString() } : { assigned_to: null, assigned_name: null, assigned_at: null })
    .eq("id", ligneId)
    .eq("concession_id", acces.concessionId)
    .eq("is_done", false);
  const visee = !pris ? requete.eq("assigned_to", userId) : attendu ? requete.eq("assigned_to", attendu) : requete.is("assigned_to", null);
  return Boolean(verifier(await visee.select("id").maybeSingle(), "prise"));
}

/** Couleur personnelle dans la liste (null : retour à la couleur automatique) ; chacun ne règle que la sienne. */
export async function changerCouleur(userId: string, couleur: string | null): Promise<void> {
  verifier(await supabaseAdmin.from("profiles").update({ list_color: couleur }).eq("id", userId).select("id").maybeSingle(), "couleur");
}

/** Couleur d'un technicien choisie par le Super-Admin. La cible est revérifiée dans la concession visible et son rôle dans `user_roles`. */
export async function changerCouleurTechnicien(acces: AccesAFaire, technicienId: string, couleur: string | null): Promise<boolean> {
  const cible = verifier(await supabaseAdmin.from("profiles").select("id").eq("id", technicienId).eq("concession_id", acces.concessionId).maybeSingle(), "technicien");
  if (!cible) return false;
  const role = verifier(await supabaseAdmin.from("user_roles").select("role").eq("user_id", technicienId).maybeSingle(), "rôle du technicien");
  // Comme dans la lecture de l'équipe, un compte sans ligne de rôle est un technicien par défaut.
  if (role && role.role !== "tech") return false;
  const maj = verifier(await supabaseAdmin.from("profiles").update({ list_color: couleur }).eq("id", technicienId).eq("concession_id", acces.concessionId).select("id").maybeSingle(), "couleur du technicien");
  return Boolean(maj);
}

/** La ferme n'est retenue que si elle appartient à la concession visible ; sinon la ligne reste sans ferme. */
async function fermeDeLaConcession(acces: AccesAFaire, fermeId: string | null): Promise<string | null> {
  if (!fermeId) return null;
  return verifier(await supabaseAdmin.from("fermes").select("id").eq("id", fermeId).eq("concession_id", acces.concessionId).maybeSingle(), "ferme")?.id ?? null;
}

/** Ajoute une ligne ; une ferme inconnue n'empêche jamais l'ajout (la ligne est simplement enregistrée sans ferme). */
export async function ajouter(acces: AccesAFaire, userId: string, contenu: string, fermeId: string | null): Promise<boolean> {
  const [noteId, ferme] = await Promise.all([noteDeLaConcession(acces, userId), fermeDeLaConcession(acces, fermeId)]);
  if (!noteId) return false;
  verifier(await supabaseAdmin.from("on_call_note_items").insert({ note_id: noteId, concession_id: acces.concessionId, content: contenu, created_by: userId, ferme_id: ferme }).select("id").single(), "ajout");
  return true;
}

/** Modifie seulement le texte : la ferme, l'attribution et l'état « Fait » restent tels quels. */
export async function modifier(acces: AccesAFaire, ligneId: string, contenu: string): Promise<boolean> {
  return Boolean(verifier(await supabaseAdmin.from("on_call_note_items").update({ content: contenu }).eq("id", ligneId).eq("concession_id", acces.concessionId).select("id").maybeSingle(), "modification"));
}

/** Lie une ligne à une ferme de la concession, ou retire le lien (null). Ne crée jamais d'intervention. Faux : ligne ou ferme introuvable. */
export async function lierFerme(acces: AccesAFaire, ligneId: string, fermeId: string | null): Promise<boolean> {
  const ferme = await fermeDeLaConcession(acces, fermeId);
  if (fermeId && !ferme) return false;
  return Boolean(verifier(await supabaseAdmin.from("on_call_note_items").update({ ferme_id: ferme }).eq("id", ligneId).eq("concession_id", acces.concessionId).select("id").maybeSingle(), "ferme de la ligne"));
}

/**
 * Coche (qui et quand) ou décoche une ligne de la concession ; faux si elle n'existe plus.
 * `attribuer` (fiche d'intervention créée dans la foulée) : une ligne que personne n'avait prise passe au nom de celui qui la coche.
 */
export async function cocher(acces: AccesAFaire, userId: string, ligneId: string, fait: boolean, attribuer = false): Promise<boolean> {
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
  if (maj && fait && attribuer) {
    const nom = (await noms([userId])).get(userId) ?? "";
    verifier(
      await supabaseAdmin
        .from("on_call_note_items")
        .update({ assigned_to: userId, assigned_name: nom, assigned_at: new Date().toISOString() })
        .eq("id", ligneId)
        .eq("concession_id", acces.concessionId)
        .is("assigned_to", null)
        .select("id")
        .maybeSingle(),
      "attribution",
    );
  }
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
