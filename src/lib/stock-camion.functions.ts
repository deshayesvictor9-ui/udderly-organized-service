import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire, type AccesAFaire } from "./a-faire.server";
import { ajouterAuCamion, ajusterLigne, annulerReception, canalStock, lireStockCamion, prevenirStock, recevoir, retirerLigne, type ContenuStock } from "./stock-camion.server";

export type EtatStock = ({ etat: "ok"; canal: string; ecriture: boolean } & ContenuStock) | { etat: "indisponible" };
export type ResultatStock = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "« Stock camion » est indisponible pour le moment. Réessayez.";
const LECTURE_SEULE = "Mode Super-Admin : le stock camion se gère depuis votre propre concession.";
const DEJA_TRAITEE = "Cette ligne a déjà été traitée. La liste est à jour.";
const id = z.object({ id: z.string().uuid() });

export const chargerStockCamion = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatStock> => {
    try {
      const acces = await accesAFaire(context.supabase);
      if (!acces) return { etat: "indisponible" };
      const [contenu, canal] = await Promise.all([lireStockCamion(acces, context.userId), canalStock(context.userId)]);
      return { etat: "ok", canal, ecriture: acces.ecriture, ...contenu };
    } catch {
      return { etat: "indisponible" };
    }
  });

/** Toute écriture : le compte connecté sur ses propres lignes, jamais en visite Super-Admin ; ses autres appareils sont prévenus. */
async function ecrire(context: { supabase: Parameters<typeof accesAFaire>[0]; userId: string }, action: (acces: AccesAFaire) => Promise<boolean>): Promise<ResultatStock> {
  try {
    const acces = await accesAFaire(context.supabase);
    if (!acces) return { ok: false, erreur: INDISPONIBLE };
    if (!acces.ecriture) return { ok: false, erreur: LECTURE_SEULE };
    if (!(await action(acces))) return { ok: false, erreur: DEJA_TRAITEE };
    await prevenirStock(context.userId);
    return { ok: true };
  } catch {
    return { ok: false, erreur: INDISPONIBLE };
  }
}

/** Deuxième étape de la réception : « Valider — Mis dans mon camion ». */
export const confirmerReception = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => recevoir(acces, context.userId, data.id)));

export const annulerReceptionPiece = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => annulerReception(acces, context.userId, data.id)));

/** « + Ajouter une pièce » au camion (référence du catalogue ou texte libre). */
export const ajouterPieceCamion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ reference: z.string().trim().max(200), designation: z.string().trim().max(300), quantite: z.number().int().min(1).max(100000) })
      .refine((s) => s.reference !== "" || s.designation !== "", "Pièce manquante")
      .parse(d),
  )
  .handler(({ data, context }) => ecrire(context, (acces) => ajouterAuCamion(acces, context.userId, data)));

/** Boutons − et + : la variation demandée, jamais la quantité finale (deux appareils peuvent ajuster en même temps). */
export const ajusterPieceCamion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), delta: z.number().int().min(-1000).max(1000).refine((n) => n !== 0) }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => ajusterLigne(acces, context.userId, data.id, data.delta)));

export const retirerPieceCamion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => retirerLigne(acces, context.userId, data.id)));
