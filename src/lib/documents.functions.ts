import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adresseLien, CATEGORIE_MAX, CLE_MAX, normaliserPrefixe, PREFIXE_MAX, TITRE_MAX, URL_MAX, type LienDocument } from "./documents-regles";
import { accesDocuments, BaseDocumentsAbsente, creerLien, DossierDejaPris, enregistrerPrefixe, lireLiens, prefixeDe, retirerLien, type AccesDocuments } from "./documents.server";
import { causeR2, configurationR2, listerR2, signerR2, type ListeR2 } from "./r2.server";

export type EtatDocuments =
  | ({ etat: "ok" } & ListeR2)
  /** Les variables R2_* ne sont pas renseignées. */
  | { etat: "non-configure" }
  /** Aucun dossier n'est attribué à la concession. */
  | { etat: "sans-dossier" }
  | { etat: "base-absente" }
  | { etat: "erreur"; message: string };
export type ResultatLien = { ok: true; url: string } | { ok: false; erreur: string };
export type EtatLiens = { etat: "ok"; liens: LienDocument[]; gestion: boolean } | { etat: "base-absente" } | { etat: "erreur" };
export type ResultatDocuments = { ok: true } | { ok: false; erreur: string };
export type EtatDossier = { etat: "ok"; prefixe: string | null; /** Réservé au Super-Admin. */ modifiable: boolean } | { etat: "base-absente" } | { etat: "erreur" };

const INDISPONIBLE = "Les documents sont indisponibles pour le moment. Réessayez.";
const BASE_ABSENTE = "Les documents ne sont pas encore activés dans la base.";

/** Arborescence complète du dossier de la concession de l'appelant. */
export const listerDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatDocuments> => {
    try {
      const acces = await accesDocuments(context.supabase, context.userId);
      if (!acces) return { etat: "erreur", message: INDISPONIBLE };
      const config = configurationR2();
      if (!config) return { etat: "non-configure" };
      const prefixe = await prefixeDe(acces.concessionId);
      if (!prefixe) return { etat: "sans-dossier" };
      return { etat: "ok", ...(await listerR2(config, prefixe)) };
    } catch (e) {
      if (e instanceof BaseDocumentsAbsente) return { etat: "base-absente" };
      console.error("liste des documents:", e instanceof Error ? `${e.name}: ${e.message}` : e);
      return { etat: "erreur", message: causeR2(e) };
    }
  });

/** Lien temporaire vers un fichier, seulement s'il est dans le dossier de la concession de l'appelant. */
export const lienDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ cle: z.string().min(1).max(CLE_MAX), telecharger: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatLien> => {
    try {
      const acces = await accesDocuments(context.supabase, context.userId);
      const config = configurationR2();
      const prefixe = acces && config ? await prefixeDe(acces.concessionId) : null;
      if (!config || !prefixe) return { ok: false, erreur: INDISPONIBLE };
      const url = await signerR2(config, prefixe, data.cle, data.telecharger);
      return url ? { ok: true, url } : { ok: false, erreur: "Ce document n'est pas accessible." };
    } catch (e) {
      console.error("lien de document:", e instanceof Error ? `${e.name}: ${e.message}` : e);
      return { ok: false, erreur: INDISPONIBLE };
    }
  });

export const chargerLiensDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatLiens> => {
    try {
      const acces = await accesDocuments(context.supabase, context.userId);
      if (!acces) return { etat: "erreur" };
      return { etat: "ok", liens: await lireLiens(context.supabase), gestion: acces.gestion };
    } catch (e) {
      return { etat: e instanceof BaseDocumentsAbsente ? "base-absente" : "erreur" };
    }
  });

async function ecrire(context: { supabase: Parameters<typeof accesDocuments>[0]; userId: string }, permis: (a: AccesDocuments) => boolean, refus: string, action: (a: AccesDocuments) => Promise<boolean | void>): Promise<ResultatDocuments> {
  try {
    const acces = await accesDocuments(context.supabase, context.userId);
    if (!acces) return { ok: false, erreur: INDISPONIBLE };
    if (!permis(acces) || (await action(acces)) === false) return { ok: false, erreur: refus };
    return { ok: true };
  } catch (e) {
    if (e instanceof DossierDejaPris) return { ok: false, erreur: "Ce dossier recouvre celui d'une autre concession." };
    return { ok: false, erreur: e instanceof BaseDocumentsAbsente ? BASE_ABSENTE : INDISPONIBLE };
  }
}

const RESERVE_ADMIN = "Réservé aux administrateurs de la concession.";

export const ajouterLienDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        titre: z.string().trim().min(1).max(TITRE_MAX),
        categorie: z.string().trim().max(CATEGORIE_MAX),
        url: z.string().max(URL_MAX).transform(adresseLien).pipe(z.string({ error: "L'adresse doit commencer par https://." })),
      })
      .parse(d),
  )
  .handler(({ data, context }) => ecrire(context, (a) => a.gestion, RESERVE_ADMIN, () => creerLien(context.supabase, data)));

export const supprimerLienDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data, context }) => ecrire(context, (a) => a.gestion, RESERVE_ADMIN, () => retirerLien(context.supabase, data.id)));

/** Dossier R2 de la concession, pour les Paramètres : visible des administrateurs. */
export const chargerDossierDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EtatDossier> => {
    try {
      const acces = await accesDocuments(context.supabase, context.userId);
      if (!acces?.admin) return { etat: "erreur" };
      return { etat: "ok", prefixe: await prefixeDe(acces.concessionId), modifiable: acces.superAdmin };
    } catch (e) {
      return { etat: e instanceof BaseDocumentsAbsente ? "base-absente" : "erreur" };
    }
  });

/**
 * Attribue le dossier R2 de la concession affichée. Super-Admin seulement : qui choisit le dossier choisit les
 * fichiers visibles, un administrateur de concession pourrait sinon lire ceux d'une autre.
 */
export const definirDossierDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ dossier: z.string().max(PREFIXE_MAX) })
      .refine((v) => v.dossier.trim() === "" || normaliserPrefixe(v.dossier) !== null, "Nom de dossier invalide.")
      .parse(d),
  )
  .handler(({ data, context }) => ecrire(context, (a) => a.superAdmin, "Réservé au Super-Admin.", (a) => enregistrerPrefixe(a.concessionId, normaliserPrefixe(data.dossier))));
