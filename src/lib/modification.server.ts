// Modification d'une intervention. Les règles (contrôles, texte, échéance, astreinte) sont calculées ici, puis TOUT
// est écrit par la fonction SQL `modifier_intervention` en une seule transaction
// (script .lovable/sql/rpc-modifier-intervention.sql). Jamais importé par un composant.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { synchroniserEmprunts } from "./a-redonner.server";
import { colonnesFacturation, invaliderBrouillon, nommerFermeAstreinte, remettreASaisir } from "./interventions.server";
import type { ResultatModification, SaisieModificationValidee } from "./interventions.functions";
import { calculerSuiviPreventif, colonnesSuivi, recalculerPreventifFerme, type Recalcul } from "./preventifs.server";
import { suivreIntervention } from "./stock-camion.server";
import { retirerPhotos } from "./suppressions.server";
import { AUTRE_EQUIPEMENT, avecTrajet, separerTrajet, motifAvecTrajet, avecPresenceClient, estConseil, identiteRapportChangee, lignesFeuilleAstreinte, lireEtatAcces, robotsDe, separerPresenceClient, texteCompteRendu } from "./traite";

type Client = SupabaseClient<Database>;

const ECHEC = "La modification n'a pas pu être enregistrée. Réessayez.";
const AUTEUR = "Seul le technicien qui a créé cette intervention peut la modifier.";
const INTROUVABLE = "Intervention introuvable dans votre concession.";
const CONSULTATION = "Modification impossible pendant la consultation d'une concession.";
const ROBOT = "Cet équipement n'appartient pas à la ferme de l'intervention.";
const TYPE_CONSEIL = "Le type d'un conseil de performance ne se change pas.";
export const CONCURRENT = "Ce rapport a été modifié entre-temps. Fermez puis rouvrez-le avant de refaire votre modification : rien n'a été écrasé.";

/** Refus renvoyés par la fonction SQL, traduits avec les messages de toujours. */
const REFUS: Record<string, string> = { RAPPORT_CONCURRENT: CONCURRENT, AUTEUR, INTROUVABLE, CONSULTATION, ROBOT, PHOTO: "Photo refusée.", CONSEIL_TYPE: TYPE_CONSEIL };

const ECHEC_TECHNICIEN = "Le rapport est modifié, mais le nom du technicien n'a pas pu l'être. Réessayez.";

/**
 * Nouveau nom du technicien, sur la feuille d'astreinte puis sur le rapport : la fonction SQL installée ne le porte
 * pas. Le rapport est écrit en dernier, pour qu'un second essai reprenne les deux.
 */
async function ecrireTechnicien(id: string, concessionId: string, auteur: string, nom: string): Promise<boolean> {
  const feuille = await supabaseAdmin.from("on_call_entries").update({ tech_name: nom }).eq("intervention_id", id).eq("concession_id", concessionId);
  const rapport = feuille.error ? feuille : await supabaseAdmin.from("interventions").update({ tech_name: nom }).eq("id", id).eq("concession_id", concessionId).eq("tech_id", auteur);
  if (rapport.error) console.error("modifierIntervention (technicien):", rapport.error.message);
  return !rapport.error;
}

const clePiece = (p: { part_ref: string; part_name: string; quantity: number; to_reorder: boolean; under_warranty: boolean; equipement_id: string | null; is_warranty_auto: boolean; warranty_previous_date: string | null }) =>
  JSON.stringify([p.part_ref, p.part_name, p.quantity, p.to_reorder, p.under_warranty, p.equipement_id, p.is_warranty_auto, p.warranty_previous_date]);

export async function modifierRapport(supabase: Client, userId: string, data: SaisieModificationValidee): Promise<ResultatModification> {
  const [lue, acces] = await Promise.all([
    supabase.from("interventions").select("id, tech_id, concession_id, equipement_id, ferme_id, date, duration_minutes, is_on_call, start_time, end_time, photo_urls, processed_erp, problem_description, work_done, maintenance_remarks, type, equipement_ids, other_equipment_label, preventive_visit_number, revision_brouillon, tech_name").eq("id", data.id).maybeSingle(),
    supabase.rpc("etat_acces"),
  ]);
  if (lue.error || !lue.data) return { ok: false, erreur: INTROUVABLE };
  const avant = lue.data;
  if (!avant.tech_id || avant.tech_id !== userId) return { ok: false, erreur: AUTEUR };
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (!etat || etat.suspendue || etat.inspection) return { ok: false, erreur: CONSULTATION };

  const concessionId = avant.concession_id;
  // Équipements : des robots de la MÊME ferme, et / ou « Autre (hors robot) ». La ferme ne vient jamais du navigateur.
  const ids = [...new Set(data.equipementIds)];
  if (ids.length === 0 && !data.autre) return { ok: false, erreur: "Cochez au moins un robot ou « Autre (hors robot) »." };
  let fermeId = avant.ferme_id;
  if (!fermeId && avant.equipement_id) fermeId = (await supabase.from("equipements").select("ferme_id").eq("id", avant.equipement_id).maybeSingle()).data?.ferme_id ?? null;
  if (ids.length > 0) {
    const cibles = await supabase.from("equipements").select("id, ferme_id").in("id", ids);
    const fermes = new Set((cibles.data ?? []).map((c) => c.ferme_id));
    if (cibles.error || cibles.data.length !== ids.length || fermes.size !== 1 || (fermeId && !fermes.has(fermeId))) return { ok: false, erreur: ROBOT };
    fermeId = cibles.data[0]?.ferme_id ?? fermeId;
  }
  if (!fermeId) return { ok: false, erreur: "La ferme de cette intervention est introuvable." };
  const premier = ids[0] ?? null;
  const anciennesPhotos = avant.photo_urls ?? [];
  // Une photo ajoutée doit se trouver dans le dossier de la concession.
  if (data.photos.some((c) => !anciennesPhotos.includes(c) && (!c.startsWith(`${concessionId}/`) || c.includes("..")))) return { ok: false, erreur: "Photo refusée." };
  // Un conseil de performance reste un conseil, et un rapport technique ne le devient jamais.
  const conseil = estConseil(data);
  if (estConseil(avant) !== conseil) return { ok: false, erreur: TYPE_CONSEIL };

  const ancienTrajet = separerTrajet(separerPresenceClient(avant.problem_description).texte).trajetMinutes || separerTrajet(separerPresenceClient(avant.work_done).texte).trajetMinutes;
  const trajet = data.astreinte ? data.trajetMinutes ?? ancienTrajet : 0;
  const trajetChange = trajet !== ancienTrajet;
  const depannage = data.type === "depannage";
  // La durée est gardée telle qu'envoyée, préventif compris : une correction ne l'efface jamais.
  const duree = data.dureeMinutes;
  // « Autre » coché en plus des robots : la précision (ou le libellé par défaut) en garde la trace.
  const autreEnregistre = data.autre ? data.autreLibelle || (premier ? AUTRE_EQUIPEMENT : null) : null;
  const numeroVisite = depannage || !premier ? null : data.numeroVisite;
  const robotsAvant = robotsDe({ equipementId: avant.equipement_id, equipementIds: avant.equipement_ids ?? [] });
  const rapport = {
    equipement_id: premier,
    equipement_ids: ids,
    ferme_id: fermeId,
    other_equipment_label: autreEnregistre,
    date: data.date,
    type: data.type,
    duration_minutes: duree,
    // Un seul compte-rendu : les anciens « travaux » y sont fondus par le formulaire.
    problem_description: conseil ? data.compteRendu : avecPresenceClient(avecTrajet(data.compteRendu, trajet), data.clientPresent),
    work_done: "",
    maintenance_remarks: depannage ? "" : data.remarques,
    preventive_visit_number: numeroVisite,
    photo_urls: data.photos,
    // Clés présentes seulement pour un rapport avec facturation : sinon la base garde ce qu'elle a.
    ...(data.facturation === undefined
      ? {}
      : data.facturation === null
        ? { is_full_billable: null, non_robot_type: null, non_robot_description: null, non_robot_labor_minutes: 0 }
        : colonnesFacturation(data.facturation)),
  };
  // Une pièce ne peut être rattachée qu'à un robot coché sur cette intervention.
  const pieces = data.pieces.filter((p) => (p.equipementId === null ? data.autre : ids.includes(p.equipementId))).map((p) => {
    const auto = p.garantieAuto && p.sousGarantie;
    return {
      part_ref: p.reference, part_name: p.designation, quantity: p.quantite, to_reorder: p.aRecommander, under_warranty: p.sousGarantie, equipement_id: p.equipementId, is_warranty_auto: auto, warranty_previous_date: auto ? p.posePrecedente : null,
      ...(data.facturation && p.aFacturer !== undefined ? { is_billable: p.aFacturer, billable_labor_minutes: p.aFacturer ? (p.tempsFacturableMinutes ?? 0) : 0 } : {}),
    };
  });

  // Ce qui, hors pièces (comparées par la base), renvoie au secrétariat un rapport déjà saisi dans Codial.
  const texteAvant = texteCompteRendu({ probleme: separerTrajet(separerPresenceClient(avant.problem_description).texte).texte, travaux: separerTrajet(separerPresenceClient(avant.work_done).texte).texte });
  const heure = (h: string | null) => (h ?? "").slice(0, 5);
  const technicien = data.technicien && data.technicien !== avant.tech_name ? data.technicien : null;
  const contenuChange =
    technicien !== null ||
    identiteRapportChangee(
      { date: avant.date, type: avant.type, equipementIds: robotsAvant, autre: avant.other_equipment_label, astreinte: avant.is_on_call },
      { date: data.date, type: data.type, equipementIds: ids, autre: autreEnregistre, astreinte: data.astreinte },
    ) ||
    trajetChange ||
    texteAvant.trim() !== data.compteRendu.trim() ||
    (depannage ? "" : data.remarques.trim()) !== avant.maintenance_remarks.trim() ||
    (avant.duration_minutes ?? null) !== (duree ?? null) ||
    heure(avant.start_time) !== heure(data.heureDebut) ||
    heure(avant.end_time) !== heure(data.heureFin);

  // Astreinte et horaires : la feuille d'astreinte n'est recalculée que si quelque chose la touche.
  const horairesTouches =
    !conseil &&
    (trajetChange || avant.is_on_call !== data.astreinte || (avant.start_time ?? "") !== data.heureDebut || (avant.end_time ?? "") !== data.heureFin || (data.astreinte && (avant.date !== data.date || avant.duration_minutes !== duree)));
  const horaires = horairesTouches
    ? { astreinte: data.astreinte, debut: data.heureDebut, fin: data.heureFin, motif: motifAvecTrajet(data.motif, trajet), lignes: data.astreinte ? lignesFeuilleAstreinte(data.date, data.heureDebut, data.heureFin, duree, trajet) : [] }
    : null;
  const recalcul: Recalcul = {
    fermeId,
    robots: [...robotsAvant, ...ids],
    avant: { type: avant.type === "preventif" ? "preventif" : "depannage", date: avant.date, kit: avant.preventive_visit_number },
    apres: { type: data.type === "preventif" ? "preventif" : "depannage", date: data.date, kit: numeroVisite },
  };

  let resultat: { a_resaisir: boolean } | null = null;
  // Deux essais : l'échéance est recalculée si un collègue a touché la ferme entre le calcul et l'écriture.
  for (let essai = 0; essai < 2 && !resultat; essai++) {
    const calcul = conseil ? { suivi: null, ferme: null } : await calculerSuiviPreventif(supabase, recalcul, { id: data.id, robots: ids }).catch(() => null);
    if (!calcul) return { ok: false, erreur: ECHEC };
    // La fonction n'est pas dans les types générés : son script est lancé par le propriétaire.
    const ecrit = await (supabaseAdmin as unknown as SupabaseClient).rpc("modifier_intervention", {
      p_actor: userId,
      p_id: data.id,
      p_revision: data.revision ?? avant.revision_brouillon,
      p_envoi: data.envoiId,
      p_rapport: rapport,
      p_pieces: conseil ? null : pieces,
      p_contenu_change: !conseil && contenuChange,
      p_horaires: horaires,
      p_suivi: calcul.suivi ? { attendu: calcul.ferme, valeurs: colonnesSuivi(calcul.suivi) } : null,
    });
    if (!ecrit.error) resultat = ecrit.data as { a_resaisir: boolean };
    // Script pas encore lancé : la modification continue de fonctionner comme avant, sans transaction unique.
    else if (ecrit.error.code === "PGRST202") {
      const repli = await modifierSansTransaction(supabase, userId, data, { avant, concessionId, fermeId, ids, rapport, pieces, contenuChange, recalcul, horaires });
      if (repli.ok && technicien && !(await ecrireTechnicien(data.id, concessionId, userId, technicien))) return { ok: false, erreur: ECHEC_TECHNICIEN };
      return repli;
    }
    else if (ecrit.error.message !== "ECHEANCE_CHANGEE" || essai > 0) {
      console.error("modifierIntervention:", ecrit.error.message);
      return { ok: false, erreur: REFUS[ecrit.error.message] ?? ECHEC };
    }
  }
  if (!resultat) return { ok: false, erreur: ECHEC };
  if (technicien && !(await ecrireTechnicien(data.id, concessionId, userId, technicien))) return { ok: false, erreur: ECHEC_TECHNICIEN };

  // Le rapport est enregistré. Ce qui suit est hors transaction : fichiers des photos retirées et listes personnelles.
  const suites = await apresEnregistrement(supabase, userId, data, concessionId, anciennesPhotos, conseil);
  return { ok: true, ...suites, ...(resultat.a_resaisir ? { aResaisir: true } : {}) };
}

/** Jamais avant que le rapport soit écrit : une photo retirée reste tant que la modification n'est pas acquise. */
async function apresEnregistrement(supabase: Client, userId: string, data: SaisieModificationValidee, concessionId: string, anciennesPhotos: string[], conseil: boolean): Promise<{ emprunts: boolean }> {
  await retirerPhotos(supabaseAdmin, anciennesPhotos.filter((c) => !data.photos.includes(c)), concessionId);
  if (conseil) return { emprunts: true };
  // Pièces empruntées : les lignes en attente de cette intervention suivent la modification, sans doublon.
  const emprunts = data.emprunts === null || (await synchroniserEmprunts(supabase, userId, data.id, data.emprunts));
  // Suivi personnel « Pièces à recevoir » : une pièce « À commander » ajoutée crée la ligne manquante, sans doublon. Le camion n'est jamais débité ici.
  await suivreIntervention(supabase, userId, data.id, { pieces: data.pieces.map((p) => ({ reference: p.reference, designation: p.designation, quantite: p.quantite, aRecommander: p.aRecommander })), emprunts: [], deduire: false });
  return { emprunts };
}

type Prepare = {
  avant: { date: string; type: string; processed_erp: boolean; photo_urls: string[] | null };
  concessionId: string;
  fermeId: string;
  ids: string[];
  rapport: Database["public"]["Tables"]["interventions"]["Update"];
  pieces: Parameters<typeof clePiece>[0][];
  contenuChange: boolean;
  recalcul: Recalcul;
  horaires: { astreinte: boolean; debut: string; fin: string; motif: string; lignes: ReturnType<typeof lignesFeuilleAstreinte> } | null;
};

/** Ancien enchaînement, utilisé seulement tant que `rpc-modifier-intervention.sql` n'a pas été lancé. */
async function modifierSansTransaction(supabase: Client, userId: string, data: SaisieModificationValidee, p: Prepare): Promise<ResultatModification> {
  const { avant, concessionId, fermeId, ids, pieces, horaires } = p;
  const conseil = estConseil(data);
  const anciennesPhotos = avant.photo_urls ?? [];
  if (conseil) {
    const r = p.rapport;
    const maj = await supabaseAdmin
      .from("interventions")
      .update({ equipement_id: r.equipement_id ?? null, equipement_ids: ids, ferme_id: fermeId, other_equipment_label: r.other_equipment_label ?? null, date: data.date, duration_minutes: data.dureeMinutes, problem_description: data.compteRendu, work_done: "", photo_urls: data.photos })
      .eq("id", data.id)
      .eq("concession_id", concessionId);
    if (maj.error) {
      console.error("modifierIntervention (conseil):", maj.error.message);
      return { ok: false, erreur: ECHEC };
    }
    return { ok: true, ...(await apresEnregistrement(supabase, userId, data, concessionId, anciennesPhotos, true)) };
  }

  await invaliderBrouillon(supabase, data.id);
  // 1. Pièces : les nouvelles lignes sont posées avant de retirer les anciennes, pour ne jamais en perdre.
  const existantes = await supabaseAdmin.from("intervention_parts").select("id, part_ref, part_name, quantity, to_reorder, under_warranty, equipement_id, is_warranty_auto, warranty_previous_date").eq("intervention_id", data.id).eq("concession_id", concessionId);
  if (existantes.error) return { ok: false, erreur: ECHEC };
  const piecesChangees = existantes.data.map(clePiece).sort().join("|") !== pieces.map(clePiece).sort().join("|");
  if (piecesChangees) {
    const ajout = pieces.length > 0 ? await supabaseAdmin.from("intervention_parts").insert(pieces.map((x) => ({ ...x, intervention_id: data.id, concession_id: concessionId }))).select("id") : null;
    if (ajout?.error) {
      console.error("modifierIntervention (pièces):", ajout.error.message);
      return { ok: false, erreur: ECHEC };
    }
    const anciennes = existantes.data.map((x) => x.id);
    if (anciennes.length > 0) {
      const retrait = await supabaseAdmin.from("intervention_parts").delete().in("id", anciennes).eq("intervention_id", data.id);
      if (retrait.error) {
        console.error("modifierIntervention (pièces):", retrait.error.message);
        const nouvelles = (ajout?.data ?? []).map((x) => x.id);
        if (nouvelles.length > 0) await supabaseAdmin.from("intervention_parts").delete().in("id", nouvelles);
        return { ok: false, erreur: ECHEC };
      }
    }
  }

  // 2. Rapport.
  const maj = await supabaseAdmin.from("interventions").update(p.rapport).eq("id", data.id).eq("concession_id", concessionId);
  if (maj.error) {
    console.error("modifierIntervention:", maj.error.message);
    return { ok: false, erreur: ECHEC };
  }
  const aResaisir = avant.processed_erp && (p.contenuChange || piecesChangees);
  if (aResaisir) await remettreASaisir(supabaseAdmin, data.id, concessionId);
  const echeanceOk = await recalculerPreventifFerme(supabase, p.recalcul).catch(() => false);

  // 3. Astreinte et horaires.
  if (horaires) {
    const ecrit = await supabaseAdmin.rpc("corriger_horaires_intervention", { p_actor: userId, p_id: data.id, p_is_on_call: horaires.astreinte, p_start_time: horaires.debut, p_end_time: horaires.fin, p_reason: horaires.motif, p_entries: horaires.lignes });
    if (ecrit.error) {
      console.error("modifierIntervention (horaires):", ecrit.error.message);
      return { ok: false, erreur: "Le rapport est modifié, mais l'astreinte et les horaires n'ont pas pu l'être. Réessayez." };
    }
  }
  if (data.astreinte && ids.length === 0) await nommerFermeAstreinte(supabaseAdmin, data.id, concessionId, fermeId);

  const suites = await apresEnregistrement(supabase, userId, data, concessionId, anciennesPhotos, false);
  return { ok: true, ...suites, ...(aResaisir ? { aResaisir: true } : {}), ...(echeanceOk ? {} : { echeanceNonRecalculee: true }) };
}
