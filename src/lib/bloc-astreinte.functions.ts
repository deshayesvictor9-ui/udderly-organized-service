import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesBloc, ajouter, canalBloc, cocher, lireBloc, lireSession, modifierSession, ouvrir, prevenirBloc, retirer, type AccesBloc } from "./bloc-astreinte.server";
import { LONGUEUR_MAX_LIGNE_BLOC, type ArchiveBloc, type LigneBloc, type SessionBloc } from "./traite";

export type EtatBloc =
  | { etat: "ok"; canal: string; ecriture: boolean; session: SessionBloc | null; lignes: LigneBloc[]; archives: ArchiveBloc[] }
  /** "refuse" : compte hors équipe dépannage ; "indisponible" : la base ne répond pas ou refuse l'accès. */
  | { etat: "refuse" }
  | { etat: "indisponible" };
export type SessionArchivee = { ok: true; session: SessionBloc; lignes: LigneBloc[] } | { ok: false; erreur: string };
export type ResultatBloc = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "Le bloc astreinte est indisponible pour le moment. Réessayez.";
const REFUS = "Le bloc astreinte est réservé à l'équipe dépannage.";
const LECTURE_SEULE = "Mode Super-Admin : le bloc astreinte se modifie depuis un compte de la concession.";
const TITRE = z.string().trim().min(1).max(120);

export const chargerBloc = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatBloc> => {
    try {
      const acces = await accesBloc(context.supabase, context.userId);
      if (!acces) return { etat: "refuse" };
      const [bloc, canal] = await Promise.all([lireBloc(acces.concessionId), canalBloc(acces.concessionId)]);
      return { etat: "ok", canal, ecriture: acces.ecriture, ...bloc };
    } catch {
      return { etat: "indisponible" };
    }
  });

export const chargerSessionBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<SessionArchivee> => {
    try {
      const acces = await accesBloc(context.supabase, context.userId);
      if (!acces) return { ok: false, erreur: REFUS };
      const session = await lireSession(acces.concessionId, data.sessionId);
      return session ? { ok: true, ...session } : { ok: false, erreur: "Cette session est introuvable dans votre concession." };
    } catch {
      return { ok: false, erreur: INDISPONIBLE };
    }
  });

/** Toute écriture : équipe dépannage, jamais en visite Super-Admin ; les collègues sont prévenus en direct après coup. */
async function ecrire(context: { supabase: Parameters<typeof accesBloc>[0]; userId: string }, action: (acces: AccesBloc) => Promise<boolean | void>, introuvable: string): Promise<ResultatBloc> {
  try {
    const acces = await accesBloc(context.supabase, context.userId);
    if (!acces) return { ok: false, erreur: REFUS };
    if (!acces.ecriture) return { ok: false, erreur: LECTURE_SEULE };
    if ((await action(acces)) === false) return { ok: false, erreur: introuvable };
    await prevenirBloc(acces.concessionId);
    return { ok: true };
  } catch {
    return { ok: false, erreur: INDISPONIBLE };
  }
}

export const ouvrirSessionBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ titre: TITRE }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => ouvrir(acces.concessionId, context.userId, data.titre), INDISPONIBLE));

/** Renomme la session, la clôture (`active: false`) ou la rouvre. */
export const modifierSessionBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid(), titre: TITRE.optional(), active: z.boolean().optional() }).parse(d))
  .handler(({ data, context }) =>
    ecrire(
      context,
      (acces) => modifierSession(acces.concessionId, data.sessionId, { ...(data.titre !== undefined ? { title: data.titre } : {}), ...(data.active !== undefined ? { is_active: data.active } : {}) }),
      "Cette session est introuvable dans votre concession.",
    ),
  );

export const ajouterLigneBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sessionId: z.string().uuid(), fermeId: z.string().uuid().nullable(), contenu: z.string().trim().min(1).max(LONGUEUR_MAX_LIGNE_BLOC) }).parse(d))
  .handler(({ data, context }) =>
    ecrire(
      context,
      async (acces) => {
        // Le nom de la ferme est relu avec les droits de l'appelant : une ferme d'une autre concession est invisible.
        const ferme = data.fermeId ? await context.supabase.from("fermes").select("name").eq("id", data.fermeId).maybeSingle() : null;
        if (data.fermeId && !ferme?.data) return false;
        return ajouter(acces.concessionId, context.userId, data.sessionId, ferme?.data?.name ?? "", data.contenu);
      },
      "La ligne n'a pas pu être ajoutée : la session est clôturée ou la ferme est introuvable.",
    ),
  );

export const cocherLigneBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid(), fait: z.boolean() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => cocher(acces.concessionId, context.userId, data.ligneId, data.fait), "Cette ligne n'existe plus ou sa session est clôturée."));

export const supprimerLigneBloc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => retirer(acces.concessionId, data.ligneId), "Cette ligne n'existe plus ou sa session est clôturée."));
