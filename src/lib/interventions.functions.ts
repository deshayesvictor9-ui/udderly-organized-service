import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { synchroniserEmprunts } from "./a-redonner.server";
import { completerIntervention, poserDetailsPieces, type ResultatGarantie, rapportDejaEnregistre } from "./interventions.server";
import { modifierRapport } from "./modification.server";
import { envoiDejaTraite, suivreIntervention } from "./stock-camion.server";
import { AUTRE_LIBELLE_MAX, LONGUEUR_MAX_COMPTE_RENDU, LONGUEUR_MAX_REMARQUES, PHOTOS_MAX, ficheIdentique } from "./traite";

export type ResultatModification = { ok: true; /** Faux : les pièces empruntées n'ont pas pu être notées dans « Pièces à redonner ». */ emprunts: boolean; /** Le rapport était saisi dans Codial : il est repassé « À saisir ». */ aResaisir?: boolean; /** L'échéance préventive de la ferme n'a pas pu être recalculée. */ echeanceNonRecalculee?: boolean } | { ok: false; erreur: string };
const HEURE = z.string().regex(/^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/** Pièces empruntées à un collègue (une ligne par référence et par prêteur), notées dans « Pièces à redonner ». */
const emprunts = z.array(z.object({ reference: z.string().trim().min(1).max(200), designation: z.string().trim().max(300), quantite: z.number().int().min(1).max(1000000), preteurId: z.string().uuid() })).max(200);

/** « 100 % à facturer » et dépannage hors robot. */
const facturation = z.object({
  toutFacturer: z.boolean(),
  horsRobot: z.object({ type: z.enum(["HN", "OCC", "Autre"]), precision: z.string().trim().max(100), description: z.string().trim().max(1000), minutes: z.number().int().min(0).max(2880) }).nullable(),
});
const MINUTES_PIECE = z.number().int().min(0).max(2880);

const saisie = z.object({
  id: z.string().uuid(),
  /** Nouveau nom du technicien ; absent : inchangé. */
  technicien: z.string().trim().min(1).max(500).optional(),
  /** Robots de la ferme de l'intervention, le premier en tête ; vide pour « Autre (hors robot) » seul. */
  equipementIds: z.array(z.string().uuid()).max(50),
  /** « Autre (hors robot) » coché (seul, ou en plus des robots). */
  autre: z.boolean(),
  autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["depannage", "preventif", "conseil_performance"]),
  dureeMinutes: z.number().int().min(0).max(2880).nullable(),
  compteRendu: z.string().trim().min(1).max(LONGUEUR_MAX_COMPTE_RENDU),
  /** Réponse « Client présent ? » ; null : question jamais posée sur ce rapport. */
  clientPresent: z.boolean().nullable(),
  remarques: z.string().trim().max(LONGUEUR_MAX_REMARQUES),
  numeroVisite: z.number().int().min(1).max(12).nullable(),
  astreinte: z.boolean(),
  trajetMinutes: z.number().int().min(0).max(2880).optional(),
  heureDebut: HEURE,
  heureFin: HEURE,
  motif: z.string().max(500),
  photos: z.array(z.string().min(1).max(500)).max(PHOTOS_MAX),
  pieces: z
    .array(
      z.object({
        reference: z.string().trim().min(1).max(200),
        designation: z.string().trim().max(300),
        quantite: z.number().int().min(1).max(100000),
        aRecommander: z.boolean(),
        sousGarantie: z.boolean(),
        /** Robot de la pièce ; null : « Autre (hors robot) ». */
        equipementId: z.string().uuid().nullable(),
        garantieAuto: z.boolean(),
        posePrecedente: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        aFacturer: z.boolean().optional(),
        tempsFacturableMinutes: MINUTES_PIECE.optional(),
      }),
    )
    .max(200),
  /** Absent : facturation inchangée (rapport sans facturation) ; null : retirée. */
  facturation: facturation.nullable().optional(),
  /** Emprunts voulus après modification ; null : ne rien toucher (la liste n'avait pas pu être chargée sur l'appareil). */
  emprunts: emprunts.nullable().default(null),
  /** Version du rapport à l'ouverture de l'écran ; null : appareil pas encore mis à jour. */
  revision: z.number().int().min(0).nullable().default(null),
  /** Identifiant de cette ouverture de l'écran : un second essai après une réponse perdue est reconnu. */
  envoiId: z.string().uuid().nullable().default(null),
});
export type SaisieModification = z.input<typeof saisie>;

export type SaisieModificationValidee = z.output<typeof saisie>;

/**
 * Modification d'une intervention, réservée à son auteur (`tech_id`) : compte-rendu, remarques, date, durée, type,
 * astreinte et horaires, photos, pièces. Les droits sont lus avec le client de l'appelant ; jamais pendant la
 * consultation d'une concession cliente. La suppression reste à part (Admin / Super-Admin).
 * Tout est écrit en une seule transaction par `modifier_intervention` (voir `modifierRapport`).
 */
export const modifierIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saisie.parse(d))
  .handler(async ({ data, context }): Promise<ResultatModification> => modifierRapport(context.supabase, context.userId, data));

/**
 * Complète une intervention qui vient d'être créée, parce que la création en base ne porte pas ces champs :
 * - range le compte-rendu d'un préventif (déposé dans `work_done`) dans `problem_description` ;
 * - enregistre toujours la ferme : celle de l'équipement, ou pour « Autre (hors robot) » la ferme demandée, relue
 *   avec le client de l'appelant (donc dans sa concession) ; une ferme déjà enregistrée n'est jamais changée ;
 * - la précision facultative d'une intervention hors robot, et la durée d'un préventif (la création l'ignore) ;
 * - tous les robots cochés (`equipement_ids`), le premier restant `equipement_id` : uniquement des robots de la même
 *   ferme, relus avec le client de l'appelant ; « Autre » coché en plus des robots est gardé dans la précision.
 * Seul l'auteur peut le demander.
 */
export const finaliserIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        fermeId: z.string().uuid().nullable(),
        autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
        dureeMinutes: z.number().int().min(0).max(2880).nullable(),
        equipementIds: z.array(z.string().uuid()).max(50).default([]),
        autre: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => completerIntervention(context.supabase, context.userId, data));

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const doublon = z.object({
  demande: z.string().uuid(),
  fermeId: z.string().uuid(),
  equipementIds: z.array(z.string().uuid()).max(50),
  autre: z.boolean(),
  date: DATE,
  type: z.enum(["depannage", "preventif", "conseil_performance"]),
  compteRendu: z.string().trim().min(1).max(LONGUEUR_MAX_COMPTE_RENDU),
});

export type DoublonIntervention = { id: string; technicien: string };

/**
 * Recherche une fiche identique créée dans les 60 dernières minutes. Lecture seule, avec les droits de l'appelant :
 * la concession est donc toujours celle que la base lui autorise à voir. Une erreur de cette vérification ne bloque pas
 * l'enregistrement ; la création garde ses propres contrôles et son identifiant de renvoi.
 */
export const verifierDoublonIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => doublon.parse(d))
  .handler(async ({ data, context }): Promise<DoublonIntervention | null> => {
    const depuis = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const r = await context.supabase
      .from("interventions")
      .select("id, request_id, tech_name, created_at, ferme_id, equipement_id, equipement_ids, other_equipment_label, date, type, problem_description, work_done")
      .eq("date", data.date)
      .eq("type", data.type)
      .gte("created_at", depuis)
      .order("created_at", { ascending: false })
      .limit(50);
    if (r.error) {
      console.error("verifierDoublonIntervention:", r.error.message);
      return null;
    }
    const trouve = (r.data ?? []).find((i) => ficheIdentique({
      id: i.id,
      requestId: i.request_id,
      fermeId: i.ferme_id,
      equipementId: i.equipement_id,
      equipementIds: i.equipement_ids,
      autreLibelle: i.other_equipment_label,
      date: i.date,
      type: i.type,
      probleme: i.problem_description,
      travaux: i.work_done,
    }, data));
    return trouve ? { id: trouve.id, technicien: trouve.tech_name } : null;
  });
/** Ce que la création en base reçoit, tel que le prépare `argumentsCreation()` (bornes larges : rien de ce qui passait avant n'est refusé). */
const creation = z.object({
  p_request_id: z.string().uuid(),
  p_equipement_id: z.string().uuid().nullable(),
  p_date: DATE,
  p_type: z.enum(["depannage", "preventif"]),
  p_tech_name: z.string().max(500),
  p_duration_minutes: z.number().int().min(0).max(100000),
  p_problem_description: z.string().max(50000),
  p_work_done: z.string().max(50000),
  p_maintenance_remarks: z.string().max(50000),
  p_parts: z.array(z.object({ part_ref: z.string().trim().min(1).max(500), part_name: z.string().max(1000), quantity: z.number().int().min(0).max(1000000), to_reorder: z.boolean() })).max(500),
  p_visit_number: z.number().int().nullable(),
  p_photo_urls: z.array(z.string().max(1000)).max(50),
  p_followup: z.string().max(20000),
  p_is_on_call: z.boolean(),
  p_start_time: z.string().max(8),
  p_end_time: z.string().max(8),
  p_on_call_entries: z.array(z.object({ entry_date: DATE, start_time: z.string().max(8), end_time: z.string().max(8), duration_minutes: z.number().int().min(0).max(100000), period_type: z.string().max(40) })).max(50),
  p_on_call_reason: z.string().max(2000),
});

export type ResultatEnregistrement =
  | { ok: true; id: string; /** Ferme, robots cochés et compte-rendu rangés. */ complete: boolean; /** Robot et garantie posés sur les pièces. */ pieces: ResultatGarantie; /** Pièces empruntées notées dans « Pièces à redonner ». */ emprunts: boolean }
  | { ok: false; erreur: string; /** Le rapport existe déjà avec un autre contenu : son identifiant. */ dejaEnregistre?: string };

/**
 * Enregistre une intervention EN UN SEUL ENVOI depuis le téléphone : création en base (avec le client de l'appelant,
 * donc ses droits et sa concession), puis tout de suite, sur le serveur, la ferme, les robots cochés, le compte-rendu
 * rangé et le détail des pièces. Une coupure réseau ne peut donc plus tomber entre la création et la suite.
 * L'identifiant d'envoi rend l'ensemble rejouable : le même envoi retrouve la même intervention et la complète.
 */
export const enregistrerIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        creation,
        suite: z.object({
          fermeId: z.string().uuid().nullable(),
          autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
          dureeMinutes: z.number().int().min(0).max(100000).nullable(),
          equipementIds: z.array(z.string().uuid()).max(50),
          autre: z.boolean(),
          facturation: facturation.optional(),
        }),
        pieces: z
          .array(
            z.object({
              reference: z.string().trim().min(1).max(500),
              quantite: z.number().int().min(1).max(1000000),
              sousGarantie: z.boolean(),
              equipementId: z.string().uuid().nullable(),
              garantieAuto: z.boolean(),
              posePrecedente: DATE.nullable(),
              aFacturer: z.boolean().optional(),
              tempsFacturableMinutes: MINUTES_PIECE.optional(),
            }),
          )
          .max(500),
        emprunts: emprunts.default([]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatEnregistrement> => {
    // Renvoi d'un envoi déjà enregistré (brouillon rejoué) : le stock camion ne doit pas être débité une seconde fois.
    const dejaTraite = data.creation.p_parts.length > 0 && (await envoiDejaTraite(context.supabase, data.creation.p_request_id));
    // « Autre (hors robot) » : aucun équipement ; la base l'accepte, le type généré ne le sait pas encore.
    const cree = await context.supabase.rpc("creer_intervention_astreinte", { ...data.creation, p_equipement_id: data.creation.p_equipement_id as string, p_visit_number: data.creation.p_visit_number as number });
    if (cree.error || !cree.data) {
      console.error("enregistrerIntervention:", cree.error?.message ?? "aucun identifiant reçu");
      const existant = cree.error?.message.includes("RAPPORT_MODIFIE") ? await rapportDejaEnregistre(context.supabase, context.userId, data.creation.p_request_id, cree.error.details) : null;
      return { ok: false, erreur: cree.error?.message ?? "Aucune donnée reçue", ...(existant ? { dejaEnregistre: existant } : {}) };
    }
    const id = cree.data;
    // La suite se joue de serveur à base : un second essai couvre un incident passager.
    let complete = false;
    for (let essai = 0; essai < 2 && !complete; essai++) {
      try { complete = (await completerIntervention(context.supabase, context.userId, { id, ...data.suite })).ok; }
      catch (e) { if (e instanceof Error && /RAPPORT_MODIFIE/.test(e.message)) return { ok: false, erreur: e.message, dejaEnregistre: id }; }
    }
    // La facturation ne doit jamais se perdre en silence : l'envoi est signalé en échec, le rejouer la repose.
    if (data.suite.facturation && !complete) return { ok: false, erreur: "La facturation n'a pas pu être enregistrée" };
    let pieces: ResultatGarantie = { ok: true };
    if (data.pieces.length > 0) {
      const echec: ResultatGarantie = { ok: false, erreur: "Le robot et la mention « Garantie » n'ont pas pu être enregistrés sur les pièces." };
      for (let essai = 0; essai < 2; essai++) {
        pieces = await poserDetailsPieces(context.supabase, context.userId, { interventionId: id, pieces: data.pieces }).catch(() => echec);
        if (pieces.ok) break;
      }
    }
    // Pièces empruntées à un collègue : notées une fois l'intervention créée ; rejouer l'envoi ne crée pas de doublon.
    const pretsNotes = data.emprunts.length === 0 || (await synchroniserEmprunts(context.supabase, context.userId, id, data.emprunts));
    // Suivi personnel du technicien (« Pièces à recevoir » et stock camion) : en plus du Secrétariat / Codial, jamais à sa place, et sans effet sur le rapport.
    if (data.creation.p_parts.length > 0)
      await suivreIntervention(context.supabase, context.userId, id, {
        pieces: data.creation.p_parts.map((p) => ({ reference: p.part_ref, designation: p.part_name, quantite: p.quantity, aRecommander: p.to_reorder })),
        emprunts: data.emprunts,
        deduire: !dejaTraite,
      });
    return { ok: true, id, complete, pieces, emprunts: pretsNotes };
  });
