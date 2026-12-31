import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { creerConseil, reglerDroitConseil, type ResultatConseil } from "./conseil.server";
import { AUTRE_LIBELLE_MAX, LONGUEUR_MAX_COMPTE_RENDU, PHOTOS_MAX } from "./traite";

const saisie = z.object({
  demande: z.string().uuid(),
  fermeId: z.string().uuid(),
  equipementIds: z.array(z.string().uuid()).max(50),
  autre: z.boolean(),
  autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dureeMinutes: z.number().int().min(0).max(2880).nullable(),
  conseils: z.string().trim().min(1).max(LONGUEUR_MAX_COMPTE_RENDU),
  technicien: z.string().trim().min(1).max(200),
  photos: z.array(z.string().min(1).max(500)).max(PHOTOS_MAX),
});

export const enregistrerConseil = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saisie.parse(d))
  .handler(async ({ data, context }): Promise<ResultatConseil> => {
    try {
      return await creerConseil(context.supabase, context.userId, data);
    } catch (e) {
      console.error("enregistrerConseil:", e instanceof Error ? e.message : e);
      return { ok: false, erreur: "Le conseil n'a pas pu être enregistré. Réessayez." };
    }
  });

/** Onglet / case « Conseil de performance » d'un membre : réservé au Super-Admin. */
export const definirDroitConseil = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ membreId: z.string().uuid(), droit: z.enum(["onglet", "creer"]), actif: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; erreur: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return reglerDroitConseil(context.supabase, supabaseAdmin, data);
  });
