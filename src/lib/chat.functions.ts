import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesChat, ajouterMessage, canalDe, chargerSalons, destinataires, filDirect, messagesDuSalon, noterInviteNotifications, prevenir, salonAutorise } from "./chat.server";
import { LONGUEUR_MAX_MESSAGE, type MessageChat, type SalonChat } from "./traite";

export type EtatChat = { disponible: true; canal: string; salons: SalonChat[] } | { disponible: false };
export type ResultatFil = { ok: true; messages: MessageChat[] } | { ok: false; erreur: string };
export type ResultatEnvoi = { ok: true; message: MessageChat } | { ok: false; erreur: string };
export type ResultatDirect = { ok: true; salonId: string } | { ok: false; erreur: string };

const INDISPONIBLE = "La messagerie est indisponible pour le moment. Réessayez.";
const REFUS = "Cette conversation n'est pas accessible avec ce compte.";

/** Fils du compte (canal Général, canal Techniciens s'il y a droit, messages directs) et son canal temps réel. */
export const chargerChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ lus: z.record(z.string().uuid(), z.string().max(40)).refine((l) => Object.keys(l).length <= 500) }).parse(d))
  .handler(async ({ data, context }): Promise<EtatChat> => {
    try {
      const acces = await accesChat(context.supabase, context.userId);
      if (!acces) return { disponible: false };
      const [salons, canal] = await Promise.all([chargerSalons(acces, context.userId, data.lus), canalDe(context.userId)]);
      return { disponible: true, canal, salons };
    } catch {
      return { disponible: false };
    }
  });

export const listerMessages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ salonId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatFil> => {
    try {
      const acces = await accesChat(context.supabase, context.userId);
      const salon = acces ? await salonAutorise(acces, context.userId, data.salonId) : null;
      if (!salon) return { ok: false, erreur: REFUS };
      return { ok: true, messages: await messagesDuSalon(salon.id) };
    } catch {
      return { ok: false, erreur: INDISPONIBLE };
    }
  });

export const envoyerMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ salonId: z.string().uuid(), corps: z.string().trim().min(1).max(LONGUEUR_MAX_MESSAGE) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatEnvoi> => {
    try {
      const acces = await accesChat(context.supabase, context.userId);
      const salon = acces ? await salonAutorise(acces, context.userId, data.salonId) : null;
      if (!acces || !salon) return { ok: false, erreur: REFUS };
      const message = await ajouterMessage(acces.concessionId, salon.id, context.userId, data.corps);
      // Le signal part après l'enregistrement ; s'il échoue, le message reste et sera vu au prochain rafraîchissement.
      await prevenir(await destinataires(salon, acces.concessionId, context.userId).catch(() => []), salon.id);
      return { ok: true, message };
    } catch {
      return { ok: false, erreur: "Le message n'a pas pu être envoyé. Réessayez." };
    }
  });

/** Ouvre (ou retrouve) le fil privé avec un membre de la concession visible. */
export const ouvrirDirect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ membreId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatDirect> => {
    try {
      if (data.membreId === context.userId) return { ok: false, erreur: "Choisissez un autre membre que vous-même." };
      const acces = await accesChat(context.supabase, context.userId);
      if (!acces) return { ok: false, erreur: INDISPONIBLE };
      // Lu avec les droits de l'appelant : un compte d'une autre concession est invisible.
      const membre = await context.supabase.from("profiles").select("id, concession_id").eq("id", data.membreId).maybeSingle();
      if (membre.error || !membre.data || membre.data.concession_id !== acces.concessionId) return { ok: false, erreur: "Ce membre ne fait pas partie de votre concession." };
      return { ok: true, salonId: await filDirect(acces.concessionId, context.userId, membre.data.id) };
    } catch {
      return { ok: false, erreur: INDISPONIBLE };
    }
  });

/** Note sur le compte que l'invitation aux notifications a reçu une réponse. */
export const marquerInviteNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean }> => ({ ok: await noterInviteNotifications(context.userId) }));
