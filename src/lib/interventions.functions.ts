import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { nommerFermeAstreinte } from "./interventions.server";
import { retirerPhotos } from "./suppressions.server";
import { AUTRE_LIBELLE_MAX, avecPresenceClient, lireEtatAcces, PHOTOS_MAX, segmentsAstreinte } from "./traite";

export type ResultatModification = { ok: true } | { ok: false; erreur: string };
const ECHEC = "La modification n'a pas pu être enregistrée. Réessayez.";
const HEURE = z.string().regex(/^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/);

const saisie = z.object({
  id: z.string().uuid(),
  /** Robot de la ferme de l'intervention, ou null pour « Autre (hors robot) ». */
  equipementId: z.string().uuid().nullable(),
  autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["depannage", "preventif"]),
  dureeMinutes: z.number().int().min(0).max(2880).nullable(),
  compteRendu: z.string().trim().min(1).max(10000),
  /** Réponse « Client présent ? » ; null : question jamais posée sur ce rapport. */
  clientPresent: z.boolean().nullable(),
  remarques: z.string().trim().max(5000),
  numeroVisite: z.number().int().min(1).max(12).nullable(),
  astreinte: z.boolean(),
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
      }),
    )
    .max(200),
});
export type SaisieModification = z.infer<typeof saisie>;

const clePiece = (p: { part_ref: string; part_name: string; quantity: number; to_reorder: boolean; under_warranty: boolean }) => JSON.stringify([p.part_ref, p.part_name, p.quantity, p.to_reorder, p.under_warranty]);

/**
 * Modification d'une intervention, réservée à son auteur (`tech_id`) : compte-rendu, remarques, date, durée, type,
 * astreinte et horaires, photos, pièces. Les droits sont lus avec le client de l'appelant ; jamais pendant la
 * consultation d'une concession cliente. La suppression reste à part (Admin / Super-Admin).
 */
export const modifierIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saisie.parse(d))
  .handler(async ({ data, context }): Promise<ResultatModification> => {
    const [lue, acces] = await Promise.all([
      context.supabase.from("interventions").select("id, tech_id, concession_id, equipement_id, ferme_id, date, duration_minutes, is_on_call, start_time, end_time, photo_urls").eq("id", data.id).maybeSingle(),
      context.supabase.rpc("etat_acces"),
    ]);
    if (lue.error || !lue.data) return { ok: false, erreur: "Intervention introuvable dans votre concession." };
    const avant = lue.data;
    if (!avant.tech_id || avant.tech_id !== context.userId) return { ok: false, erreur: "Seul le technicien qui a créé cette intervention peut la modifier." };
    const etat = acces.error ? null : lireEtatAcces(acces.data);
    if (!etat || etat.suspendue || etat.inspection) return { ok: false, erreur: "Modification impossible pendant la consultation d'une concession." };

    const concessionId = avant.concession_id;
    // Équipement : un robot de la MÊME ferme, ou « Autre (hors robot) ». La ferme ne vient jamais du navigateur.
    let fermeId = avant.ferme_id;
    if (!fermeId && avant.equipement_id) fermeId = (await context.supabase.from("equipements").select("ferme_id").eq("id", avant.equipement_id).maybeSingle()).data?.ferme_id ?? null;
    if (data.equipementId && data.equipementId !== avant.equipement_id) {
      const cible = await context.supabase.from("equipements").select("id, ferme_id").eq("id", data.equipementId).maybeSingle();
      if (cible.error || !cible.data || (fermeId && cible.data.ferme_id !== fermeId)) return { ok: false, erreur: "Cet équipement n'appartient pas à la ferme de l'intervention." };
      fermeId = cible.data.ferme_id;
    }
    if (!fermeId) return { ok: false, erreur: "La ferme de cette intervention est introuvable." };
    const anciennesPhotos = avant.photo_urls ?? [];
    // Une photo ajoutée doit se trouver dans le dossier de la concession.
    if (data.photos.some((c) => !anciennesPhotos.includes(c) && (!c.startsWith(`${concessionId}/`) || c.includes("..")))) return { ok: false, erreur: "Photo refusée." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const depannage = data.type === "depannage";
    // La durée est gardée telle qu'envoyée, préventif compris : une correction ne l'efface jamais.
    const duree = data.dureeMinutes;

    // 1. Pièces : les nouvelles lignes sont posées avant de retirer les anciennes, pour ne jamais en perdre.
    const existantes = await supabaseAdmin.from("intervention_parts").select("id, part_ref, part_name, quantity, to_reorder, under_warranty").eq("intervention_id", data.id).eq("concession_id", concessionId);
    if (existantes.error) return { ok: false, erreur: ECHEC };
    const voulues = data.pieces.map((p) => ({ part_ref: p.reference, part_name: p.designation, quantity: p.quantite, to_reorder: p.aRecommander, under_warranty: p.sousGarantie }));
    if (existantes.data.map(clePiece).sort().join("|") !== voulues.map(clePiece).sort().join("|")) {
      const ajout = voulues.length > 0 ? await supabaseAdmin.from("intervention_parts").insert(voulues.map((p) => ({ ...p, intervention_id: data.id, concession_id: concessionId }))).select("id") : null;
      if (ajout?.error) {
        console.error("modifierIntervention (pièces):", ajout.error.message);
        return { ok: false, erreur: ECHEC };
      }
      const anciennes = existantes.data.map((p) => p.id);
      if (anciennes.length > 0) {
        const retrait = await supabaseAdmin.from("intervention_parts").delete().in("id", anciennes).eq("intervention_id", data.id);
        if (retrait.error) {
          console.error("modifierIntervention (pièces):", retrait.error.message);
          const nouvelles = (ajout?.data ?? []).map((p) => p.id);
          if (nouvelles.length > 0) await supabaseAdmin.from("intervention_parts").delete().in("id", nouvelles);
          return { ok: false, erreur: ECHEC };
        }
      }
    }

    // 2. Rapport : un seul compte-rendu, les anciens « travaux » y sont fondus par le formulaire.
    const maj = await supabaseAdmin
      .from("interventions")
      .update({
        equipement_id: data.equipementId,
        ferme_id: fermeId,
        other_equipment_label: data.equipementId ? null : data.autreLibelle || null,
        date: data.date,
        type: data.type,
        duration_minutes: duree,
        problem_description: avecPresenceClient(data.compteRendu, data.clientPresent),
        work_done: "",
        maintenance_remarks: depannage ? "" : data.remarques,
        preventive_visit_number: depannage ? null : data.numeroVisite,
        photo_urls: data.photos,
      })
      .eq("id", data.id)
      .eq("concession_id", concessionId);
    if (maj.error) {
      console.error("modifierIntervention:", maj.error.message);
      return { ok: false, erreur: ECHEC };
    }

    // 3. Astreinte et horaires : les lignes de la feuille d'astreinte ne sont recalculées que si quelque chose les touche.
    const horairesChanges = avant.is_on_call !== data.astreinte || (avant.start_time ?? "") !== data.heureDebut || (avant.end_time ?? "") !== data.heureFin;
    if (horairesChanges || (data.astreinte && (avant.date !== data.date || avant.duration_minutes !== duree))) {
      const lignes = data.astreinte
        ? segmentsAstreinte(data.date, data.heureDebut, data.heureFin, duree).map((s) => ({ entry_date: s.date, start_time: s.debut, end_time: s.fin, duration_minutes: s.minutes, period_type: s.periode }))
        : [];
      const horaires = await supabaseAdmin.rpc("corriger_horaires_intervention", { p_actor: context.userId, p_id: data.id, p_is_on_call: data.astreinte, p_start_time: data.heureDebut, p_end_time: data.heureFin, p_reason: data.motif, p_entries: lignes });
      if (horaires.error) {
        console.error("modifierIntervention (horaires):", horaires.error.message);
        return { ok: false, erreur: "Le rapport est modifié, mais l'astreinte et les horaires n'ont pas pu l'être. Réessayez." };
      }
    }
    if (data.astreinte && !data.equipementId) await nommerFermeAstreinte(supabaseAdmin, data.id, concessionId, fermeId);

    await retirerPhotos(supabaseAdmin, anciennesPhotos.filter((c) => !data.photos.includes(c)), concessionId);
    return { ok: true };
  });

/**
 * Complète une intervention qui vient d'être créée, parce que la création en base ne porte pas ces champs :
 * - range le compte-rendu d'un préventif (déposé dans `work_done`) dans `problem_description` ;
 * - enregistre toujours la ferme : celle de l'équipement, ou pour « Autre (hors robot) » la ferme demandée, relue
 *   avec le client de l'appelant (donc dans sa concession) ; une ferme déjà enregistrée n'est jamais changée ;
 * - la précision facultative d'une intervention hors robot, et la durée d'un préventif (la création l'ignore).
 * Seul l'auteur peut le demander.
 */
export const finaliserIntervention = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({ id: z.string().uuid(), fermeId: z.string().uuid().nullable(), autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX), dureeMinutes: z.number().int().min(0).max(2880).nullable() })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const lue = await context.supabase
      .from("interventions")
      .select("id, tech_id, concession_id, type, equipement_id, ferme_id, other_equipment_label, duration_minutes, is_on_call, problem_description, work_done")
      .eq("id", data.id)
      .maybeSingle();
    if (lue.error || !lue.data || lue.data.tech_id !== context.userId) return { ok: false };
    const i = lue.data;
    const maj: { problem_description?: string; work_done?: string; ferme_id?: string; other_equipment_label?: string; duration_minutes?: number } = {};
    if (i.type === "preventif" && i.problem_description === "" && i.work_done !== "") {
      maj.problem_description = i.work_done;
      maj.work_done = "";
    }
    let fermeId = i.ferme_id;
    if (!fermeId) {
      if (i.equipement_id) fermeId = (await context.supabase.from("equipements").select("ferme_id").eq("id", i.equipement_id).maybeSingle()).data?.ferme_id ?? null;
      else if (data.fermeId) {
        const ferme = await context.supabase.from("fermes").select("id, concession_id").eq("id", data.fermeId).maybeSingle();
        if (ferme.data && ferme.data.concession_id === i.concession_id) fermeId = ferme.data.id;
      }
      if (!fermeId) return { ok: false };
      maj.ferme_id = fermeId;
    }
    if (!i.equipement_id && data.autreLibelle && !i.other_equipment_label) maj.other_equipment_label = data.autreLibelle;
    if (i.type === "preventif" && i.duration_minutes === null && data.dureeMinutes) maj.duration_minutes = data.dureeMinutes;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (Object.keys(maj).length > 0) {
      const ecriture = await supabaseAdmin.from("interventions").update(maj).eq("id", i.id).eq("concession_id", i.concession_id);
      if (ecriture.error) {
        console.error("finaliserIntervention:", ecriture.error.message);
        return { ok: false };
      }
    }
    if (!i.equipement_id && i.is_on_call) await nommerFermeAstreinte(supabaseAdmin, i.id, i.concession_id, fermeId);
    return { ok: true };
  });
