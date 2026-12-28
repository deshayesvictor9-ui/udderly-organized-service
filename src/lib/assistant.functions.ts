import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MODELES_IA, QUESTION_MAX, type MessageIa } from "./assistant-regles";
import { BaseAssistantAbsente, contenuAssistant, messagesConversation, REFUS, repondre, retirerConversation, type ContenuAssistant, type ResultatQuestion } from "./assistant.server";

export type { ContenuAssistant, ResultatQuestion };
export type EtatAssistant = ({ etat: "ok" } & ContenuAssistant) | { etat: "base-absente" } | { etat: "erreur" };
export type ResultatConversation = { ok: true; messages: MessageIa[] } | { ok: false; erreur: string };

const INDISPONIBLE = "L'assistant est indisponible pour le moment. Réessayez.";
const BASE_ABSENTE = "L'assistant n'est pas encore activé : le script SQL doit être exécuté dans Supabase.";
const identifiant = z.object({ id: z.string().uuid() });

export const etatAssistant = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatAssistant> => {
    try {
      const contenu = await contenuAssistant(context.supabase, context.userId);
      return contenu ? { etat: "ok", ...contenu } : { etat: "erreur" };
    } catch (e) {
      return { etat: e instanceof BaseAssistantAbsente ? "base-absente" : "erreur" };
    }
  });

export const lireConversationIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => identifiant.parse(d))
  .handler(async ({ data, context }): Promise<ResultatConversation> => {
    try {
      const messages = await messagesConversation(context.supabase, context.userId, data.id);
      return messages ? { ok: true, messages } : { ok: false, erreur: REFUS };
    } catch (e) {
      return { ok: false, erreur: e instanceof BaseAssistantAbsente ? BASE_ABSENTE : INDISPONIBLE };
    }
  });

export const poserQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ question: z.string().trim().min(2).max(QUESTION_MAX), modele: z.enum(MODELES_IA).nullable(), conversationId: z.string().uuid().nullable() })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatQuestion> => {
    try {
      return await repondre(context.supabase, context.userId, data, process.env["GEMINI_API_KEY"]);
    } catch (e) {
      console.error("assistant:", e instanceof Error ? e.message : e);
      return { ok: false, erreur: e instanceof BaseAssistantAbsente ? BASE_ABSENTE : INDISPONIBLE };
    }
  });

export const supprimerConversationIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => identifiant.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    try {
      return { ok: await retirerConversation(context.supabase, context.userId, data.id) };
    } catch {
      return { ok: false };
    }
  });
