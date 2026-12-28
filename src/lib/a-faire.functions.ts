import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accesAFaire, ajouter, canalAFaire, changerCouleur, changerCouleurTechnicien, cocher, effacerCochees, lierFerme, lireListe, modifier, prendre, prevenirAFaire, retirer, type AccesAFaire, type MembreListe } from "./a-faire.server";
import { couleurListeValide, LONGUEUR_MAX_A_FAIRE, type LigneAFaire } from "./traite";

export type EtatAFaire = { etat: "ok"; canal: string; ecriture: boolean; lignes: LigneAFaire[]; equipe: MembreListe[]; maCouleur: string | null } | { etat: "indisponible" };
export type ResultatAFaire = { ok: true } | { ok: false; erreur: string };

const INDISPONIBLE = "La liste de dépannage est indisponible pour le moment. Réessayez.";
const LECTURE_SEULE = "Mode Super-Admin : la liste se modifie depuis un compte de la concession.";

export const chargerAFaire = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatAFaire> => {
    try {
      const acces = await accesAFaire(context.supabase);
      if (!acces) return { etat: "indisponible" };
      const [contenu, canal] = await Promise.all([lireListe(acces, context.userId), canalAFaire(acces.concessionId)]);
      return { etat: "ok", canal, ecriture: acces.ecriture, ...contenu };
    } catch {
      return { etat: "indisponible" };
    }
  });

/** Toute écriture : un compte de la concession, jamais en visite Super-Admin ; les collègues sont prévenus en direct après coup. */
async function ecrire(context: { supabase: Parameters<typeof accesAFaire>[0] }, action: (acces: AccesAFaire) => Promise<boolean | void>, introuvable: string): Promise<ResultatAFaire> {
  try {
    const acces = await accesAFaire(context.supabase);
    if (!acces) return { ok: false, erreur: INDISPONIBLE };
    if (!acces.ecriture) return { ok: false, erreur: LECTURE_SEULE };
    if ((await action(acces)) === false) return { ok: false, erreur: introuvable };
    await prevenirAFaire(acces.concessionId);
    return { ok: true };
  } catch {
    return { ok: false, erreur: INDISPONIBLE };
  }
}

export const ajouterAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ contenu: z.string().trim().min(1).max(LONGUEUR_MAX_A_FAIRE), fermeId: z.string().uuid().nullable().default(null) }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => ajouter(acces, context.userId, data.contenu, data.fermeId), INDISPONIBLE));

export const modifierAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid(), contenu: z.string().trim().min(1).max(LONGUEUR_MAX_A_FAIRE) }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => modifier(acces, data.ligneId, data.contenu), "Ce dépannage a déjà été supprimé par un collègue."));

/** Associe une ferme à une ligne (ou retire le lien) : un simple repère pour le GPS, jamais une intervention. */
export const lierFermeAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid(), fermeId: z.string().uuid().nullable() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => lierFerme(acces, data.ligneId, data.fermeId), "Ce dépannage ou cette ferme n'existe plus. La liste est à jour."));

export const cocherAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid(), fait: z.boolean(), attribuer: z.boolean().default(false) }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => cocher(acces, context.userId, data.ligneId, data.fait, data.attribuer), "Cette ligne a déjà été supprimée par un collègue."));

export const supprimerAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => retirer(acces, data.ligneId), INDISPONIBLE));

export const effacerCocheesAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => ecrire(context, (acces) => effacerCochees(acces, context.userId), INDISPONIBLE));

export const prendreAFaire = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ligneId: z.string().uuid(), pris: z.boolean(), attendu: z.string().uuid().nullable() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (acces) => prendre(acces, context.userId, data.ligneId, data.pris, data.attendu), "Ce dépannage vient d'être modifié par un collègue. La liste est à jour, réessayez."));

/** Couleur personnelle : chacun règle la sienne, même en visite Super-Admin (elle ne touche pas la liste de la concession consultée). */
export const choisirCouleurListe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ couleur: z.string().max(9).nullable().refine((c) => c === null || couleurListeValide(c) !== null, "Couleur inconnue") }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatAFaire> => {
    try {
      await changerCouleur(context.userId, data.couleur === null ? null : couleurListeValide(data.couleur));
      const acces = await accesAFaire(context.supabase);
      if (acces) await prevenirAFaire(acces.concessionId);
      return { ok: true };
    } catch {
      return { ok: false, erreur: "La couleur n'a pas pu être enregistrée. Réessayez." };
    }
  });

/** Réglage Super-Admin : la concession vient du serveur, jamais du navigateur ; le technicien est revérifié côté serveur. */
export const choisirCouleurTechnicien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ technicienId: z.string().uuid(), couleur: z.string().max(9).nullable().refine((c) => c === null || couleurListeValide(c) !== null, "Couleur inconnue") }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatAFaire> => {
    try {
      const superAdmin = await context.supabase.rpc("is_super_admin");
      if (superAdmin.error || superAdmin.data !== true) return { ok: false, erreur: "Réservé au Super-Admin." };
      const acces = await accesAFaire(context.supabase);
      if (!acces) return { ok: false, erreur: "La couleur n'a pas pu être enregistrée. Réessayez." };
      const couleur = data.couleur === null ? null : couleurListeValide(data.couleur);
      if (!(await changerCouleurTechnicien(acces, data.technicienId, couleur))) return { ok: false, erreur: "Technicien introuvable dans cette concession." };
      await prevenirAFaire(acces.concessionId);
      return { ok: true };
    } catch {
      return { ok: false, erreur: "La couleur n'a pas pu être enregistrée. Réessayez." };
    }
  });
