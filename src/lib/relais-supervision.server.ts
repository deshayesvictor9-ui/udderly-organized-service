// Supervision du relais d'astreinte : journal, test à la demande, alerte « Relais non confirmé » au Super-Admin
// (notification push et e-mail Brevo). Tables lues avec le client serveur ; la concession vient toujours du serveur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { envoyerPush } from "./push.server";
import { envoyerParBrevo } from "./rapport-mail.server";
import { emailValide } from "./rapport-mail";
import { alerteRelais, DELAI_ALERTE_DEFAUT_MIN, jourDeGarde, memeTelephone, renvoiDepuis, type AlerteRelais } from "./relais-regles";
import { astreinteDuJour, BaseRelaisAbsente, declencherRelais, lireRelais, releveDe } from "./relais.server";

const base = supabaseAdmin as unknown as SupabaseClient;
const absente = (e: { code?: string } | null) => ["42P01", "PGRST205", "42703", "PGRST204"].includes(e?.code ?? "");

export type LigneJournal = { recuLe: string; origine: "lecture" | "confirmation"; statut: number; telephone: string | null; nom: string | null; attenduTelephone: string | null; attenduNom: string | null; coherent: boolean | null };

/** Les appels les plus récents ; `actif` faux tant que la table n'existe pas. */
export async function lireJournal(concessionId: string, limite = 10): Promise<{ actif: boolean; lignes: LigneJournal[] }> {
  const r = await base.from("on_call_relay_journal").select("recu_le, origine, statut_http, telephone, nom, attendu_telephone, attendu_nom, coherent").eq("concession_id", concessionId).order("recu_le", { ascending: false }).limit(limite);
  if (r.error) {
    if (absente(r.error)) return { actif: false, lignes: [] };
    throw new Error("journal_indisponible");
  }
  type L = { recu_le: string; origine: LigneJournal["origine"]; statut_http: number; telephone: string | null; nom: string | null; attendu_telephone: string | null; attendu_nom: string | null; coherent: boolean | null };
  return { actif: true, lignes: ((r.data ?? []) as L[]).map((l) => ({ recuLe: l.recu_le, origine: l.origine, statut: l.statut_http, telephone: l.telephone, nom: l.nom, attenduTelephone: l.attendu_telephone, attenduNom: l.attendu_nom, coherent: l.coherent })) };
}

/** Réglage et dernière notification ; valeurs par défaut tant que les colonnes n'existent pas. */
export async function lireReglageAlerte(concessionId: string): Promise<{ actif: boolean; delaiMin: number; cle: string | null }> {
  const r = await base.from("on_call_relay").select("alerte_delai_min, alerte_cle").eq("concession_id", concessionId).maybeSingle();
  if (r.error) {
    if (!absente(r.error)) console.error("relais (alerte):", r.error.message);
    return { actif: false, delaiMin: DELAI_ALERTE_DEFAUT_MIN, cle: null };
  }
  const l = r.data as { alerte_delai_min: number; alerte_cle: string | null } | null;
  return { actif: true, delaiMin: l?.alerte_delai_min ?? DELAI_ALERTE_DEFAUT_MIN, cle: l?.alerte_cle ?? null };
}

export async function reglerDelaiAlerte(concessionId: string, delaiMin: number): Promise<void> {
  const r = await base.from("on_call_relay").upsert({ concession_id: concessionId, alerte_delai_min: delaiMin }, { onConflict: "concession_id" });
  if (!r.error) return;
  if (absente(r.error)) throw new BaseRelaisAbsente();
  throw new Error("relais_indisponible");
}

export type EtatSupervision = {
  alerte: AlerteRelais | null;
  attendu: { nom: string; telephone: string };
  confirme: { numero: string | null; nom: string | null; depuis: string | null; derniere: string | null };
  dernierContact: string | null;
  coherent: boolean;
  configure: boolean;
};

export async function superviser(concessionId: string, maintenant: Date = new Date()): Promise<EtatSupervision> {
  const [relais, releve, attendu, reglage, journal] = await Promise.all([lireRelais(concessionId), releveDe(concessionId), astreinteDuJour(concessionId, maintenant), lireReglageAlerte(concessionId), lireJournal(concessionId, 200)]);
  const dernierContact = [journal.lignes[0]?.recuLe, relais.confirmation].filter((d): d is string => Boolean(d)).sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;
  const configure = relais.webhook !== null || relais.confirmation !== null;
  return {
    alerte: alerteRelais({ configure, releve, delaiMin: reglage.delaiMin, attendu, confirme: relais.numero, confirmeLe: relais.confirmation, dernierContact }, maintenant),
    attendu: { nom: attendu.nom, telephone: attendu.telephone },
    confirme: { numero: relais.numero, nom: relais.nom, depuis: renvoiDepuis(journal.lignes, relais.numero) ?? relais.confirmation, derniere: relais.confirmation },
    dernierContact,
    coherent: attendu.telephone !== "" && memeTelephone(relais.numero, attendu.telephone),
    configure,
  };
}

export type ResultatTest = EtatSupervision & { appel: "ok" | "non-configure" | "echec" | "non-lance"; /** Le téléphone a confirmé pendant le test. */ repondu: boolean };

/** « Tester le relais » : appelle le téléphone, attend sa confirmation quelques secondes, puis rend l'état réel. */
export async function testerRelais(concessionId: string, lancer: boolean, attendre: (ms: number) => Promise<void> = (ms) => new Promise((ok) => setTimeout(ok, ms))): Promise<ResultatTest> {
  const debut = Date.now();
  const appel = lancer ? await declencherRelais(concessionId) : "non-lance";
  let repondu = false;
  for (let essai = 0; appel === "ok" && !repondu && essai < 4; essai++) {
    await attendre(2000);
    const c = (await lireRelais(concessionId)).confirmation;
    repondu = c !== null && new Date(c).getTime() >= debut - 1000;
  }
  return { ...(await superviser(concessionId)), appel, repondu };
}

type LigneRelaisSuivi = { concession_id: string };

/** Concessions ouvertes avec un relais réglé. */
async function concessionsSuivies(): Promise<{ id: string; nom: string }[]> {
  const r = await base.from("on_call_relay").select("concession_id").limit(500);
  if (r.error) {
    if (absente(r.error)) return [];
    throw new Error("relais_indisponible");
  }
  const ids = ((r.data ?? []) as LigneRelaisSuivi[]).map((l) => l.concession_id);
  if (ids.length === 0) return [];
  const c = await base.from("concessions").select("*").in("id", ids).eq("is_active", true);
  if (c.error) throw new Error("relais_indisponible");
  return ((c.data ?? []) as { id: string; name: string; statut?: string }[]).filter((x) => x.statut !== "en_attente").map((x) => ({ id: x.id, nom: x.name }));
}

export type AlerteConcession = { concessionId: string; concession: string; alerte: AlerteRelais };

export async function alertesEnCours(maintenant: Date = new Date()): Promise<AlerteConcession[]> {
  const resultats = await Promise.all(
    (await concessionsSuivies()).map(async (c) => {
      const s = await superviser(c.id, maintenant).catch(() => null);
      return s?.alerte ? { concessionId: c.id, concession: c.nom, alerte: s.alerte } : null;
    }),
  );
  return resultats.filter((r): r is AlerteConcession => r !== null);
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Comptes Super-Admin : notification push et e-mail. Chaque canal échoue sans bloquer l'autre. */
async function prevenirSuperAdmins(a: AlerteConcession): Promise<void> {
  const r = await base.from("super_admins").select("user_id");
  if (r.error) throw new Error("super_admins_illisibles");
  const ids = ((r.data ?? []) as { user_id: string }[]).map((l) => l.user_id);
  await envoyerPush(ids, { title: "Alerte relais d'astreinte", body: `${a.concession} — ${a.alerte.message}`.slice(0, 240), url: "/agenda", tag: `relais-${a.concessionId}`, force: true });
  for (const id of ids) {
    const compte = await supabaseAdmin.auth.admin.getUserById(id);
    const email = compte.data.user?.email ?? "";
    if (!emailValide(email)) continue;
    const envoi = await envoyerParBrevo(
      {
        destinataire: email,
        objet: `ALERTE relais d'astreinte - ${a.concession}`.slice(0, 200),
        html: `<p><strong>${echapper(a.concession)}</strong></p><p>${echapper(a.alerte.message)}</p><p>Ouvrez Lait's Track → Agenda → Astreintes, puis « Tester le relais ».</p>`,
      },
      "",
    );
    if (!envoi.ok) console.error("relais (alerte e-mail):", envoi.erreur);
  }
}

/**
 * Passage programmé : prévient le Super-Admin une seule fois par type d'alerte et par jour de garde. L'alerte est
 * réservée en base avant l'envoi, pour qu'un passage relancé n'envoie pas deux fois.
 */
export async function verifierAlertesRelais(maintenant: Date = new Date()): Promise<{ alertes: number; envoyees: number }> {
  const alertes = await alertesEnCours(maintenant);
  let envoyees = 0;
  for (const a of alertes) {
    const reglage = await lireReglageAlerte(a.concessionId);
    if (!reglage.actif) continue;
    const cle = `${a.alerte.type}:${jourDeGarde(maintenant, await releveDe(a.concessionId))}`;
    if (reglage.cle === cle) continue;
    const reserve = await base.from("on_call_relay").update({ alerte_cle: cle, alerte_envoyee_le: maintenant.toISOString() }).eq("concession_id", a.concessionId).select("concession_id");
    if (reserve.error || (reserve.data ?? []).length === 0) continue;
    await prevenirSuperAdmins(a);
    envoyees++;
  }
  return { alertes: alertes.length, envoyees };
}
