// Assistant « IA Dépannage » côté serveur. La concession vient toujours de la base (compte de l'appelant), jamais
// du navigateur ; les conversations sont lues avec ses droits, les recherches sont bornées à sa concession.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { genererReponse, vectoriser, type Tour } from "./assistant-gemini.server";
import {
  anonymiser, anonymiserQuestion, CAS_MAX, CONSIGNE_ASSISTANT, jourParis, messageAvecContexte, PASSAGES_MAX, passagesDuModele, robotDeBase, sourcesCitees, texteRecherche,
  type CasAtelier, type MessageIa, type ModeleIa, type Passage, type PiecePosee, type QuotaIa, type SourcesReponse,
} from "./assistant-regles";
import { prefixeDe } from "./documents.server";
import { optionsDe } from "./options-concession.server";
import { refusConcession } from "./acces-concession.server";
import { estConseil, separerPresenceClient } from "./traite";

type Client = SupabaseClient<Database>;
// Tables créées par le script SQL du propriétaire : absentes des types générés.
const sansTypes = (c: unknown) => c as SupabaseClient;
const base = () => sansTypes(supabaseAdmin);

/** Script SQL pas encore exécuté. */
export class BaseAssistantAbsente extends Error {}

function verifier(erreur: { code?: string; message: string } | null, quoi: string): void {
  if (!erreur) return;
  if (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(erreur.code ?? "")) throw new BaseAssistantAbsente();
  console.error(`assistant (${quoi}):`, erreur.message);
  throw new Error("assistant_indisponible");
}

export const REFUS = "Cette conversation n'est pas accessible avec ce compte.";

export type ConversationIa = { id: string; titre: string; majLe: string };
export type ContenuAssistant = { quota: QuotaIa; conversations: ConversationIa[] };
export type DemandeQuestion = { question: string; modele: ModeleIa | null; conversationId: string | null };
export type ResultatQuestion =
  | { ok: true; conversationId: string; reponse: MessageIa; quota: QuotaIa; /** La réponse n'a pas pu être gardée dans l'historique. */ nonGardee?: boolean }
  | { ok: false; erreur: string; quota?: QuotaIa };

const moteur = { generer: genererReponse, vectoriser };
export type Moteur = typeof moteur;

export async function contenuAssistant(supabase: Client, userId: string): Promise<ContenuAssistant | null> {
  const acces = await accesAFaire(supabase);
  if (!acces) return null;
  const [options, usage, conversations] = await Promise.all([
    optionsDe(acces.concessionId),
    sansTypes(supabase).from("ia_usage").select("questions").eq("user_id", userId).eq("jour", jourParis()).maybeSingle(),
    sansTypes(supabase).from("ia_conversations").select("id, titre, updated_at").eq("user_id", userId).eq("concession_id", acces.concessionId).order("updated_at", { ascending: false }).limit(30),
  ]);
  verifier(usage.error, "quota");
  verifier(conversations.error, "conversations");
  return {
    quota: { utilisees: (usage.data as { questions: number } | null)?.questions ?? 0, limite: options.quotaIa },
    conversations: ((conversations.data ?? []) as { id: string; titre: string; updated_at: string }[]).map((c) => ({ id: c.id, titre: c.titre, majLe: c.updated_at })),
  };
}

/** La conversation n'est rendue que si elle appartient au compte ET à la concession qu'il voit. */
async function maConversation(supabase: Client, userId: string, concessionId: string, id: string): Promise<boolean> {
  const lu = await sansTypes(supabase).from("ia_conversations").select("id").eq("id", id).eq("user_id", userId).eq("concession_id", concessionId).maybeSingle();
  verifier(lu.error, "conversation");
  return Boolean(lu.data);
}

export async function messagesConversation(supabase: Client, userId: string, id: string): Promise<MessageIa[] | null> {
  const acces = await accesAFaire(supabase);
  if (!acces || !(await maConversation(supabase, userId, acces.concessionId, id))) return null;
  const lu = await sansTypes(supabase).from("ia_messages").select("id, role, contenu, sources, created_at").eq("conversation_id", id).order("created_at").limit(200);
  verifier(lu.error, "messages");
  return ((lu.data ?? []) as { id: string; role: MessageIa["role"]; contenu: string; sources: SourcesReponse | null; created_at: string }[]).map((m) => ({ id: m.id, role: m.role, contenu: m.contenu, sources: m.sources, date: m.created_at }));
}

export async function retirerConversation(supabase: Client, userId: string, id: string): Promise<boolean> {
  const retrait = await sansTypes(supabase).from("ia_conversations").delete().eq("id", id).eq("user_id", userId).select("id");
  verifier(retrait.error, "suppression");
  return (retrait.data ?? []).length > 0;
}

/** Source A : les passages des PDF indexés, seulement dans le dossier R2 de la concession. Une panne n'arrête pas la réponse. */
async function passagesPertinents(concessionId: string, recherche: string, modele: ModeleIa | null, cle: string, ia: Moteur): Promise<Passage[]> {
  try {
    const prefixe = await prefixeDe(concessionId);
    if (!prefixe) return [];
    const vecteur = (await ia.vectoriser([recherche], "RETRIEVAL_QUERY", cle))?.[0];
    const lu = await base().rpc("ia_chercher_documents", { p_concession: concessionId, p_prefixe: prefixe, p_question: recherche, p_embedding: vecteur ? JSON.stringify(vecteur) : null, p_limite: PASSAGES_MAX * 3 });
    verifier(lu.error, "recherche dans les documents");
    return passagesDuModele((lu.data ?? []) as Passage[], modele).slice(0, PASSAGES_MAX);
  } catch (e) {
    if (e instanceof BaseAssistantAbsente) throw e;
    console.error("assistant (documents):", e instanceof Error ? e.message : e);
    return [];
  }
}

type LigneCas = { date_intervention: string; type_intervention: string; modele: string | null; generation: string | null; categorie: string | null; probleme: string; travaux: string; remarques: string; pieces: PiecePosee[]; ferme: string | null };

/** Source B : les anciens dépannages les plus proches de TOUTE l'histoire de la concession. */
async function casProches(concessionId: string, recherche: string, modele: ModeleIa | null): Promise<CasAtelier[]> {
  const lu = await base().rpc("ia_chercher_interventions", { p_concession: concessionId, p_question: recherche, p_modele: robotDeBase(modele), p_limite: CAS_MAX });
  verifier(lu.error, "recherche dans les dépannages");
  // Un conseil de performance n'est ni un dépannage ni une panne : il ne sert pas de précédent.
  return ((lu.data ?? []) as LigneCas[]).filter((l) => !estConseil({ type: l.type_intervention })).map((l) => {
    const ferme = l.ferme ?? "";
    return {
      date: l.date_intervention,
      type: l.type_intervention,
      modele: l.modele,
      generation: l.generation,
      categorie: l.categorie,
      probleme: anonymiser(separerPresenceClient(l.probleme ?? "").texte, ferme),
      travaux: anonymiser(separerPresenceClient(l.travaux ?? "").texte, ferme),
      remarques: anonymiser(l.remarques ?? "", ferme),
      pieces: l.pieces ?? [],
      ferme,
    };
  });
}

/** Les noms/coordonnées visibles par l’appelant restent sur le serveur ; aucune sélection hors concession. */
async function anonymiserEchanges(supabase: Client, textes: string[]): Promise<string[]> {
  let anonymes = textes.map(t => anonymiserQuestion(t, []));
  for (let debut = 0; ; debut += 500) {
    const lu = await supabase.from("fermes").select("name, contact, address").order("id").range(debut, debut + 499);
    verifier(lu.error, "anonymisation des fermes");
    const identites = (lu.data ?? []).flatMap(f => [f.name, f.contact ?? "", f.address]);
    anonymes = anonymes.map(t => anonymiserQuestion(t, identites));
    if ((lu.data ?? []).length < 500) break;
  }
  for (let debut = 0; ; debut += 500) {
    const lu = await supabase.from("profiles").select("full_name").order("id").range(debut, debut + 499);
    verifier(lu.error, "anonymisation des noms");
    anonymes = anonymes.map(t => anonymiserQuestion(t, (lu.data ?? []).map(m => m.full_name)));
    if ((lu.data ?? []).length < 500) break;
  }
  return anonymes;
}

export async function repondre(supabase: Client, userId: string, demande: DemandeQuestion, cle: string | undefined, ia: Moteur = moteur): Promise<ResultatQuestion> {
  // Concession en attente : ni recherche, ni quota, ni appel Gemini.
  const refus = await refusConcession(supabase);
  if (refus) return { ok: false, erreur: refus };
  const acces = await accesAFaire(supabase);
  if (!acces) return { ok: false, erreur: "Accès à la concession impossible." };
  const { concessionId } = acces;

  let historique: { role: MessageIa["role"]; contenu: string }[] = [];
  if (demande.conversationId) {
    if (!(await maConversation(supabase, userId, concessionId, demande.conversationId))) return { ok: false, erreur: REFUS };
    const lu = await sansTypes(supabase).from("ia_messages").select("role, contenu").eq("conversation_id", demande.conversationId).order("created_at", { ascending: false }).limit(6);
    verifier(lu.error, "historique");
    historique = ((lu.data ?? []) as typeof historique).reverse();
  }
  if (!cle) return { ok: false, erreur: "La clé Gemini (GEMINI_API_KEY) n'est pas enregistrée dans les secrets du projet." };

  const { quotaIa: limite } = await optionsDe(concessionId);
  const jour = jourParis();
  // La base compte la question de façon indivisible : deux envois simultanés ne dépassent pas la limite.
  const pris = await base().rpc("ia_consommer_question", { p_user: userId, p_jour: jour, p_limite: limite });
  verifier(pris.error, "quota");
  if (typeof pris.data !== "number") return { ok: false, erreur: `Quota du jour atteint (${limite} questions). Il revient demain.`, quota: { utilisees: limite, limite } };
  const utilisees = pris.data;
  const rendre = async () => {
    const r = await base().rpc("ia_rendre_question", { p_user: userId, p_jour: jour });
    if (r.error) console.error("assistant (quota rendu):", r.error.message);
    return { utilisees: utilisees - 1, limite };
  };

  try {
    const anonymes = await anonymiserEchanges(supabase, [demande.question, ...historique.map(m => m.contenu)]);
    const question = anonymes[0] ?? "";
    const historiqueAnonyme = historique.map((m, n) => ({ ...m, contenu: anonymes[n + 1] ?? "" }));
    const precedente = [...historiqueAnonyme].reverse().find((m) => m.role === "question")?.contenu ?? null;
    const recherche = texteRecherche(question, precedente, demande.modele);
    const [passages, cas] = await Promise.all([passagesPertinents(concessionId, recherche, demande.modele, cle, ia), casProches(concessionId, recherche, demande.modele)]);
    const message = messageAvecContexte(question, demande.modele, passages, cas);
    const tours: Tour[] = [...historiqueAnonyme.map((m): Tour => ({ role: m.role === "question" ? "user" : "model", texte: m.contenu.slice(0, 4000) })), { role: "user", texte: message }];
    const sortie = await ia.generer(cle, CONSIGNE_ASSISTANT, tours);
    if (!sortie.ok) return { ok: false, erreur: sortie.erreur, quota: await rendre() };

    const sources = sourcesCitees(sortie.texte, message, passages, cas, sortie.web, sortie.suggestionsGoogle);
    const maintenant = Date.now();
    const reponse: MessageIa = { id: `r-${maintenant}`, role: "reponse", contenu: sortie.texte, sources, date: new Date(maintenant + 1).toISOString() };
    const quota = { utilisees, limite };
    // La réponse est là : un historique qui ne s'écrit pas ne doit pas la faire perdre.
    try {
      let conversationId = demande.conversationId;
      if (!conversationId) {
        const cree = await base().from("ia_conversations").insert({ user_id: userId, concession_id: concessionId, titre: demande.question.replace(/\s+/g, " ").slice(0, 90) }).select("id").single();
        verifier(cree.error, "nouvelle conversation");
        conversationId = (cree.data as { id: string }).id;
      } else {
        await base().from("ia_conversations").update({ updated_at: new Date(maintenant).toISOString() }).eq("id", conversationId).eq("user_id", userId);
      }
      const commun = { conversation_id: conversationId, user_id: userId, concession_id: concessionId };
      const ecrit = await base().from("ia_messages").insert([
        { ...commun, role: "question", contenu: demande.question, sources: null, created_at: new Date(maintenant).toISOString() },
        { ...commun, role: "reponse", contenu: reponse.contenu, sources, created_at: reponse.date },
      ]).select("id, role");
      verifier(ecrit.error, "messages");
      // Identifiant réel de la réponse : nécessaire pour voter tout de suite.
      const idReponse = (ecrit.data as { id: string; role: string }[] | null)?.find((m) => m.role === "reponse")?.id;
      return { ok: true, conversationId, reponse: idReponse ? { ...reponse, id: idReponse } : reponse, quota };
    } catch {
      return { ok: true, conversationId: demande.conversationId ?? "", reponse, quota, nonGardee: true };
    }
  } catch (e) {
    await rendre();
    throw e;
  }
}
