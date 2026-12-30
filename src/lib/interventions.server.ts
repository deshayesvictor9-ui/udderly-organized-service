// Aides serveur des interventions (jamais importées par un composant).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { AUTRE_EQUIPEMENT, libelleHorsRobot, type TypeHorsRobot } from "./traite";

type Client = SupabaseClient<Database>;

/**
 * Intervention hors robot passée en astreinte : la base retrouve le nom de la ferme par l'équipement, absent ici.
 * Les lignes de la feuille d'astreinte restées sans nom reçoivent donc celui de la ferme de l'intervention.
 */
export async function nommerFermeAstreinte(admin: Client, interventionId: string, concessionId: string, fermeId: string): Promise<void> {
  const ferme = await admin.from("fermes").select("name").eq("id", fermeId).eq("concession_id", concessionId).maybeSingle();
  if (ferme.error || !ferme.data) return;
  const maj = await admin.from("on_call_entries").update({ ferme_name: ferme.data.name }).eq("intervention_id", interventionId).eq("concession_id", concessionId).eq("ferme_name", "");
  if (maj.error) console.error("nommerFermeAstreinte:", maj.error.message);
}

/**
 * Rapport retrouvé par un renvoi dont le contenu diffère : son identifiant, donné par la base dans le détail de
 * l'erreur, sinon relu par l'identifiant d'envoi (script pas encore mis à jour) avec les droits de l'appelant.
 */
export async function rapportDejaEnregistre(supabase: Client, userId: string, demande: string, details?: string | null): Promise<string | null> {
  try {
    const lu = JSON.parse(details ?? "") as { id?: unknown };
    if (typeof lu.id === "string" && lu.id) return lu.id;
  } catch {
    // Pas de détail exploitable : relecture ci-dessous.
  }
  const r = await supabase.from("interventions").select("id").eq("request_id", demande).eq("tech_id", userId).maybeSingle();
  return r.error ? null : (r.data?.id ?? null);
}

/** Facturation au niveau de l'intervention ; absente : colonnes pas encore créées, ou rapport sans facturation. */
export type FacturationServeur = { toutFacturer: boolean; horsRobot: { type: string; precision: string; description: string; minutes: number } | null };

export type SaisieFinalisation = { id: string; fermeId: string | null; autreLibelle: string; dureeMinutes: number | null; equipementIds: string[]; autre: boolean; facturation?: FacturationServeur | undefined };

/** Colonnes de facturation de `interventions` (voir `.lovable/sql/facturation.sql`). */
export function colonnesFacturation(f: FacturationServeur) {
  const h = f.horsRobot;
  return {
    is_full_billable: f.toutFacturer,
    non_robot_type: h ? libelleHorsRobot({ type: h.type as TypeHorsRobot, precision: h.precision }) : null,
    non_robot_description: h?.description || null,
    non_robot_labor_minutes: h?.minutes ?? 0,
  };
}

/**
 * Complète une intervention qui vient d'être créée (voir `finaliserIntervention`) : compte-rendu d'un préventif rangé,
 * ferme, précision « hors robot », durée d'un préventif, robots cochés. `supabase` est le client de l'appelant ;
 * seul l'auteur est accepté. Peut être rejouée sans risque.
 */
export async function completerIntervention(supabase: Client, userId: string, data: SaisieFinalisation): Promise<{ ok: boolean }> {
  const lue = await supabase
    .from("interventions")
    .select("id, tech_id, concession_id, type, equipement_id, equipement_ids, ferme_id, other_equipment_label, duration_minutes, is_on_call, problem_description, work_done")
    .eq("id", data.id)
    .maybeSingle();
  if (lue.error || !lue.data || lue.data.tech_id !== userId) return { ok: false };
  const i = lue.data;
  const revision = await revisionBrouillon(supabase, i.id);
  const maj: { problem_description?: string; work_done?: string; ferme_id?: string; other_equipment_label?: string; duration_minutes?: number; equipement_ids?: string[] } = {};
  if (i.type === "preventif" && i.problem_description === "" && i.work_done !== "") {
    maj.problem_description = i.work_done;
    maj.work_done = "";
  }
  let fermeId = i.ferme_id;
  if (!fermeId) {
    if (i.equipement_id) fermeId = (await supabase.from("equipements").select("ferme_id").eq("id", i.equipement_id).maybeSingle()).data?.ferme_id ?? null;
    else if (data.fermeId) {
      const ferme = await supabase.from("fermes").select("id, concession_id").eq("id", data.fermeId).maybeSingle();
      if (ferme.data && ferme.data.concession_id === i.concession_id) fermeId = ferme.data.id;
    }
    if (!fermeId) return { ok: false };
    maj.ferme_id = fermeId;
  }
  // Précision « hors robot » changée depuis le premier envoi : elle ne doit pas être abandonnée en silence.
  if (i.other_equipment_label && i.other_equipment_label !== (data.autreLibelle || (data.autre ? AUTRE_EQUIPEMENT : "")))
    throw new Error("RAPPORT_MODIFIE : la précision « hors robot » a changé. Rechargez le rapport ; votre brouillon est conservé.");
  if (!i.equipement_id && data.autreLibelle && !i.other_equipment_label) maj.other_equipment_label = data.autreLibelle;
  if (i.equipement_id) {
    // Robots cochés en plus du premier : seulement ceux de la même ferme, visibles par l'appelant.
    const autres = [...new Set(data.equipementIds)].filter((id) => id !== i.equipement_id);
    const lus = autres.length > 0 ? await supabase.from("equipements").select("id, ferme_id").in("id", autres) : null;
    if (lus?.error) return { ok: false };
    const valides = new Set((lus?.data ?? []).filter((e) => e.ferme_id === fermeId).map((e) => e.id));
    if (autres.some((id) => !valides.has(id))) return { ok: false };
    const voulus = [i.equipement_id, ...autres];
    if (JSON.stringify(i.equipement_ids ?? []) !== JSON.stringify(voulus)) {
      if ((i.equipement_ids ?? []).some(id => id !== i.equipement_id)) throw new Error("RAPPORT_MODIFIE : les robots de ce rapport ont changé. Rechargez le rapport ; votre brouillon est conservé.");
      maj.equipement_ids = voulus;
    }
    if (data.autre && !i.other_equipment_label) maj.other_equipment_label = data.autreLibelle || AUTRE_EQUIPEMENT;
  }
  if (i.type === "preventif" && i.duration_minutes === null && data.dureeMinutes) maj.duration_minutes = data.dureeMinutes;
  if (data.facturation) Object.assign(maj, colonnesFacturation(data.facturation));

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (Object.keys(maj).length > 0) {
    let requete = (supabaseAdmin as unknown as SupabaseClient).from("interventions").update(maj).eq("id", i.id).eq("concession_id", i.concession_id);
    if (revision !== null) requete = requete.eq("revision_brouillon", revision);
    const ecriture = await requete.select("id");
    if (!ecriture.error && ecriture.data?.length !== 1) throw new Error("RAPPORT_MODIFIE : rechargez ce rapport ; votre brouillon est conservé.");
    if (ecriture.error) {
      console.error("finaliserIntervention:", ecriture.error.message);
      return { ok: false };
    }
  }
  if (!i.equipement_id && i.is_on_call) await nommerFermeAstreinte(supabaseAdmin, i.id, i.concession_id, fermeId);
  return { ok: true };
}

export type ResultatGarantie = { ok: true } | { ok: false; erreur: string };
export type DetailPiece = { reference: string; quantite: number; sousGarantie: boolean; equipementId: string | null; garantieAuto: boolean; posePrecedente: string | null; aFacturer?: boolean | undefined; tempsFacturableMinutes?: number | undefined };

/**
 * Pose sur les pièces d'une intervention le robot, « Garantie (à conserver) » et la garantie « pièce de moins d'un an »
 * (voir `marquerPiecesGarantie`). `supabase` est le client de l'appelant : auteur ou admin. Peut être rejouée sans risque.
 */
export async function poserDetailsPieces(supabase: Client, userId: string, data: { interventionId: string; pieces: DetailPiece[] }): Promise<ResultatGarantie> {
  // Lectures avec les droits de l'appelant : une intervention d'une autre concession est invisible.
  const intervention = await supabase.from("interventions").select("id,tech_id,equipement_id,equipement_ids").eq("id", data.interventionId).maybeSingle();
  if (intervention.error || !intervention.data) return { ok: false, erreur: "Intervention introuvable." };
  if (intervention.data.tech_id !== userId) {
    const admin = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (admin.error || admin.data !== true) return { ok: false, erreur: "Seul l'auteur de l'intervention peut marquer ses pièces sous garantie." };
  }
  const lignes = await supabase.from("intervention_parts").select("id,part_ref,quantity").eq("intervention_id", data.interventionId);
  if (lignes.error) return { ok: false, erreur: "Les pièces de l'intervention n'ont pas pu être lues." };

  // Une pièce ne peut être rattachée qu'à un robot de cette intervention.
  const robots = new Set([...(intervention.data.equipement_id ? [intervention.data.equipement_id] : []), ...(intervention.data.equipement_ids ?? [])]);
  // Chaque pièce est rapprochée d'une ligne enregistrée (même référence, même quantité), une seule fois ;
  // les lignes qui reçoivent les mêmes valeurs sont écrites ensemble.
  const libres = [...lignes.data];
  type Facture = { is_billable: boolean; billable_labor_minutes: number } | null;
  const lots = new Map<string, { valeurs: { under_warranty: boolean; equipement_id: string | null; is_warranty_auto: boolean; warranty_previous_date: string | null }; facture: Facture; ids: string[] }>();
  for (const p of data.pieces) {
    const rang = libres.findIndex((l) => l.part_ref === p.reference && l.quantity === p.quantite);
    const trouvee = rang >= 0 ? libres.splice(rang, 1)[0] : undefined;
    if (!trouvee) continue;
    const auto = p.garantieAuto && p.sousGarantie;
    const valeurs = {
      under_warranty: p.sousGarantie,
      equipement_id: p.equipementId && robots.has(p.equipementId) ? p.equipementId : null,
      is_warranty_auto: auto,
      warranty_previous_date: auto ? p.posePrecedente : null,
    };
    const facture: Facture = p.aFacturer === undefined ? null : { is_billable: p.aFacturer, billable_labor_minutes: p.aFacturer ? (p.tempsFacturableMinutes ?? 0) : 0 };
    const cle = JSON.stringify([valeurs, facture]);
    const lot = lots.get(cle) ?? { valeurs, facture, ids: [] };
    lot.ids.push(trouvee.id);
    lots.set(cle, lot);
  }
  if (lots.size === 0) return { ok: true };
  const atomique = await (supabase as unknown as SupabaseClient).rpc("appliquer_details_pieces_creation", { p_id: data.interventionId, p_lots: [...lots.values()].map(({ valeurs, ids }) => ({ valeurs, ids })) });
  if (!atomique.error) return poserFacturationPieces(data.interventionId, [...lots.values()]);
  if (atomique.error.code !== "PGRST202") return { ok: false, erreur: atomique.error.message.includes("RAPPORT_MODIFIE") ? "RAPPORT_MODIFIE : rechargez le rapport ; votre brouillon est conservé." : "Les détails des pièces n'ont pas pu être enregistrés." };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const lot of lots.values()) {
    const maj = await supabaseAdmin.from("intervention_parts").update(lot.valeurs).in("id", lot.ids).eq("intervention_id", data.interventionId);
    if (maj.error) {
      console.error("marquerPiecesGarantie:", maj.error.message);
      return { ok: false, erreur: "Le robot et la mention « Garantie » n'ont pas pu être enregistrés sur les pièces." };
    }
  }
  return poserFacturationPieces(data.interventionId, [...lots.values()]);
}

/** « À facturer » et main-d'œuvre de chaque pièce, après les autres détails (l'appelant a déjà été vérifié). Rejouable. */
async function poserFacturationPieces(interventionId: string, lots: { facture: { is_billable: boolean; billable_labor_minutes: number } | null; ids: string[] }[]): Promise<ResultatGarantie> {
  const avec = lots.filter((l) => l.facture);
  if (avec.length === 0) return { ok: true };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  for (const lot of avec) {
    const maj = await (supabaseAdmin as unknown as SupabaseClient).from("intervention_parts").update(lot.facture!).in("id", lot.ids).eq("intervention_id", interventionId);
    if (maj.error) {
      console.error("poserFacturationPieces:", maj.error.message);
      return { ok: false, erreur: "La facturation des pièces n'a pas pu être enregistrée." };
    }
  }
  return { ok: true };
}

/** Rapport déjà saisi dans Codial puis modifié : « À saisir » de nouveau, avec la marque « Modifié après saisie » si la base l'a. */
export async function remettreASaisir(admin: SupabaseClient<Database>, id: string, concessionId: string): Promise<void> {
  const cible = () => admin.from("interventions");
  const marque = await cible().update({ processed_erp: false, modified_after_erp: true } as never).eq("id", id).eq("concession_id", concessionId);
  if (marque.error) {
    const simple = await cible().update({ processed_erp: false }).eq("id", id).eq("concession_id", concessionId);
    if (simple.error) console.error("remettreASaisir:", simple.error.message);
  }
}

/** La correction invalide les créations encore en attente ; ancien schéma compatible avant application du script. */
export async function invaliderBrouillon(supabase: Client, id: string): Promise<void> {
  const r = await (supabase as unknown as SupabaseClient).rpc("invalider_brouillon_intervention", { p_id: id });
  if (r.error && r.error.code !== "PGRST202") throw new Error("La protection du rapport n'a pas pu être enregistrée. Réessayez.");
}
async function revisionBrouillon(supabase: Client, id: string): Promise<number | null> {
  const r = await (supabase as unknown as SupabaseClient).from("interventions").select("revision_brouillon").eq("id", id).single();
  if (r.error?.code === "42703" || r.error?.code === "PGRST204") return null;
  if (r.error) throw new Error("Lecture de la version du rapport impossible.");
  const revision = Number(r.data?.revision_brouillon ?? 0);
  if (revision > 0) throw new Error("RAPPORT_MODIFIE : rechargez ce rapport ; votre brouillon est conservé.");
  return revision;
}
