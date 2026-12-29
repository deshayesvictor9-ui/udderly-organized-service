// Messagerie côté serveur. Les comptes n'ont aucun accès direct aux tables de chat : chaque lecture et chaque
// écriture passe par ici, après vérification du rôle, de la concession visible et de l'appartenance au fil.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { apercuMessage, BUCKET_CHAT_PHOTOS, erreurPhotoChat, lireCorpsPhotos, photoDuFil } from "./chat-photos";
import { envoyerPush } from "./push.server";
import { chargeMessage } from "./push-regles";
import { accesCanalTechniciens, TITRE_CANAL_GENERAL, TITRE_CANAL_TECHNICIENS, type MessageChat, type SalonChat, type TypeSalon } from "./traite";

type Client = SupabaseClient<Database>;
export type AccesChat = { concessionId: string; peutTechniciens: boolean };

type Reponse = { data: unknown; error: { message: string } | null };

/** Donnée d'une réponse réussie ; une erreur de la base est journalisée et interrompt l'appel. */
function verifier<R extends Reponse>(res: R, quoi: string): Extract<R, { error: null }>["data"] {
  if (res.error) {
    console.error(`chat (${quoi}):`, res.error.message);
    throw new Error("chat_indisponible");
  }
  return res.data as Extract<R, { error: null }>["data"];
}

/** Concession visible et droit au canal Techniciens, lus avec les droits de l'appelant (jamais depuis le navigateur). */
export async function accesChat(supabase: Client, userId: string): Promise<AccesChat | null> {
  const [concession, tech, superAdmin] = await Promise.all([
    supabase.rpc("current_concession_id"),
    supabase.rpc("has_role", { _user_id: userId, _role: "tech" }),
    supabase.rpc("is_super_admin"),
  ]);
  if (concession.error || !concession.data) return null;
  // Même règle que l'écran : techniciens et Super-Admin, jamais un admin de concession ni le secrétariat.
  return { concessionId: concession.data, peutTechniciens: accesCanalTechniciens({ role: tech.data === true ? "tech" : "secretaire", superAdmin: superAdmin.data === true }) };
}

/**
 * Un canal de la concession, créé à la première ouverture. Le plus ancien fait foi si deux ont été créés en même temps.
 * La base n'accepte que les genres « technicians » et « direct » : le canal Général est un fil « direct » sans membre,
 * reconnu à son titre (un fil privé n'a jamais de titre), de sorte qu'il ne peut pas être confondu avec le canal Techniciens.
 */
async function salonCanal(concessionId: string, userId: string, type: "technicians" | "general"): Promise<string> {
  const lire = () => {
    const base = supabaseAdmin.from("chat_rooms").select("id").eq("concession_id", concessionId);
    const filtre = type === "general" ? base.eq("kind", "direct").eq("title", TITRE_CANAL_GENERAL) : base.eq("kind", "technicians");
    return filtre.order("created_at").order("id").limit(1).maybeSingle();
  };
  const existant = verifier(await lire(), "canal");
  if (existant) return existant.id;
  const ligne = type === "general" ? { kind: "direct", title: TITRE_CANAL_GENERAL } : { kind: "technicians", title: TITRE_CANAL_TECHNICIENS };
  verifier(await supabaseAdmin.from("chat_rooms").insert({ concession_id: concessionId, created_by: userId, ...ligne }).select("id").single(), "création du canal");
  const cree = verifier(await lire(), "canal");
  if (!cree) throw new Error("chat_indisponible");
  return cree.id;
}

async function noms(ids: string[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids)];
  if (uniques.length === 0) return new Map();
  const profils = verifier(await supabaseAdmin.from("profiles").select("id, full_name").in("id", uniques), "noms");
  return new Map(profils.map((p) => [p.id, p.full_name]));
}

/** Fils directs de la concession auxquels ce compte appartient, avec l'interlocuteur. */
async function filsDirects(concessionId: string, userId: string): Promise<{ id: string; autreId: string | null }[]> {
  const miens = verifier(await supabaseAdmin.from("chat_members").select("room_id").eq("user_id", userId), "mes fils");
  if (miens.length === 0) return [];
  const salons = verifier(
    await supabaseAdmin.from("chat_rooms").select("id").eq("kind", "direct").is("title", null).eq("concession_id", concessionId).in("id", miens.map((m) => m.room_id)).order("created_at").order("id"),
    "fils directs",
  );
  if (salons.length === 0) return [];
  const autres = verifier(await supabaseAdmin.from("chat_members").select("room_id, user_id").in("room_id", salons.map((s) => s.id)).neq("user_id", userId), "interlocuteurs");
  return salons.map((s) => ({ id: s.id, autreId: autres.find((a) => a.room_id === s.id)?.user_id ?? null }));
}

/** Date de lecture envoyée par l'appareil, gardée telle quelle (microsecondes comprises) si elle en est bien une. */
const DATE_LECTURE = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/;
const dateLecture = (lu: string | undefined): string | null => (lu && DATE_LECTURE.test(lu) && !Number.isNaN(Date.parse(lu)) ? lu : null);

type Dernier = { sender_id: string; body: string; created_at: string };

function versSalon(id: string, type: TypeSalon, autre: { id: string | null; nom: string | null }, dernier: Dernier | null, nomAuteur: string | null, nonLus: number): SalonChat {
  return {
    id,
    type,
    autreId: autre.id,
    titre: type === "technicians" ? TITRE_CANAL_TECHNICIENS : type === "general" ? TITRE_CANAL_GENERAL : (autre.nom ?? "Ancien membre"),
    dernier: dernier ? { corps: apercuMessage(dernier.body), date: dernier.created_at, auteurId: dernier.sender_id, auteurNom: nomAuteur ?? "Ancien membre" } : null,
    nonLus,
  };
}

type LigneListe = {
  salon_id: string;
  type: "general" | "technicians" | "direct";
  autre_id: string | null;
  autre_nom: string | null;
  dernier_corps: string | null;
  dernier_date: string | null;
  dernier_auteur_id: string | null;
  dernier_auteur_nom: string | null;
  non_lus: number;
};

/** Réponses de la base quand la fonction n'existe pas encore (script SQL pas lancé). */
const FONCTION_ABSENTE = ["PGRST202", "42883"];

/**
 * Toute la liste en une seule requête : fils accessibles, dernier message et non lus (fonction
 * `chat_liste_conversations`, réservée au serveur). `null` tant que son script n'a pas été lancé.
 */
async function listeGroupee(acces: AccesChat, userId: string, lus: Record<string, string>): Promise<SalonChat[] | null> {
  // La fonction n'est pas dans les types générés : son script est lancé par le propriétaire.
  const base = supabaseAdmin as unknown as SupabaseClient;
  const lire = () =>
    base.rpc("chat_liste_conversations", {
      p_concession_id: acces.concessionId,
      p_user_id: userId,
      p_techniciens: acces.peutTechniciens,
      p_lus: Object.fromEntries(Object.entries(lus).filter(([, lu]) => dateLecture(lu))),
      p_titre_general: TITRE_CANAL_GENERAL,
    });
  const premier = await lire();
  if (premier.error && FONCTION_ABSENTE.includes(premier.error.code)) return null;
  let lignes = verifier(premier, "liste") as LigneListe[];
  // Première ouverture de la concession : les canaux sont créés, puis la liste est relue.
  const canaux = acces.peutTechniciens ? (["general", "technicians"] as const) : (["general"] as const);
  const manquants = canaux.filter((type) => !lignes.some((l) => l.type === type));
  if (manquants.length > 0) {
    await Promise.all(manquants.map((type) => salonCanal(acces.concessionId, userId, type)));
    lignes = verifier(await lire(), "liste") as LigneListe[];
  }
  return lignes.map((l) => {
    const dernier = l.dernier_date && l.dernier_auteur_id ? { sender_id: l.dernier_auteur_id, body: l.dernier_corps ?? "", created_at: l.dernier_date } : null;
    return versSalon(l.salon_id, l.type, { id: l.autre_id, nom: l.autre_nom }, dernier, l.dernier_auteur_nom, l.non_lus);
  });
}

/**
 * Secours sans la fonction SQL. Dernier message d'un fil et nombre de non lus, demandés à la base pour CE fil :
 * l'activité des autres fils ne peut jamais les masquer.
 */
async function etatDuFil(salonId: string, moi: string, lu: string | undefined) {
  const dernier = verifier(
    await supabaseAdmin.from("chat_messages").select("room_id, sender_id, body, created_at").eq("room_id", salonId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    "dernier message",
  );
  const depuis = dateLecture(lu);
  if (!dernier || (depuis && Date.parse(dernier.created_at) <= Date.parse(depuis))) return { dernier, nonLus: 0 };
  const base = supabaseAdmin.from("chat_messages").select("id", { count: "exact", head: true }).eq("room_id", salonId).neq("sender_id", moi);
  const comptage = await (depuis ? base.gt("created_at", depuis) : base);
  verifier(comptage, "non lus");
  return { dernier, nonLus: comptage.count ?? 0 };
}

/** Secours sans la fonction SQL : la même liste, construite fil par fil. */
async function listeFilParFil(acces: AccesChat, userId: string, lus: Record<string, string>): Promise<SalonChat[]> {
  const [general, canal] = await Promise.all([salonCanal(acces.concessionId, userId, "general"), acces.peutTechniciens ? salonCanal(acces.concessionId, userId, "technicians") : null]);
  // Un seul fil par interlocuteur : le plus ancien si deux ont été ouverts en même temps.
  const directs = (await filsDirects(acces.concessionId, userId)).filter((d, i, tous) => tous.findIndex((x) => x.autreId === d.autreId) === i);
  const ids = [general, ...(canal ? [canal] : []), ...directs.map((d) => d.id)];
  const etats = new Map(await Promise.all(ids.map(async (id) => [id, await etatDuFil(id, userId, lus[id])] as const)));
  const nom = await noms([...directs.flatMap((d) => (d.autreId ? [d.autreId] : [])), ...[...etats.values()].flatMap((e) => (e.dernier ? [e.dernier.sender_id] : []))]);
  const salon = (id: string, type: TypeSalon, autreId: string | null): SalonChat => {
    const d = etats.get(id)?.dernier ?? null;
    return versSalon(id, type, { id: autreId, nom: nom.get(autreId ?? "") ?? null }, d, d ? (nom.get(d.sender_id) ?? null) : null, etats.get(id)?.nonLus ?? 0);
  };
  return [salon(general, "general", null), ...(canal ? [salon(canal, "technicians", null)] : []), ...directs.map((d) => salon(d.id, "direct", d.autreId))];
}

/** Tous les fils visibles par ce compte, avec leur dernier message et le nombre de non lus (d'après les lectures de l'appareil). */
export async function chargerSalons(acces: AccesChat, userId: string, lus: Record<string, string>): Promise<SalonChat[]> {
  return (await listeGroupee(acces, userId, lus)) ?? listeFilParFil(acces, userId, lus);
}

/** Le fil, si ce compte y a droit : canal Général pour toute la concession, canal Techniciens pour les techniciens, fil direct seulement pour ses deux membres. */
export async function salonAutorise(acces: AccesChat, userId: string, salonId: string): Promise<{ id: string; type: TypeSalon } | null> {
  const salon = verifier(await supabaseAdmin.from("chat_rooms").select("id, kind, title, concession_id").eq("id", salonId).maybeSingle(), "fil");
  if (!salon || salon.concession_id !== acces.concessionId) return null;
  if (salon.kind === "technicians") return acces.peutTechniciens ? { id: salon.id, type: "technicians" } : null;
  if (salon.kind !== "direct") return null;
  if (salon.title === TITRE_CANAL_GENERAL) return { id: salon.id, type: "general" };
  const membre = verifier(await supabaseAdmin.from("chat_members").select("user_id").eq("room_id", salonId).eq("user_id", userId).maybeSingle(), "appartenance");
  return membre ? { id: salon.id, type: "direct" } : null;
}

const versMessage = (m: { id: string; room_id: string; sender_id: string; body: string; created_at: string }, nom: Map<string, string>): MessageChat => ({
  id: m.id,
  salonId: m.room_id,
  auteurId: m.sender_id,
  auteurNom: nom.get(m.sender_id) ?? "Ancien membre",
  corps: lireCorpsPhotos(m.body).texte,
  date: m.created_at,
});

/** Les 200 derniers messages du fil, du plus ancien au plus récent. */
export async function messagesDuSalon(salonId: string, concessionId: string): Promise<MessageChat[]> {
  const lignes = verifier(
    await supabaseAdmin.from("chat_messages").select("id, room_id, sender_id, body, created_at").eq("room_id", salonId).order("created_at", { ascending: false }).order("id").limit(200),
    "messages",
  );
  const nom = await noms(lignes.map((l) => l.sender_id));
  const chemins = lignes.flatMap((l) => lireCorpsPhotos(l.body).photos.filter((p) => photoDuFil(p, concessionId, salonId, l.sender_id)));
  const liens = chemins.length ? await supabaseAdmin.storage.from(BUCKET_CHAT_PHOTOS).createSignedUrls([...new Set(chemins)], 3600) : null;
  const urls = new Map((liens?.data ?? []).map((l) => [l.path, l.signedUrl]));
  return lignes.reverse().map((l) => ({ ...versMessage(l, nom), photos: lireCorpsPhotos(l.body).photos.filter((p) => photoDuFil(p, concessionId, salonId, l.sender_id)).map((p) => ({ chemin: p, url: urls.get(p) ?? "" })) }));
}

/** Seul le serveur émet les autorisations de stockage après contrôle du fil ; aucun accès public au bucket. */
export async function autoriserPhoto(concessionId: string, salonId: string, userId: string, type: string) {
  const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const chemin = `${concessionId}/${salonId}/${userId}/${crypto.randomUUID()}.${extension}`;
  const r = await supabaseAdmin.storage.from(BUCKET_CHAT_PHOTOS).createSignedUploadUrl(chemin);
  if (r.error || !r.data) throw new Error("autorisation_photo");
  return { chemin, token: r.data.token };
}

export async function verifierPhotos(concessionId: string, salonId: string, userId: string, photos: string[]): Promise<boolean> {
  for (const p of photos) {
    if (!photoDuFil(p, concessionId, salonId, userId)) return false;
    const r = await supabaseAdmin.storage.from(BUCKET_CHAT_PHOTOS).info(p);
    if (r.error || !r.data || erreurPhotoChat({ size: r.data.size ?? 0, type: r.data.contentType ?? "" })) return false;
  }
  return true;
}

export async function ajouterMessage(concessionId: string, salonId: string, userId: string, corps: string): Promise<MessageChat> {
  const ligne = verifier(
    await supabaseAdmin.from("chat_messages").insert({ room_id: salonId, concession_id: concessionId, sender_id: userId, body: corps }).select("id, room_id, sender_id, body, created_at").single(),
    "envoi",
  );
  const message = versMessage(ligne, await noms([userId]));
  const photos = lireCorpsPhotos(corps).photos.filter((p) => photoDuFil(p, concessionId, salonId, userId));
  const liens = photos.length ? await supabaseAdmin.storage.from(BUCKET_CHAT_PHOTOS).createSignedUrls(photos, 3600) : null;
  return { ...message, photos: photos.map((p) => ({ chemin: p, url: liens?.data?.find((l) => l.path === p)?.signedUrl ?? "" })) };
}

/** Fil direct entre deux comptes de la concession : celui qui existe, sinon un nouveau avec ses deux membres. */
export async function filDirect(concessionId: string, userId: string, autreId: string): Promise<string> {
  const existant = (await filsDirects(concessionId, userId)).find((d) => d.autreId === autreId);
  if (existant) return existant.id;
  const salon = verifier(await supabaseAdmin.from("chat_rooms").insert({ concession_id: concessionId, kind: "direct", created_by: userId }).select("id").single(), "création du fil");
  const membres = await supabaseAdmin.from("chat_members").insert([{ room_id: salon.id, user_id: userId }, { room_id: salon.id, user_id: autreId }]);
  if (membres.error) {
    // Un fil sans ses deux membres serait illisible : on le retire.
    await supabaseAdmin.from("chat_rooms").delete().eq("id", salon.id);
    verifier(membres, "membres du fil");
  }
  return salon.id;
}

/** Comptes à prévenir d'un nouveau message, sans l'auteur. */
export async function destinataires(salon: { id: string; type: TypeSalon }, concessionId: string, auteurId: string): Promise<string[]> {
  if (salon.type === "direct") {
    const membres = verifier(await supabaseAdmin.from("chat_members").select("user_id").eq("room_id", salon.id), "destinataires");
    return membres.map((m) => m.user_id).filter((id) => id !== auteurId);
  }
  const [profils, roles, supers] = await Promise.all([
    supabaseAdmin.from("profiles").select("id").eq("concession_id", concessionId),
    supabaseAdmin.from("user_roles").select("user_id, role").eq("role", "tech"),
    supabaseAdmin.from("super_admins").select("user_id, inspected_concession_id"),
  ]);
  const dansConcession = new Set(verifier(profils, "destinataires").map((p) => p.id));
  // Canal Général : toute la concession. Canal Techniciens : les techniciens seulement.
  const techniciens = salon.type === "general" ? [...dansConcession] : verifier(roles, "destinataires").map((r) => r.user_id).filter((id) => dansConcession.has(id));
  const visiteurs = verifier(supers, "destinataires").filter((s) => s.inspected_concession_id === concessionId || dansConcession.has(s.user_id)).map((s) => s.user_id);
  return [...new Set([...techniciens, ...visiteurs])].filter((id) => id !== auteurId);
}

/**
 * Nom du canal temps réel d'un compte. Il est dérivé de son identifiant avec la clé du serveur : impossible à deviner,
 * même pour un collègue, et ne transporte jamais le contenu d'un message (seulement « un message est arrivé dans tel fil »).
 */
export async function canalDe(userId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("chat_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`chat:${userId}`)));
  return `lf-chat-${[...signature.slice(0, 20)].map((o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel (Supabase Realtime, diffusion) vers chaque destinataire. Un échec ne bloque jamais l'envoi du message. */
export async function prevenir(userIds: string[], salonId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle || userIds.length === 0) return;
  try {
    const messages = await Promise.all(userIds.map(async (id) => ({ topic: await canalDe(id), event: "message", payload: { salonId } })));
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, body: JSON.stringify({ messages }) });
    if (!res.ok) console.error("chat (signal):", res.status);
  } catch (e) {
    console.error("chat (signal):", e instanceof Error ? e.message : e);
  }
}

/** L'invitation aux notifications a reçu une réponse : on ne la reposera plus sur aucun appareil. */
export async function noterInviteNotifications(userId: string): Promise<boolean> {
  const maj = await supabaseAdmin.from("profiles").update({ notification_prompt_shown: true }).eq("id", userId);
  if (maj.error) console.error("chat (invitation):", maj.error.message);
  return !maj.error;
}

/**
 * Notification push (application fermée, écran verrouillé) vers les appareils des destinataires, jamais vers l'expéditeur :
 * son prénom en titre, un aperçu court et le lien direct vers le fil. Un échec n'empêche jamais l'envoi du message.
 */
export async function notifierMessage(userIds: string[], salon: { id: string; type: TypeSalon }, message: MessageChat): Promise<void> {
  try {
    const cibles = userIds.filter((id) => id !== message.auteurId);
    const apercu = message.corps.trim() || (message.photos?.length ? `📷 ${message.photos.length} photo${message.photos.length > 1 ? "s" : ""}` : "");
    await envoyerPush(cibles, chargeMessage(salon, message.auteurNom, apercu));
  } catch (e) {
    console.error("chat (push):", e instanceof Error ? e.message : e);
  }
}
