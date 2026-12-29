import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { refusConcession } from "./acces-concession.server";
import { endpointPushAccepte } from "./push-regles";
import { clePubliquePush, enregistrerAbonnement, retirerAbonnement, testerAbonnement } from "./push.server";

export type ResultatPush = { ok: true } | { ok: false; erreur: string };

const endpoint = z.string().min(20).max(2000).refine(endpointPushAccepte);
const cle = z.string().min(8).max(400).regex(/^[A-Za-z0-9_\-+/=]+$/);

/** Clé publique d'abonnement (une clé publique n'est pas un secret). */
export const configPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ cle: string | null; erreur?: string }> => {
    const refus = await refusConcession(context.supabase);
    return refus ? { cle: null, erreur: refus } : { cle: clePubliquePush() };
  });

/** Inscrit cet appareil pour le compte connecté ; la concession est lue sur son profil, jamais reçue du navigateur. */
export const inscrirePush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ endpoint, p256dh: cle, auth: cle, userAgent: z.string().max(400).nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatPush> => {
    try {
      const refus = await refusConcession(context.supabase);
      if (refus) return { ok: false, erreur: refus };
      const profil = await context.supabase.from("profiles").select("concession_id").eq("id", context.userId).maybeSingle();
      if (profil.error || !profil.data?.concession_id) return { ok: false, erreur: "Votre compte n'a pas pu être vérifié. Réessayez." };
      const fait = await enregistrerAbonnement(context.userId, profil.data.concession_id, data);
      return fait ? { ok: true } : { ok: false, erreur: "Cet appareil n'a pas pu être inscrit : la liste des appareils n'est pas encore accessible." };
    } catch {
      return { ok: false, erreur: "Cet appareil n'a pas pu être inscrit. Réessayez." };
    }
  });

/** Retire cet appareil du compte connecté (déconnexion). */
export const desinscrirePush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ endpoint: z.string().min(1).max(2000) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    try {
      return { ok: await retirerAbonnement(context.userId, data.endpoint) };
    } catch {
      return { ok: false };
    }
  });

/** Envoie une vraie notification à cet appareil, qui l'affiche 5 secondes plus tard : le temps de verrouiller l'écran. */
export const testerPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ endpoint }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatPush> => {
    try {
      const refus = await refusConcession(context.supabase);
      if (refus) return { ok: false, erreur: refus };
      const issue = await testerAbonnement(context.userId, data.endpoint, 5000);
      if (issue === "ok") return { ok: true };
      const erreur = {
        "non-configure": "Les clés de notification ne sont pas encore configurées sur le serveur.",
        "non-inscrit": "Cet appareil n'est pas inscrit. Appuyez d'abord sur « Activer / Réinscrire cet appareil ».",
        expire: "L'inscription de cet appareil avait expiré. Appuyez sur « Activer / Réinscrire cet appareil », puis réessayez.",
        echec: "La notification n'a pas pu partir. Réessayez dans un instant.",
      }[issue];
      return { ok: false, erreur };
    } catch {
      return { ok: false, erreur: "La notification n'a pas pu partir. Réessayez dans un instant." };
    }
  });
