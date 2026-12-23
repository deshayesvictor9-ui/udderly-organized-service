import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire, type AccesAFaire } from "./a-faire.server";
import { ajouterManuel, canalARedonner, lireARedonner, prevenirARedonner, redonner, remettreEnAttente, type MembrePret } from "./a-redonner.server";
import type { PieceARedonner } from "./traite";

export type EtatARedonner = { etat: "ok"; canal: string; ecriture: boolean; lignes: PieceARedonner[]; equipe: MembrePret[] } | { etat: "indisponible" };
export type ResultatARedonner = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "« Pièces à redonner » est indisponible pour le moment. Réessayez.";
const LECTURE_SEULE = "Mode Super-Admin : les pièces à redonner se gèrent depuis un compte de la concession.";
const DEJA_TRAITEE = "Cette pièce vient d'être traitée par un collègue. La liste est à jour.";

export const chargerARedonner = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatARedonner> => {
    try {
      const acces = await accesAFaire(context.supabase);
      if (!acces) return { etat: "indisponible" };
      const [contenu, canal] = await Promise.all([lireARedonner(acces), canalARedonner(acces.concessionId)]);
      return { etat: "ok", canal, ecriture: acces.ecriture, ...contenu };
    } catch {
      return { etat: "indisponible" };
    }
  });

/** Toute écriture : un compte de la concession, jamais en visite Super-Admin ; les collègues sont prévenus en direct après coup. */
async function ecrire(context: { supabase: Parameters<typeof accesAFaire>[0] }, action: (acces: AccesAFaire) => Promise<boolean>, refus: string): Promise<ResultatARedonner> {
  try {
    const acces = await accesAFaire(context.supabase);
    if (!acces) return { ok: false, erreur: INDISPONIBLE };
    if (!acces.ecriture) return { ok: false, erreur: LECTURE_SEULE };
    if (!(await action(acces))) return { ok: false, erreur: refus };
    await prevenirARedonner(acces.concessionId);
    return { ok: true };
  } catch {
    return { ok: false, erreur: INDISPONIBLE };
  }
}

/** « + Ajout manuel » : pièce empruntée hors intervention (référence du catalogue ou texte libre). */
export const ajouterPieceARedonner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ reference: z.string().trim().max(200), designation: z.string().trim().max(300), quantite: z.number().int().min(1).max(100000), preteurId: z.string().uuid() })
      .refine((s) => s.reference !== "" || s.designation !== "", "Pièce manquante")
      .parse(d),
  )
  .handler(({ data, context }) => ecrire(context, (acces) => ajouterManuel(acces, context.userId, data), "Ce collègue ne fait pas partie de votre équipe."));

/** Deuxième étape de la restitution : « Valider ». */
export const validerRestitution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => redonner(acces, context.userId, data.id), DEJA_TRAITEE));

export const remettrePieceEnAttente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => remettreEnAttente(acces, data.id), DEJA_TRAITEE));
