// Relais téléphonique d'astreinte, côté serveur : état du relais par concession (`on_call_relay`), numéros de
// l'équipe (`profiles.telephone`), et les deux adresses appelées par le téléphone relais (MacroDroid).
// Aucun compte n'a de droit sur `on_call_relay` : tout passe par ici, toujours filtré sur la concession.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { BaseAgendaAbsente, lireAgenda, type ContenuAgenda } from "./agenda.server";
import { memeTelephone, finTransfert, jourFinTransfert, type DureeTransfert, destinataireAppels, jetonValide, jourDeGarde, nettoyerTelephone, nomRelais, reponseDuJour, telephoneValide, TELEPHONE_MAX, transfertActif, webhookValide, type ReponseRelais, type Transfert } from "./relais-regles";

// La table et la colonne sont créées par le propriétaire et ne figurent pas dans les types générés.
const base = supabaseAdmin as unknown as SupabaseClient;

export type EtatRelaisBase = {
  webhook: string | null;
  releve?: string;
  numero: string | null;
  nom: string | null;
  confirmation: string | null;
  /** Transfert d'appel manuel enregistré (peut dater d'un autre jour : voir `transfertActif`). */
  transfert: Transfert | null;
  /** Faux tant que les colonnes du transfert manuel n'existent pas dans la base. */
  transfertPossible: boolean;
};
type LigneRelais = { macrodroid_webhook_url: string | null; relais_dernier_numero: string | null; relais_dernier_nom: string | null; relais_derniere_confirmation: string | null };
type LigneTransfert = { transfert_user_id: string | null; transfert_nom: string | null; transfert_jour: string | null; transfert_par: string | null; transfert_le: string | null };
const COLONNES_RELAIS = "macrodroid_webhook_url, relais_dernier_numero, relais_dernier_nom, relais_derniere_confirmation";
const colonneAbsente = (e: Erreur) => e?.code === "42703" || e?.code === "PGRST204";
type Erreur = { code?: string; message: string } | null;

/** La table ou la colonne n'existe pas encore dans la base (script SQL pas encore lancé). */
export class BaseRelaisAbsente extends Error {}
const absente = (e: Erreur) => e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "42703" || e?.code === "PGRST204";

function verifier(erreur: Erreur, quoi: string): void {
  if (!erreur) return;
  if (absente(erreur)) throw new BaseRelaisAbsente();
  console.error(`relais (${quoi}):`, erreur.message);
  throw new Error("relais_indisponible");
}

export async function lireRelais(concessionId: string): Promise<EtatRelaisBase> {
  const lire = (colonnes: string) => base.from("on_call_relay").select(colonnes).eq("concession_id", concessionId).maybeSingle();
  let lu = await lire(`${COLONNES_RELAIS}, transfert_user_id, transfert_nom, transfert_jour`);
  // Colonnes du transfert manuel pas encore créées : le relais continue de marcher d'après le planning seul.
  const transfertPossible = !colonneAbsente(lu.error);
  if (!transfertPossible) lu = await lire(COLONNES_RELAIS);
  verifier(lu.error, "lecture");
  const l = lu.data as unknown as (LigneRelais & Partial<LigneTransfert>) | null;
  const transfert = l?.transfert_jour && l.transfert_nom ? { userId: l.transfert_user_id ?? null, nom: l.transfert_nom, jour: l.transfert_jour } : null;
  return { webhook: l?.macrodroid_webhook_url?.trim() || null, numero: l?.relais_dernier_numero ?? null, nom: l?.relais_dernier_nom ?? null, confirmation: l?.relais_derniere_confirmation ?? null, transfert, transfertPossible };
}

async function ecrire(concessionId: string, valeurs: Partial<LigneRelais & LigneTransfert>, quoi: string): Promise<void> {
  const ligne = { concession_id: concessionId, ...valeurs, updated_at: new Date().toISOString() };
  verifier((await base.from("on_call_relay").upsert(ligne, { onConflict: "concession_id" })).error, quoi);
}

export async function releveDe(concessionId: string): Promise<string> {
  const r = await base.from("on_call_relay").select("releve_heure").eq("concession_id", concessionId).maybeSingle();
  if (colonneAbsente(r.error)) return "08:00";
  verifier(r.error, "heure de relève");
  return (r.data as { releve_heure: string } | null)?.releve_heure ?? "08:00";
}
export async function reglerReleve(concessionId: string, heure: string): Promise<void> {
  verifier((await base.from("on_call_relay").upsert({ concession_id: concessionId, releve_heure: heure }, { onConflict: "concession_id" })).error, "heure de relève");
}

export const reglerWebhook = (concessionId: string, url: string | null) => ecrire(concessionId, { macrodroid_webhook_url: url }, "réglage du téléphone relais");

/** Numéros de l'équipe ; `colonne` faux tant que `profiles.telephone` n'existe pas. */
export async function telephonesDe(concessionId: string): Promise<{ colonne: boolean; telephones: Record<string, string> }> {
  let lu: { data: { id: string; telephone: string | null; actif?: boolean }[] | null; error: Erreur } = await base.from("profiles").select("id, telephone, actif").eq("concession_id", concessionId);
  if (colonneAbsente(lu.error)) lu = await base.from("profiles").select("id, telephone").eq("concession_id", concessionId);
  if (absente(lu.error)) return { colonne: false, telephones: {} };
  verifier(lu.error, "numéros de l'équipe");
  const telephones: Record<string, string> = {};
  for (const p of (lu.data ?? []) as { id: string; telephone: string | null; actif?: boolean }[]) if (p.telephone && p.actif !== false) telephones[p.id] = p.telephone;
  return { colonne: true, telephones };
}

/** Écrit le numéro d'un membre de cette concession uniquement. false : le membre n'en fait pas partie. */
export async function ecrireTelephone(concessionId: string, membreId: string, telephone: string | null): Promise<boolean> {
  const maj = await base.from("profiles").update({ telephone }).eq("id", membreId).eq("concession_id", concessionId).select("id");
  verifier(maj.error, "numéro d'un membre");
  return (maj.data ?? []).length === 1;
}

/** Transfert d'appel manuel pour aujourd'hui (`cible` null : retour au planning automatique). */
export async function ecrireTransfert(concessionId: string, cible: { userId: string; nom: string } | null, par: string, maintenant: Date = new Date(), duree: DureeTransfert = "prochaine"): Promise<void> {
  const valeurs: LigneTransfert = cible
    ? { transfert_user_id: cible.userId, transfert_nom: cible.nom, transfert_jour: jourFinTransfert(maintenant, await releveDe(concessionId), duree), transfert_par: par, transfert_le: maintenant.toISOString() }
    : { transfert_user_id: null, transfert_nom: null, transfert_jour: null, transfert_par: par, transfert_le: maintenant.toISOString() };
  await ecrire(concessionId, valeurs, "transfert d'appel");
}

/** Planning de la concession ; vide tant que ses tables n'existent pas. */
async function planning(concessionId: string): Promise<ContenuAgenda> {
  try {
    return await lireAgenda({ concessionId, userId: "", ecriture: false, gestion: false });
  } catch (e) {
    if (e instanceof BaseAgendaAbsente) return { membres: [], creneaux: [], surcharges: [] };
    throw e;
  }
}

/** Transfert manuel enregistré ; aucun tant que la table du relais n'existe pas. */
async function transfertDe(concessionId: string): Promise<Transfert | null> {
  try {
    return (await lireRelais(concessionId)).transfert;
  } catch (e) {
    if (e instanceof BaseRelaisAbsente) return null;
    throw e;
  }
}

/** Qui a les appels aujourd'hui (heure de Paris) dans cette concession, et à quel numéro renvoyer : le transfert manuel du jour prime sur le planning. */
export async function astreinteDuJour(concessionId: string, maintenant: Date = new Date()): Promise<ReponseRelais> {
  const date = jourDeGarde(maintenant, await releveDe(concessionId));
  const [agenda, transfert, numeros] = await Promise.all([planning(concessionId), transfertDe(concessionId), telephonesDe(concessionId)]);
  return reponseDuJour(date, agenda.creneaux, agenda.surcharges, transfert, numeros.telephones);
}

export type AppelsDuJour = {
  fin?: string | null;
  fins?: { prochaine: string; demain: string };
  /** Personne qui reçoit les appels maintenant ; null : personne de désigné (« À définir »). */
  personne: { id: string | null; nom: string; court: string; telephone: string } | null;
  /** Vrai : choisi à la main aujourd'hui ; faux : d'après le planning. */
  manuel: boolean;
  /** Ce que donnerait le planning sans transfert manuel. */
  prevu: string | null;
  membres: { id: string; nom: string; telephone?: string }[];
};

/** Pour la carte « Transfert d'appel » : qui a les appels, d'où vient ce choix, et les techniciens proposés. */
export async function appelsDuJour(concessionId: string, relais: EtatRelaisBase, maintenant: Date = new Date()): Promise<AppelsDuJour> {
  const releve = await releveDe(concessionId);
  const date = jourDeGarde(maintenant, releve);
  const [agenda, numeros] = await Promise.all([planning(concessionId), telephonesDe(concessionId)]);
  const { personne, manuel } = destinataireAppels(date, agenda.creneaux, agenda.surcharges, relais.transfert);
  const prevu = destinataireAppels(date, agenda.creneaux, agenda.surcharges, null).personne;
  return {
    fin: manuel && relais.transfert ? finTransfert(relais.transfert.jour, releve) : null,
    fins: { prochaine: finTransfert(jourFinTransfert(maintenant, releve, "prochaine"), releve), demain: finTransfert(jourFinTransfert(maintenant, releve, "demain"), releve) },
    personne: personne ? { id: personne.id, nom: personne.nom, court: nomRelais(personne.nom), telephone: (personne.id && numeros.telephones[personne.id]) || "" } : null,
    manuel,
    prevu: prevu ? nomRelais(prevu.nom) : null,
    membres: agenda.membres.filter((m) => m.terrain).map((m) => ({ id: m.id, nom: m.nom, telephone: numeros.telephones[m.id] ?? "" })),
  };
}

/**
 * Enregistre le transfert d'appel du jour vers un membre de la concession (null : retour au planning).
 * "inconnu" : la personne n'est pas un technicien de cette concession ; "inutile" : rien à annuler.
 */
export async function transfererAppels(concessionId: string, userId: string | null, par: string, duree: DureeTransfert = "prochaine"): Promise<"ok" | "inconnu" | "sans-numero" | "inutile"> {
  if (userId === null) {
    if (!transfertActif(await transfertDe(concessionId), jourDeGarde(new Date(), await releveDe(concessionId)))) return "inutile";
    await ecrireTransfert(concessionId, null, par);
    return "ok";
  }
  const membre = (await planning(concessionId)).membres.find((m) => m.id === userId && m.terrain);
  const numeros = await telephonesDe(concessionId);
  const numero = nettoyerTelephone(numeros.telephones[userId] ?? "");
  if (!membre) return "inconnu";
  if (!numero || !telephoneValide(numero)) return "sans-numero";
  await ecrireTransfert(concessionId, { userId: membre.id, nom: membre.nom }, par, new Date(), duree);
  return "ok";
}

/** Canal temps réel du transfert d'appel, dérivé avec la clé du serveur : impossible à deviner, et sans aucun contenu. */
export async function canalRelais(concessionId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("relais_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`relais:${concessionId}`)));
  return `lf-relais-${Array.from(signature.slice(0, 20), (o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel : le transfert d'appel a changé. Un échec ne bloque jamais l'enregistrement. */
export async function signalerTransfert(concessionId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle) return;
  try {
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, signal: AbortSignal.timeout(4000), body: JSON.stringify({ messages: [{ topic: await canalRelais(concessionId), event: "transfert", payload: {} }] }) });
    if (!res.ok) console.error("relais (signal):", res.status);
  } catch (e) {
    console.error("relais (signal):", e instanceof Error ? e.message : e);
  }
}

/** Demande au téléphone relais de relire qui est d'astreinte. Ne lève jamais d'erreur. */
export async function declencherRelais(concessionId: string): Promise<"ok" | "non-configure" | "echec"> {
  try {
    const { webhook } = await lireRelais(concessionId);
    if (!webhook) return "non-configure";
    // Revérifiée au moment de l'appel, et aucune redirection suivie : pas d'appel vers une autre destination.
    if (!webhookValide(webhook)) {
      console.error("relais (appel du téléphone): adresse refusée");
      return "echec";
    }
    const reponse = await fetch(webhook, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(4000) });
    if (!reponse.ok) console.error("relais (appel du téléphone):", reponse.status);
    return reponse.ok ? "ok" : "echec";
  } catch (e) {
    if (e instanceof BaseRelaisAbsente) return "non-configure";
    console.error("relais (appel du téléphone):", e instanceof Error ? e.message : e);
    return "echec";
  }
}

/** Après un changement du planning : prévient le téléphone relais sans jamais faire échouer l'enregistrement. */
export async function prevenirRelais(concessionId: string): Promise<void> {
  await declencherRelais(concessionId).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Adresses appelées par le téléphone relais
// ---------------------------------------------------------------------------

const UUID = z.string().uuid();
const json = (corps: unknown, status = 200) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

/** Jeton privé propre à une concession ; aucune sélection globale ni partage du jeton maître. */
export async function jetonConcession(concessionId: string): Promise<string> {
  const secret = process.env["ASTREINTE_RELAY_TOKEN"]?.trim();
  if (!secret) throw new Error("relais_indisponible");
  const t = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", t.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, t.encode(`astreinte:${concessionId}`)));
  return Array.from(signature, (v) => v.toString(16).padStart(2, "0")).join("");
}
async function concessionAutorisee(request: Request, url: URL): Promise<string | null> {
  const id = url.searchParams.get("concession_id");
  if (!UUID.safeParse(id).success || !id) return null;
  if (!jetonValide(request.headers.get("x-relay-token") ?? url.searchParams.get("token"), await jetonConcession(id))) return null;
  const r = await supabaseAdmin.from("concessions").select("id").eq("id", id).eq("is_active", true).maybeSingle();
  verifier(r.error, "concession");
  return r.data?.id ?? null;
}

const REFUS = () => json({ ok: false, erreur: "Jeton invalide." }, 401);

export type AppelRelais = { origine: "lecture" | "confirmation"; statut: number; telephone?: string | null; nom?: string | null };

/**
 * Journal des appels du téléphone relais (10 derniers affichés à l'administrateur, 30 jours gardés). Il ne fait jamais
 * échouer l'appel du téléphone, et reste silencieux tant que sa table n'existe pas.
 */
export async function journaliser(concessionId: string, a: AppelRelais, attendu?: ReponseRelais): Promise<void> {
  try {
    const jour = attendu ?? (await astreinteDuJour(concessionId));
    const confirmation = a.origine === "confirmation" && a.statut === 200;
    const ecrit = await base.from("on_call_relay_journal").insert({
      concession_id: concessionId,
      origine: a.origine,
      statut_http: a.statut,
      telephone: a.telephone?.slice(0, TELEPHONE_MAX) || null,
      nom: a.nom?.slice(0, 80) || null,
      attendu_telephone: jour.telephone || null,
      attendu_nom: jour.nom || null,
      coherent: confirmation && jour.telephone ? memeTelephone(a.telephone, jour.telephone) : null,
    });
    if (ecrit.error) {
      if (!absente(ecrit.error)) console.error("relais (journal):", ecrit.error.message);
      return;
    }
    if (a.origine === "confirmation") await base.from("on_call_relay_journal").delete().eq("concession_id", concessionId).lt("recu_le", new Date(Date.now() - 30 * 86_400_000).toISOString());
  } catch (e) {
    console.error("relais (journal):", e instanceof Error ? e.message : e);
  }
}

/** GET /api/astreinte-relais : numéro du technicien d'astreinte aujourd'hui. */
export async function repondreRelais(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let concessionId: string | null = null;
  try {
    concessionId = await concessionAutorisee(request, url);
    if (!concessionId) return REFUS();
    const reponse = await astreinteDuJour(concessionId);
    await journaliser(concessionId, { origine: "lecture", statut: 200 }, reponse);
    return json(reponse);
  } catch (e) {
    console.error("relais (lecture du jour):", e instanceof Error ? e.message : e);
    if (concessionId) await journaliser(concessionId, { origine: "lecture", statut: 503 }, { telephone: "", nom: "", date: "", a_definir: true });
    return json({ ok: false, erreur: "Planning d'astreinte indisponible." }, 503);
  }
}

const confirmation = z.object({ telephone: z.string().max(40).default(""), nom: z.string().trim().max(80).default(""), concession_id: z.string().optional() });

/** POST /api/astreinte-relais-ack : le téléphone relais confirme le renvoi qu'il vient de régler. */
export async function confirmerRelais(request: Request): Promise<Response> {
  const url = new URL(request.url);
  let concessionId: string | null;
  try { concessionId = await concessionAutorisee(request, url); } catch { return json({ ok: false, erreur: "Relais indisponible." }, 503); }
  if (!concessionId) return REFUS();
  let lu: z.infer<typeof confirmation>;
  try {
    lu = confirmation.parse(await request.json());
  } catch {
    await journaliser(concessionId, { origine: "confirmation", statut: 400 });
    return json({ ok: false, erreur: 'Corps attendu : { "telephone": "...", "nom": "..." }' }, 400);
  }
  const telephone = nettoyerTelephone(lu.telephone).slice(0, TELEPHONE_MAX);
  if (!telephoneValide(telephone)) {
    await journaliser(concessionId, { origine: "confirmation", statut: 400, nom: lu.nom });
    return json({ ok: false, erreur: "Numéro de téléphone invalide." }, 400);
  }
  try {
    await ecrire(concessionId, { relais_dernier_numero: telephone || null, relais_dernier_nom: lu.nom || null, relais_derniere_confirmation: new Date().toISOString() }, "confirmation");
    await journaliser(concessionId, { origine: "confirmation", statut: 200, telephone, nom: lu.nom });
    return json({ ok: true });
  } catch (e) {
    console.error("relais (confirmation):", e instanceof Error ? e.message : e);
    await journaliser(concessionId, { origine: "confirmation", statut: 503, telephone, nom: lu.nom });
    return json({ ok: false, erreur: e instanceof BaseRelaisAbsente ? "Relais pas encore activé dans la base." : "Confirmation non enregistrée." }, 503);
  }
}
