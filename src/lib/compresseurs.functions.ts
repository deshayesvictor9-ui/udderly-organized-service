import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { INTERVALLE_COMPRESSEUR_MAX, lireEtatAcces, remplaceDernierCompresseur } from "./traite";

/** `historique: false` : la fiche est à jour, mais la ligne d'historique n'a pas pu être écrite. */
export type ResultatCompresseur = { ok: true; historique?: boolean } | { ok: false; erreur: string };

type Client = SupabaseClient<Database>;
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "Date invalide");
const INTROUVABLE = "Ferme introuvable dans votre concession.";

const BASE = z.object({ secteur: z.string(), dernier: z.string().nullable(), intervalle: z.number(), notes: z.string() }).optional();
const OBSOLETE = "Action annulée : cette fiche a changé depuis votre saisie hors ligne. La correction récente est conservée. Relisez la fiche avant de refaire l’action.";
type Fiche = { sector: string | null; last_compressor_service_date: string | null; compressor_interval_years: number; compressor_service_notes: string | null };
function memeBase(f: Fiche, base: z.infer<typeof BASE>, secteur = false): boolean {
  return !base || (secteur ? (f.sector ?? "") === base.secteur : f.last_compressor_service_date === base.dernier && f.compressor_interval_years === base.intervalle && (f.compressor_service_notes ?? "") === base.notes);
}
/** Filtres atomiques sur les valeurs effectivement lues, y compris les NULL. */
function proteger<T extends { eq: (c: string, v: string | number) => T; is: (c: string, v: null) => T }>(q: T, f: Fiche, secteur = false): T {
  const valeurs = secteur ? { sector: f.sector } : { last_compressor_service_date: f.last_compressor_service_date, compressor_interval_years: f.compressor_interval_years, compressor_service_notes: f.compressor_service_notes };
  for (const [colonne, valeur] of Object.entries(valeurs)) q = valeur === null ? q.is(colonne, null) : q.eq(colonne, valeur);
  return q;
}

/**
 * Qui peut écrire : un technicien ou un admin, jamais le secrétariat ni le Super-Admin qui consulte une concession
 * cliente. Vérifié avec les droits de l'appelant ; renvoie aussi son nom pour l'historique.
 */
async function ecrivain(supabase: Client, userId: string): Promise<{ nom: string } | { refus: string }> {
  const [tech, admin, acces] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "tech" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("etat_acces"),
  ]);
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (!etat || etat.suspendue) return { refus: "Accès impossible pour ce compte." };
  if (etat.inspection) return { refus: "Mode Super-Admin : les fiches se modifient depuis un compte de la concession." };
  if (tech.data !== true && admin.data !== true) return { refus: "Seuls les techniciens et les admins peuvent modifier ces informations." };
  return { nom: etat.nomComplet };
}

/**
 * « Fait » : la date du dernier entretien compresseur de la ferme avance (jamais en arrière), puis une ligne
 * d'historique est ajoutée. Les écritures sur la ferme passent par les droits de l'appelant : une ferme d'une
 * autre concession est invisible. Rejouer la même validation (file d'attente) ne crée pas de doublon.
 */
export const validerCompresseur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fermeId: z.string().uuid(), date: DATE, notes: z.string().trim().max(2000), base: BASE }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatCompresseur> => {
    const qui = await ecrivain(context.supabase, context.userId);
    if ("refus" in qui) return { ok: false, erreur: qui.refus };
    const ferme = await context.supabase.from("fermes").select("id, concession_id, sector, compressor_service_notes, compressor_interval_years, last_compressor_service_date").eq("id", data.fermeId).maybeSingle();
    if (ferme.error || !ferme.data) return { ok: false, erreur: INTROUVABLE };

    if (!memeBase(ferme.data, data.base)) return { ok: false, erreur: OBSOLETE };
    const avance = remplaceDernierCompresseur(ferme.data.last_compressor_service_date, data.date);
    if (avance || data.notes) {
      const requete = context.supabase
        .from("fermes")
        .update({ ...(avance ? { last_compressor_service_date: data.date } : {}), ...(data.notes ? { compressor_service_notes: data.notes } : {}) })
        .eq("id", data.fermeId);
      const maj = await (data.base ? proteger(requete, ferme.data) : requete).select("id").maybeSingle();
      if (maj.error || !maj.data) {
        if (maj.error) console.error("validerCompresseur:", maj.error.message);
        return { ok: false, erreur: data.base && !maj.error ? OBSOLETE : "L’entretien n’a pas pu être enregistré. Réessayez." };
      }
    }

    // Historique : les comptes n'ont pas d'accès direct à cette table, le serveur l'écrit après les vérifications ci-dessus.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const deja = await supabaseAdmin.from("compressor_service_checks").select("id").eq("ferme_id", data.fermeId).eq("service_date", data.date).limit(1);
    if (deja.error) {
      console.error("validerCompresseur (historique):", deja.error.message);
      return { ok: true, historique: false };
    }
    if (deja.data.length > 0) return { ok: true, historique: true };
    const ajout = await supabaseAdmin.from("compressor_service_checks").insert({
      concession_id: ferme.data.concession_id,
      ferme_id: data.fermeId,
      service_date: data.date,
      interval_years: ferme.data.compressor_interval_years,
      tech_name: qui.nom || null,
      notes: data.notes || null,
    });
    if (ajout.error) console.error("validerCompresseur (historique):", ajout.error.message);
    return { ok: true, historique: !ajout.error };
  });

/** Périodicité (en années), notes et correction manuelle de la date du dernier entretien. */
export const reglerCompresseur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fermeId: z.string().uuid(), intervalle: z.number().int().min(1).max(INTERVALLE_COMPRESSEUR_MAX), notes: z.string().trim().max(2000), dernier: DATE.nullable(), base: BASE }).parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatCompresseur> => {
    const qui = await ecrivain(context.supabase, context.userId);
    if ("refus" in qui) return { ok: false, erreur: qui.refus };
    const ferme = await context.supabase.from("fermes").select("sector, compressor_service_notes, compressor_interval_years, last_compressor_service_date").eq("id", data.fermeId).maybeSingle();
    if (ferme.error || !ferme.data) return { ok: false, erreur: INTROUVABLE };
    if (!memeBase(ferme.data, data.base)) return { ok: false, erreur: OBSOLETE };
    const requete = context.supabase
      .from("fermes")
      .update({ compressor_interval_years: data.intervalle, compressor_service_notes: data.notes || null, last_compressor_service_date: data.dernier })
      .eq("id", data.fermeId);
    const maj = await (data.base ? proteger(requete, ferme.data) : requete).select("id").maybeSingle();
    if (maj.error) console.error("reglerCompresseur:", maj.error.message);
    return maj.error ? { ok: false, erreur: "Le réglage n'a pas pu être enregistré. Réessayez." } : maj.data ? { ok: true } : { ok: false, erreur: data.base ? OBSOLETE : INTROUVABLE };
  });

/** Secteur géographique d'une ferme (vide = sans secteur). */
export const reglerSecteur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ fermeId: z.string().uuid(), secteur: z.string().trim().max(60), base: BASE }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatCompresseur> => {
    const qui = await ecrivain(context.supabase, context.userId);
    if ("refus" in qui) return { ok: false, erreur: qui.refus };
    const ferme = await context.supabase.from("fermes").select("sector, compressor_service_notes, compressor_interval_years, last_compressor_service_date").eq("id", data.fermeId).maybeSingle();
    if (ferme.error || !ferme.data) return { ok: false, erreur: INTROUVABLE };
    if (!memeBase(ferme.data, data.base, true)) return { ok: false, erreur: OBSOLETE };
    const requete = context.supabase.from("fermes").update({ sector: data.secteur || null }).eq("id", data.fermeId);
    const maj = await (data.base ? proteger(requete, ferme.data, true) : requete).select("id").maybeSingle();
    if (maj.error) console.error("reglerSecteur:", maj.error.message);
    return maj.error ? { ok: false, erreur: "Le secteur n'a pas pu être enregistré. Réessayez." } : maj.data ? { ok: true } : { ok: false, erreur: data.base ? OBSOLETE : INTROUVABLE };
  });
