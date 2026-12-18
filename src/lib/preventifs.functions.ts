import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lireEtatAcces } from "./traite";

export type ResultatSuivi = { ok: true } | { ok: false; erreur: string };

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

    const valeurs = {
      ...(data.dernierEntretien !== undefined ? { last_maintenance_date: data.dernierEntretien } : {}),
      ...(data.prochainEntretien !== undefined ? { next_maintenance_date: data.prochainEntretien } : {}),
      ...(data.dernierKit !== undefined ? { last_kit_number: data.dernierKit } : {}),
      ...(data.prochainKit !== undefined ? { next_kit_number: data.prochainKit } : {}),
      ...(data.notesEntretien !== undefined ? { maintenance_notes: data.notesEntretien || null } : {}),
    };
    if (Object.keys(valeurs).length === 0) return { ok: true };

    const ferme = await context.supabase.from("fermes").update(valeurs).eq("id", data.fermeId).select("id").maybeSingle();
    if (ferme.error || !ferme.data) {
      if (ferme.error) console.error("enregistrerSuiviFerme:", ferme.error.message);
      return { ok: false, erreur: ferme.error ? "L'échéance de la ferme n'a pas pu être enregistrée. Réessayez." : "Ferme introuvable dans votre concession." };
    }
    // Les robots de la ferme suivent : l'entretien est fait pour toute la ferme en même temps.
    const robots = await context.supabase.from("equipements").update(valeurs).eq("ferme_id", data.fermeId).in("category", ["Station de traite", "Robot de traite"]).select("id");
    if (robots.error) {
      console.error("enregistrerSuiviFerme:", robots.error.message);
      return { ok: false, erreur: "La ferme est à jour, mais pas la fiche de ses robots. Réessayez." };
    }
    return { ok: true };
  });
