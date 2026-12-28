import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ecrireSuiviFerme, type ResultatSuivi } from "./preventifs.server";
import { lireEtatAcces } from "./traite";

export type { ResultatSuivi };

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)), "Date invalide")
  .nullable();
const KIT = z.number().int().min(1).max(12).nullable();

/**
 * Enregistre le suivi préventif d'une ferme (dates, kits 1 à 12, notes) sur la ferme ET sur ses stations de traite.
 * Une clé absente n'est pas touchée. Les écritures passent par les droits de l'appelant : une ferme d'une autre
 * concession est invisible. Le Super-Admin qui consulte une concession cliente est refusé.
 */
export const enregistrerSuiviFerme = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        fermeId: z.string().uuid(),
        dernierEntretien: DATE.optional(),
        prochainEntretien: DATE.optional(),
        dernierKit: KIT.optional(),
        prochainKit: KIT.optional(),
        notesEntretien: z.string().trim().max(2000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatSuivi> => {
    const acces = await context.supabase.rpc("etat_acces");
    const etat = acces.error ? null : lireEtatAcces(acces.data);
    if (!etat || etat.suspendue) return { ok: false, erreur: "Accès impossible pour ce compte." };
    if (etat.inspection) return { ok: false, erreur: "Mode Super-Admin : les préventifs se valident depuis un compte de la concession." };

    const { fermeId, ...suivi } = data;
    return ecrireSuiviFerme(context.supabase, fermeId, suivi as Parameters<typeof ecrireSuiviFerme>[2]);
  });
