// Fils personnels indépendants de la concession inspectée. Toutes les lectures/écritures passent par la RLS du compte.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { apercuMessage, lireCorpsPhotos, photoDuFil, BUCKET_CHAT_PHOTOS } from "./chat-photos";
import { compterNonLus, type SalonChat, type MessageChat } from "./traite";
import { peutLireSupport, TITRE_SUPPORT } from "./support-regles";
const client = (c: unknown) => c as SupabaseClient;
export type FilSupport = { id: string; user_id: string; concession_id: string };
type Ligne = { id: string; thread_id: string; sender_id: string; body: string; created_at: string };
const absent = (e: { code?: string } | null) => ["42P01", "PGRST205"].includes(e?.code ?? "");
function verifier(e: { message: string; code?: string } | null) {
  if (!e) return;
  if (absent(e))
    throw new Error(
      "Le contact privé n'est pas encore activé. Le script d'assistance doit être lancé dans Supabase.",
    );
  console.error("support:", e.message);
  throw new Error("Le contact privé est indisponible. Réessayez.");
}
export async function supportAutorise(
  c: SupabaseClient,
  moi: string,
  id: string,
): Promise<FilSupport | null> {
  const r = await client(c)
    .from("support_threads")
    .select("id,user_id,concession_id")
    .eq("id", id)
    .maybeSingle();
  if (absent(r.error)) return null;
  verifier(r.error);
  const fil = r.data as FilSupport | null;
  if (!fil) return null;
  const s = await c.rpc("is_super_admin");
  if (s.error) throw new Error("Vérification du contact privé impossible.");
  return peutLireSupport(fil.user_id, moi, s.data === true) ? fil : null;
}
export async function ouvrirSupport(c: SupabaseClient, moi: string): Promise<string> {
  const lire = () =>
    client(c).from("support_threads").select("id").eq("user_id", moi).maybeSingle();
  const r = await lire();
  verifier(r.error);
  if (r.data) return String(r.data.id);
  // Concession réelle du profil, pas la concession visitée ; jamais fournie par le navigateur.
  const p = await c.from("profiles").select("concession_id").eq("id", moi).single();
  verifier(p.error);
  if (!p.data) throw new Error("Profil introuvable.");
  const e = await client(c)
    .from("support_threads")
    .insert({ user_id: moi, concession_id: p.data.concession_id })
    .select("id")
    .single();
  if (e.error?.code === "23505") {
    const deja = await lire();
    verifier(deja.error);
    if (deja.data) return String(deja.data.id);
  }
  verifier(e.error);
  if (!e.data) throw new Error("Contact privé non ouvert.");
  return String(e.data.id);
}
async function message(l: Ligne, fil: FilSupport, noms: Map<string, string>): Promise<MessageChat> {
  const contenu = lireCorpsPhotos(l.body);
  const photos = contenu.photos.filter((p) =>
    photoDuFil(p, fil.concession_id, fil.id, l.sender_id),
  );
  const liens = photos.length
    ? await supabaseAdmin.storage.from(BUCKET_CHAT_PHOTOS).createSignedUrls(photos, 3600)
    : null;
  return {
    id: l.id,
    salonId: l.thread_id,
    auteurId: l.sender_id,
    auteurNom: noms.get(l.sender_id) ?? "Ancien membre",
    corps: contenu.texte,
    date: l.created_at,
    photos: photos.map((p) => ({
      chemin: p,
      url: liens?.data?.find((l) => l.path === p)?.signedUrl ?? "",
    })),
  };
}
async function nomsDe(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const r = await supabaseAdmin
    .from("profiles")
    .select("id,full_name")
    .in("id", [...new Set(ids)]);
  verifier(r.error);
  return new Map((r.data ?? []).map((p) => [p.id, p.full_name]));
}
export async function messagesSupport(c: SupabaseClient, fil: FilSupport): Promise<MessageChat[]> {
  const r = await client(c)
    .from("support_messages")
    .select("id,thread_id,sender_id,body,created_at")
    .eq("thread_id", fil.id)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(200);
  verifier(r.error);
  const lignes = (r.data ?? []) as Ligne[];
  const noms = await nomsDe(lignes.map((l) => l.sender_id));
  // Un seul appel de stockage pour les photos du fil, pas un appel par message.
  const photos = lignes.flatMap((l) =>
    lireCorpsPhotos(l.body).photos.filter((p) =>
      photoDuFil(p, fil.concession_id, fil.id, l.sender_id),
    ),
  );
  const liens = photos.length
    ? await supabaseAdmin.storage
        .from(BUCKET_CHAT_PHOTOS)
        .createSignedUrls([...new Set(photos)], 3600)
    : null;
  const urls = new Map((liens?.data ?? []).map((l) => [l.path, l.signedUrl]));
  return lignes.reverse().map((l) => ({
    id: l.id,
    salonId: fil.id,
    auteurId: l.sender_id,
    auteurNom: noms.get(l.sender_id) ?? "Ancien membre",
    corps: lireCorpsPhotos(l.body).texte,
    date: l.created_at,
    photos: lireCorpsPhotos(l.body)
      .photos.filter((p) => photoDuFil(p, fil.concession_id, fil.id, l.sender_id))
      .map((p) => ({ chemin: p, url: urls.get(p) ?? "" })),
  }));
}
export async function envoyerSupport(
  c: SupabaseClient,
  fil: FilSupport,
  moi: string,
  corps: string,
): Promise<MessageChat> {
  const r = await client(c)
    .from("support_messages")
    .insert({ thread_id: fil.id, concession_id: fil.concession_id, sender_id: moi, body: corps })
    .select("id,thread_id,sender_id,body,created_at")
    .single();
  verifier(r.error);
  return message(r.data as Ligne, fil, await nomsDe([moi]));
}
export async function destinatairesSupport(fil: FilSupport, moi: string): Promise<string[]> {
  const r = await supabaseAdmin.from("super_admins").select("user_id");
  verifier(r.error);
  return [...new Set([fil.user_id, ...(r.data ?? []).map((s) => s.user_id)])].filter(
    (id) => id !== moi,
  );
}
const MESSAGES_LUS = 1000;

/** Dernier message et non lus d'un seul fil, avec les droits du compte. */
async function etatDuFil(c: SupabaseClient, filId: string, moi: string, lu: string | undefined) {
  const d = await client(c).from("support_messages").select("id,thread_id,sender_id,body,created_at").eq("thread_id", filId).order("created_at", { ascending: false }).limit(1);
  verifier(d.error);
  const dernier = (d.data?.[0] ?? undefined) as Ligne | undefined;
  const depuis = lu && !Number.isNaN(Date.parse(lu)) && /^\d{4}-\d{2}-\d{2}T/.test(lu) ? lu : null;
  if (!dernier || (depuis && Date.parse(dernier.created_at) <= Date.parse(depuis))) return { dernier, nonLus: 0 };
  const base = client(c).from("support_messages").select("id", { count: "exact", head: true }).eq("thread_id", filId).neq("sender_id", moi);
  const n = await (depuis ? base.gt("created_at", depuis) : base);
  verifier(n.error);
  return { dernier, nonLus: n.count ?? 0 };
}

export async function salonsSupport(
  c: SupabaseClient,
  moi: string,
  lus: Record<string, string>,
): Promise<SalonChat[]> {
  const r = await client(c)
    .from("support_threads")
    .select("id,user_id,concession_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (absent(r.error)) return [];
  verifier(r.error);
  const fils = (r.data ?? []) as FilSupport[];
  if (!fils.length) return [];
  const s = await c.rpc("is_super_admin");
  verifier(s.error);
  const superAdmin = s.data === true;
  // Défense supplémentaire à la RLS avant de consulter noms et concessions avec le client serveur.
  const visibles = fils.filter((f) => peutLireSupport(f.user_id, moi, superAdmin));
  if (!visibles.length) return [];
  const m = await client(c)
    .from("support_messages")
    .select("id,thread_id,sender_id,body,created_at")
    .in(
      "thread_id",
      visibles.map((f) => f.id),
    )
    .order("created_at", { ascending: false })
    .limit(MESSAGES_LUS);
  verifier(m.error);
  const messages = (m.data ?? []) as Ligne[];
  // Liste tronquée : les fils qu'elle ne couvre pas entièrement sont comptés un par un.
  const exacts = messages.length < MESSAGES_LUS ? null : new Map(await Promise.all(visibles.map(async (f) => [f.id, await etatDuFil(c, f.id, moi, lus[f.id])] as const)));
  const noms = await nomsDe([
    ...visibles.map((f) => f.user_id),
    ...messages.map((m) => m.sender_id),
    ...[...(exacts?.values() ?? [])].flatMap((e) => (e.dernier ? [e.dernier.sender_id] : [])),
  ]);
  const concessions = superAdmin
    ? await supabaseAdmin
        .from("concessions")
        .select("id,name")
        .in("id", [...new Set(visibles.map((f) => f.concession_id))])
    : null;
  verifier(concessions?.error ?? null);
  const nomConcession = new Map((concessions?.data ?? []).map((p) => [p.id, p.name]));
  const nonLus = compterNonLus(
    messages.map((m) => ({ salonId: m.thread_id, auteurId: m.sender_id, date: m.created_at })),
    moi,
    lus,
  );
  return visibles.map((f) => {
    const dernier = exacts ? exacts.get(f.id)?.dernier : messages.find((m) => m.thread_id === f.id);
    return {
      id: f.id,
      type: "support",
      autreId: f.user_id,
      titre:
        superAdmin && f.user_id !== moi
          ? `${noms.get(f.user_id) ?? "Ancien membre"} · ${nomConcession.get(f.concession_id) ?? "Concession"}`
          : TITRE_SUPPORT,
      nonLus: (exacts ? exacts.get(f.id)?.nonLus : nonLus[f.id]) ?? 0,
      dernier: dernier
        ? {
            corps: apercuMessage(dernier.body),
            date: dernier.created_at,
            auteurId: dernier.sender_id,
            auteurNom: noms.get(dernier.sender_id) ?? "Ancien membre",
          }
        : null,
    };
  });
}
