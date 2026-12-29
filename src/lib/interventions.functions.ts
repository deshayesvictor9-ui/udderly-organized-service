import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { synchroniserEmprunts } from "./a-redonner.server";
import { completerIntervention, invaliderBrouillon, nommerFermeAstreinte, poserDetailsPieces, remettreASaisir, type ResultatGarantie, rapportDejaEnregistre } from "./interventions.server";
import { recalculerPreventifFerme } from "./preventifs.server";
import { envoiDejaTraite, suivreIntervention } from "./stock-camion.server";
import { retirerPhotos } from "./suppressions.server";
import { estConseil, AUTRE_EQUIPEMENT, AUTRE_LIBELLE_MAX, avecPresenceClient, identiteRapportChangee, lignesFeuilleAstreinte, lireEtatAcces, PHOTOS_MAX, robotsDe, separerPresenceClient, texteCompteRendu } from "./traite";

export type ResultatModification = { ok: true; /** Faux : les pièces empruntées n'ont pas pu être notées dans « Pièces à redonner ». */ emprunts: boolean; /** Le rapport était saisi dans Codial : il est repassé « À saisir ». */ aResaisir?: boolean; /** L'échéance préventive de la ferme n'a pas pu être recalculée. */ echeanceNonRecalculee?: boolean } | { ok: false; erreur: string };
const ECHEC = "La modification n'a pas pu être enregistrée. Réessayez.";
const HEURE = z.string().regex(/^$|^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/** Pièces empruntées à un collègue (une ligne par référence et par prêteur), notées dans « Pièces à redonner ». */
const emprunts = z.array(z.object({ reference: z.string().trim().min(1).max(200), designation: z.string().trim().max(300), quantite: z.number().int().min(1).max(1000000), preteurId: z.string().uuid() })).max(200);

const saisie = z.object({
  id: z.string().uuid(),
  /** Robots de la ferme de l'intervention, le premier en tête ; vide pour « Autre (hors robot) » seul. */
  equipementIds: z.array(z.string().uuid()).max(50),
  /** « Autre (hors robot) » coché (seul, ou en plus des robots). */
  autre: z.boolean(),
  autreLibelle: z.string().trim().max(AUTRE_LIBELLE_MAX),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["depannage", "preventif", "conseil_performance"]),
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
        /** Robot de la pièce ; null : « Autre (hors robot) ». */
        equipementId: z.string().uuid().nullable(),
        garantieAuto: z.boolean(),
        posePrecedente: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      }),
    )
    .max(200),
  /** Emprunts voulus après modification ; null : ne rien toucher (la liste n'avait pas pu être chargée sur l'appareil). */
  emprunts: emprunts.nullable().default(null),
});
export type SaisieModification = z.input<typeof saisie>;

const clePiece = (p: { part_ref: string; part_name: string; quantity: number; to_reorder: boolean; under_warranty: boolean; equipement_id: string | null; is_warranty_auto: boolean; warranty_previous_date: string | null }) =>
  JSON.stringify([p.part_ref, p.part_name, p.quantity, p.to_reorder, p.under_warranty, p.equipement_id, p.is_warranty_auto, p.warranty_previous_date]);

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
      context.supabase.from("interventions").select("id, tech_id, concession_id, equipement_id, ferme_id, date, duration_minutes, is_on_call, start_time, end_time, photo_urls, processed_erp, problem_description, work_done, maintenance_remarks, type, equipement_ids, other_equipment_label, preventive_visit_number").eq("id", data.id).maybeSingle(),
      context.supabase.rpc("etat_acces"),
    ]);
    if (lue.error || !lue.data) return { ok: false, erreur: "Intervention introuvable dans votre concession." };
    const avant = lue.data;
    if (!avant.tech_id || avant.tech_id !== context.userId) return { ok: false, erreur: "Seul le technicien qui a créé cette intervention peut la modifier." };
    const etat = acces.error ? null : lireEtatAcces(acces.data);
    if (!etat || etat.suspendue || etat.inspection) return { ok: false, erreur: "Modification impossible pendant la consultation d'une concession." };

    const concessionId = avant.concession_id;
    // Équipements : des robots de la MÊME ferme, et / ou « Autre (hors robot) ». La ferme ne vient jamais du navigateur.
    const ids = [...new Set(data.equipementIds)];
    if (ids.length === 0 && !data.autre) return { ok: false, erreur: "Cochez au moins un robot ou « Autre (hors robot) »." };
    let fermeId = avant.ferme_id;
    if (!fermeId && avant.equipement_id) fermeId = (await context.supabase.from("equipements").select("ferme_id").eq("id", avant.equipement_id).maybeSingle()).data?.ferme_id ?? null;
    if (ids.length > 0) {
      const cibles = await context.supabase.from("equipements").select("id, ferme_id").in("id", ids);
      const fermes = new Set((cibles.data ?? []).map((c) => c.ferme_id));
      if (cibles.error || cibles.data.length !== ids.length || fermes.size !== 1 || (fermeId && !fermes.has(fermeId))) return { ok: false, erreur: "Cet équipement n'appartient pas à la ferme de l'intervention." };
      fermeId = cibles.data[0]?.ferme_id ?? fermeId;
    }
    if (!fermeId) return { ok: false, erreur: "La ferme de cette intervention est introuvable." };
    const premier = ids[0] ?? null;
    const anciennesPhotos = avant.photo_urls ?? [];
    // Une photo ajoutée doit se trouver dans le dossier de la concession.
    if (data.photos.some((c) => !anciennesPhotos.includes(c) && (!c.startsWith(`${concessionId}/`) || c.includes("..")))) return { ok: false, erreur: "Photo refusée." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Un conseil de performance reste un conseil, et un rapport technique ne le devient jamais.
    if (estConseil(avant) !== estConseil(data)) return { ok: false, erreur: "Le type d'un conseil de performance ne se change pas." };
    if (estConseil(data)) {
      // Ni pièces, ni astreinte, ni Codial, ni échéance préventive : seul le conseil lui-même est corrigé.
      const maj = await supabaseAdmin
        .from("interventions")
        .update({ equipement_id: premier, equipement_ids: ids, ferme_id: fermeId, other_equipment_label: data.autre ? data.autreLibelle || (premier ? AUTRE_EQUIPEMENT : null) : null, date: data.date, duration_minutes: data.dureeMinutes, problem_description: data.compteRendu, work_done: "", photo_urls: data.photos })
        .eq("id", data.id)
        .eq("concession_id", concessionId);
      if (maj.error) {
        console.error("modifierIntervention (conseil):", maj.error.message);
        return { ok: false, erreur: ECHEC };
      }
      await retirerPhotos(supabaseAdmin, anciennesPhotos.filter((c) => !data.photos.includes(c)), concessionId);
      return { ok: true, emprunts: true };
    }
    const depannage = data.type === "depannage";
    // La durée est gardée telle qu'envoyée, préventif compris : une correction ne l'efface jamais.
    const duree = data.dureeMinutes;

    await invaliderBrouillon(context.supabase, data.id);
    // 1. Pièces : les nouvelles lignes sont posées avant de retirer les anciennes, pour ne jamais en perdre.
    const existantes = await supabaseAdmin.from("intervention_parts").select("id, part_ref, part_name, quantity, to_reorder, under_warranty, equipement_id, is_warranty_auto, warranty_previous_date").eq("intervention_id", data.id).eq("concession_id", concessionId);
    if (existantes.error) return { ok: false, erreur: ECHEC };
    const voulues = data.pieces.filter(p => p.equipementId === null ? data.autre : ids.includes(p.equipementId)).map((p) => {
      const auto = p.garantieAuto && p.sousGarantie;
      // Une pièce ne peut être rattachée qu'à un robot coché sur cette intervention.
      return { part_ref: p.reference, part_name: p.designation, quantity: p.quantite, to_reorder: p.aRecommander, under_warranty: p.sousGarantie, equipement_id: p.equipementId && ids.includes(p.equipementId) ? p.equipementId : null, is_warranty_auto: auto, warranty_previous_date: auto ? p.posePrecedente : null };
    });
    const piecesChangees = existantes.data.map(clePiece).sort().join("|") !== voulues.map(clePiece).sort().join("|");
    if (piecesChangees) {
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

    // « Autre » coché en plus des robots : la précision (ou le libellé par défaut) en garde la trace.
    const autreEnregistre = data.autre ? data.autreLibelle || (premier ? AUTRE_EQUIPEMENT : null) : null;
    const numeroVisite = depannage || !premier ? null : data.numeroVisite;
    const robotsAvant = robotsDe({ equipementId: avant.equipement_id, equipementIds: avant.equipement_ids ?? [] });

    // 2. Rapport : un seul compte-rendu, les anciens « travaux » y sont fondus par le formulaire.
    const maj = await supabaseAdmin
      .from("interventions")
      .update({
        equipement_id: premier,
        equipement_ids: ids,
        ferme_id: fermeId,
        other_equipment_label: autreEnregistre,
        date: data.date,
        type: data.type,
        duration_minutes: duree,
        problem_description: avecPresenceClient(data.compteRendu, data.clientPresent),
        work_done: "",
        maintenance_remarks: depannage ? "" : data.remarques,
        preventive_visit_number: numeroVisite,
        photo_urls: data.photos,
      })
      .eq("id", data.id)
      .eq("concession_id", concessionId);
    if (maj.error) {
      console.error("modifierIntervention:", maj.error.message);
      return { ok: false, erreur: ECHEC };
    }

    // Déjà saisie dans Codial et modifiée (date, robot, type, astreinte, temps, pièces ou texte) : elle repasse « À saisir » pour que le
    // secrétariat la reprenne. La marque « Modifié après saisie » est facultative : sans sa colonne, seul l'état change.
    const texteAvant = texteCompteRendu({ probleme: separerPresenceClient(avant.problem_description).texte, travaux: separerPresenceClient(avant.work_done).texte });
    const heure = (h: string | null) => (h ?? "").slice(0, 5);
    const contenuChange =
      identiteRapportChangee(
        { date: avant.date, type: avant.type, equipementIds: robotsAvant, autre: avant.other_equipment_label, astreinte: avant.is_on_call },
        { date: data.date, type: data.type, equipementIds: ids, autre: autreEnregistre, astreinte: data.astreinte },
      ) ||
      piecesChangees ||
      texteAvant.trim() !== data.compteRendu.trim() ||
      (depannage ? "" : data.remarques.trim()) !== avant.maintenance_remarks.trim() ||
      (avant.duration_minutes ?? null) !== (duree ?? null) ||
      heure(avant.start_time) !== heure(data.heureDebut) ||
      heure(avant.end_time) !== heure(data.heureFin);
    const aResaisir = avant.processed_erp && contenuChange;
    if (aResaisir) await remettreASaisir(supabaseAdmin, data.id, concessionId);

    // Préventif corrigé : l'échéance de la ferme est relue à partir des préventifs encore en base.
    const echeanceOk = await recalculerPreventifFerme(context.supabase, {
      fermeId,
      robots: [...robotsAvant, ...ids],
      avant: { type: avant.type === "preventif" ? "preventif" : "depannage", date: avant.date, kit: avant.preventive_visit_number },
      apres: { type: data.type, date: data.date, kit: numeroVisite },
    }).catch(() => false);

    // 3. Astreinte et horaires : les lignes de la feuille d'astreinte ne sont recalculées que si quelque chose les touche.
    const horairesChanges = avant.is_on_call !== data.astreinte || (avant.start_time ?? "") !== data.heureDebut || (avant.end_time ?? "") !== data.heureFin;
    if (horairesChanges || (data.astreinte && (avant.date !== data.date || avant.duration_minutes !== duree))) {
      const lignes = data.astreinte ? lignesFeuilleAstreinte(data.date, data.heureDebut, data.heureFin, duree) : [];
      const horaires = await supabaseAdmin.rpc("corriger_horaires_intervention", { p_actor: context.userId, p_id: data.id, p_is_on_call: data.astreinte, p_start_time: data.heureDebut, p_end_time: data.heureFin, p_reason: data.motif, p_entries: lignes });
      if (horaires.error) {
        console.error("modifierIntervention (horaires):", horaires.error.message);
        return { ok: false, erreur: "Le rapport est modifié, mais l'astreinte et les horaires n'ont pas pu l'être. Réessayez." };
      }
    }
    if (data.astreinte && !premier) await nommerFermeAstreinte(supabaseAdmin, data.id, concessionId, fermeId);

    await retirerPhotos(supabaseAdmin, anciennesPhotos.filter((c) => !data.photos.includes(c)), concessionId);
    // Pièces empruntées : les lignes en attente de cette intervention suivent la modification, sans doublon.
    const pretsNotes = data.emprunts === null || (await synchroniserEmprunts(context.supabase, context.userId, data.id, data.emprunts));
    // Suivi personnel « Pièces à recevoir » : une pièce « À commander » ajoutée crée la ligne manquante, sans doublon. Le camion n'est jamais débité ici.
    await suivreIntervention(context.supabase, context.userId, data.id, { pieces: data.pieces.map((p) => ({ reference: p.reference, designation: p.designation, quantite: p.quantite, aRecommander: p.aRecommander })), emprunts: [], deduire: false });
    return { ok: true, emprunts: pretsNotes, ...(aResaisir ? { aResaisir: true } : {}), ...(echeanceOk ? {} : { echeanceNonRecalculee: true }) };
  });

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
