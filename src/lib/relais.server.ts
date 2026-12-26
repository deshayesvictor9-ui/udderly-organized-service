// Relais téléphonique d'astreinte, côté serveur : état du relais par concession (`on_call_relay`), numéros de
// l'équipe (`profiles.telephone`), et les deux adresses appelées par le téléphone relais (MacroDroid).
// Aucun compte n'a de droit sur `on_call_relay` : tout passe par ici, toujours filtré sur la concession.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { lireAgenda } from "./agenda.server";
import { gardeDuJour, jetonValide, jourParis, nettoyerTelephone, reponseRelais, telephoneValide, TELEPHONE_MAX, type ReponseRelais } from "./relais-regles";

// La table et la colonne sont créées par le propriétaire et ne figurent pas dans les types générés.
const base = supabaseAdmin as unknown as SupabaseClient;

export type EtatRelaisBase = { webhook: string | null; numero: string | null; nom: string | null; confirmation: string | null };
type LigneRelais = { macrodroid_webhook_url: string | null; relais_dernier_numero: string | null; relais_dernier_nom: string | null; relais_derniere_confirmation: string | null };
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
  const lu = await base.from("on_call_relay").select("macrodroid_webhook_url, relais_dernier_numero, relais_dernier_nom, relais_derniere_confirmation").eq("concession_id", concessionId).maybeSingle();
  verifier(lu.error, "lecture");
  const l = lu.data as LigneRelais | null;
  return { webhook: l?.macrodroid_webhook_url?.trim() || null, numero: l?.relais_dernier_numero ?? null, nom: l?.relais_dernier_nom ?? null, confirmation: l?.relais_derniere_confirmation ?? null };
}

async function ecrire(concessionId: string, valeurs: Partial<LigneRelais>, quoi: string): Promise<void> {
  const ligne = { concession_id: concessionId, ...valeurs, updated_at: new Date().toISOString() };
  verifier((await base.from("on_call_relay").upsert(ligne, { onConflict: "concession_id" })).error, quoi);
}

export const reglerWebhook = (concessionId: string, url: string | null) => ecrire(concessionId, { macrodroid_webhook_url: url }, "réglage du téléphone relais");

/** Numéros de l'équipe ; `colonne` faux tant que `profiles.telephone` n'existe pas. */
export async function telephonesDe(concessionId: string): Promise<{ colonne: boolean; telephones: Record<string, string> }> {
  const lu = await base.from("profiles").select("id, telephone").eq("concession_id", concessionId);
  if (absente(lu.error)) return { colonne: false, telephones: {} };
  verifier(lu.error, "numéros de l'équipe");
  const telephones: Record<string, string> = {};
  for (const p of (lu.data ?? []) as { id: string; telephone: string | null }[]) if (p.telephone) telephones[p.id] = p.telephone;
  return { colonne: true, telephones };
}

/** Écrit le numéro d'un membre de cette concession uniquement. false : le membre n'en fait pas partie. */
export async function ecrireTelephone(concessionId: string, membreId: string, telephone: string | null): Promise<boolean> {
  const maj = await base.from("profiles").update({ telephone }).eq("id", membreId).eq("concession_id", concessionId).select("id");
  verifier(maj.error, "numéro d'un membre");
  return (maj.data ?? []).length === 1;
}

/** Qui est de garde aujourd'hui (heure de Paris) dans cette concession, et à quel numéro renvoyer. */
export async function astreinteDuJour(concessionId: string, maintenant: Date = new Date()): Promise<ReponseRelais> {
  const date = jourParis(maintenant);
  const agenda = await lireAgenda({ concessionId, userId: "", ecriture: false, gestion: false });
  const personne = gardeDuJour(date, agenda.creneaux, agenda.surcharges);
  const telephones = personne?.id ? (await telephonesDe(concessionId)).telephones : {};
  return reponseRelais(date, personne, personne?.id ? telephones[personne.id] : null);
}

/** Demande au téléphone relais de relire qui est d'astreinte. Ne lève jamais d'erreur. */
export async function declencherRelais(concessionId: string): Promise<"ok" | "non-configure" | "echec"> {
  try {
    const { webhook } = await lireRelais(concessionId);
    if (!webhook) return "non-configure";
    const reponse = await fetch(webhook, { method: "GET", signal: AbortSignal.timeout(4000) });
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

/**
 * Concession visée : celle demandée si elle existe, sinon la seule qui a un téléphone relais réglé, sinon la seule
 * qui a un roulement d'astreinte. null : introuvable ou plusieurs possibles (il faut alors préciser `concession_id`).
 */
async function choisirConcession(demandee: string | null): Promise<string | null> {
  if (demandee) {
    if (!UUID.safeParse(demandee).success) return null;
    const lu = await supabaseAdmin.from("concessions").select("id").eq("id", demandee).eq("is_active", true).maybeSingle();
    verifier(lu.error, "concession");
    return lu.data?.id ?? null;
  }
  const uniques = (lignes: { concession_id: string }[] | null) => [...new Set((lignes ?? []).map((l) => l.concession_id))];
  const relais = await base.from("on_call_relay").select("concession_id").not("macrodroid_webhook_url", "is", null).limit(50);
  if (!absente(relais.error)) verifier(relais.error, "relais réglés");
  const avecRelais = relais.error ? [] : uniques(relais.data as { concession_id: string }[] | null);
  if (avecRelais.length === 1) return avecRelais[0] ?? null;
  if (avecRelais.length > 1) return null;
  const roulements = await base.from("on_call_rotation").select("concession_id").limit(1000);
  verifier(roulements.error, "roulements");
  const avecRoulement = uniques(roulements.data as { concession_id: string }[] | null);
  return avecRoulement.length === 1 ? (avecRoulement[0] ?? null) : null;
}

function autorise(request: Request, url: URL): boolean {
  return jetonValide(request.headers.get("x-relay-token") ?? url.searchParams.get("token"), process.env["ASTREINTE_RELAY_TOKEN"]?.trim());
}

const REFUS = () => json({ ok: false, erreur: "Jeton invalide." }, 401);
const CONCESSION = () => json({ ok: false, erreur: "Concession introuvable : précisez concession_id." }, 400);

/** GET /api/astreinte-relais : numéro du technicien d'astreinte aujourd'hui. */
export async function repondreRelais(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!autorise(request, url)) return REFUS();
  try {
    const concessionId = await choisirConcession(url.searchParams.get("concession_id"));
    return concessionId ? json(await astreinteDuJour(concessionId)) : CONCESSION();
  } catch (e) {
    console.error("relais (lecture du jour):", e instanceof Error ? e.message : e);
    return json({ ok: false, erreur: "Planning d'astreinte indisponible." }, 503);
  }
}

const confirmation = z.object({ telephone: z.string().max(40).default(""), nom: z.string().trim().max(80).default(""), concession_id: z.string().optional() });

/** POST /api/astreinte-relais-ack : le téléphone relais confirme le renvoi qu'il vient de régler. */
export async function confirmerRelais(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!autorise(request, url)) return REFUS();
  let lu: z.infer<typeof confirmation>;
  try {
    lu = confirmation.parse(await request.json());
  } catch {
    return json({ ok: false, erreur: 'Corps attendu : { "telephone": "...", "nom": "..." }' }, 400);
  }
  const telephone = nettoyerTelephone(lu.telephone).slice(0, TELEPHONE_MAX);
  if (!telephoneValide(telephone)) return json({ ok: false, erreur: "Numéro de téléphone invalide." }, 400);
  try {
    const concessionId = await choisirConcession(url.searchParams.get("concession_id") ?? lu.concession_id ?? null);
    if (!concessionId) return CONCESSION();
    await ecrire(concessionId, { relais_dernier_numero: telephone || null, relais_dernier_nom: lu.nom || null, relais_derniere_confirmation: new Date().toISOString() }, "confirmation");
    return json({ ok: true });
  } catch (e) {
    console.error("relais (confirmation):", e instanceof Error ? e.message : e);
    return json({ ok: false, erreur: e instanceof BaseRelaisAbsente ? "Relais pas encore activé dans la base." : "Confirmation non enregistrée." }, 503);
  }
}
