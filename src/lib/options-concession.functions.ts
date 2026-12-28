import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire } from "./a-faire.server";
import { QUOTA_MAX } from "./assistant-regles";
import { enregistrerOptions, optionsDe, type OptionsConcession } from "./options-concession.server";

export type { OptionsConcession };
export type EtatOptions = ({ etat: "ok" } & OptionsConcession) | { etat: "erreur" };
export type ResultatOptions = { ok: true } | { ok: false; erreur: string };

/** Réglages de la concession affichée (celle que le serveur connaît, jamais une valeur du navigateur). */
export const lireOptionsConcession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatOptions> => {
    try {
      const acces = await accesAFaire(context.supabase);
      if (!acces) return { etat: "erreur" };
      return { etat: "ok", ...(await optionsDe(acces.concessionId)) };
    } catch {
      return { etat: "erreur" };
    }
  });

/** Super-Admin seulement, sur la concession qu'il affiche (la sienne ou celle qu'il consulte). */
export const enregistrerOptionsConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ envoiMail: z.boolean(), quotaIa: z.number().int().min(0).max(QUOTA_MAX) }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatOptions> => {
    const superAdmin = await context.supabase.rpc("is_super_admin");
    if (superAdmin.error || superAdmin.data !== true) return { ok: false, erreur: "Réservé au Super-Admin." };
    const acces = await accesAFaire(context.supabase);
    if (!acces || !(await enregistrerOptions(acces.concessionId, data))) return { ok: false, erreur: "Réglage non enregistré. Le script SQL de l'assistant a-t-il été exécuté ?" };
    return { ok: true };
  });
