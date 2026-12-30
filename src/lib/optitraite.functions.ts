import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { dernierControleRestant, lireEtatAcces, noteDuControle, remplaceDernierOptitraite, type ControleOptitraite } from "./traite";

export type ResultatOptitraite = { ok: true } | { ok: false; erreur: string };

type Client = SupabaseClient<Database>;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), "Date invalide");

/**
 * Validation : tous les membres actifs. Suppression : technicien ou admin seulement.
 * La visite Super-Admin reste en lecture seule. Vérifié avec les droits de l'appelant.
 */
async function refusEcriture(supabase: Client, userId: string, validation = false): Promise<string | null> {
  const [tech, admin, acces] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "tech" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("etat_acces"),
  ]);
  if (!validation && tech.data !== true && admin.data !== true) return "Seuls les techniciens et les admins peuvent modifier les contrôles Optitraite.";
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (!etat || etat.suspendue || etat.enAttente) return "Accès impossible pour ce compte.";
  if (etat.inspection) return "Mode Super-Admin : les contrôles Optitraite se modifient depuis un compte de la concession.";
  return null;
}

/**
 * Historique des contrôles de la concession affichée. Les comptes n'ont pas d'accès direct à cette table :
 * la concession vient de la base (celle du compte, ou celle que le Super-Admin consulte), jamais du navigateur.
 */
export const listerOptitraite = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ControleOptitraite[]> => {
    const concession = await context.supabase.rpc("current_concession_id");
    if (concession.error) throw new Error("Concession introuvable.");
    if (!concession.data) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tout: ControleOptitraite[] = [];
    for (let debut = 0; ; debut += 1000) {
      const page = await supabaseAdmin
        .from("optitraite_checks")
        .select("id, equipement_id, check_date, tech_name, notes")
        .eq("concession_id", concession.data)
        .order("check_date", { ascending: false })
        .order("id")
        .range(debut, debut + 999);
      if (page.error) {
        console.error("listerOptitraite:", page.error.message);
        throw new Error("L'historique Optitraite n'a pas pu être lu.");
      }
      for (const c of page.data) tout.push({ id: c.id, equipementId: c.equipement_id, date: c.check_date, technicien: c.tech_name ?? "", notes: c.notes ?? "" });
      if (page.data.length < 1000) return tout;
    }
  });

/**
 * Valide un Optitraite pour un ou plusieurs robots : une ligne d'historique par robot, puis la date de la fiche
 * (et sa note) quand ce contrôle est le plus récent. Si la fiche ne peut pas être mise à jour, les lignes sont retirées.
 */
export const validerOptitraite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        equipementIds: z.array(z.string().uuid()).min(1).max(60),
        date: DATE,
        technicien: z.string().trim().max(120),
        notes: z.string().trim().max(2000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<ResultatOptitraite> => {
    const refus = await refusEcriture(context.supabase, context.userId, true);
    if (refus) return { ok: false, erreur: refus };
    const ids = [...new Set(data.equipementIds)];
    // Lecture avec les droits de l'appelant : un robot d'une autre concession est invisible.
    const robots = await context.supabase.from("equipements").select("id, concession_id, ferme_id, last_optitraite_date").in("id", ids);
    if (robots.error || robots.data.length !== ids.length) return { ok: false, erreur: "Robot introuvable dans votre concession." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ajout = await supabaseAdmin
      .from("optitraite_checks")
      .insert(robots.data.map((r) => ({ concession_id: r.concession_id, ferme_id: r.ferme_id, equipement_id: r.id, check_date: data.date, tech_name: data.technicien || null, notes: data.notes || null })))
      .select("id");
    if (ajout.error) {
      console.error("validerOptitraite:", ajout.error.message);
      return { ok: false, erreur: "Le contrôle n'a pas pu être enregistré. Réessayez." };
    }
    const aDater = robots.data.filter((r) => remplaceDernierOptitraite(r.last_optitraite_date, data.date)).map((r) => r.id);
    if (aDater.length > 0) {
      const maj = await supabaseAdmin.from("equipements").update({ last_optitraite_date: data.date, optitraite_notes: data.notes || null }).in("id", aDater);
      if (maj.error) {
        console.error("validerOptitraite:", maj.error.message);
        await supabaseAdmin.from("optitraite_checks").delete().in("id", ajout.data.map((l) => l.id));
        return { ok: false, erreur: "Le contrôle n'a pas pu être enregistré. Réessayez." };
      }
    }
    return { ok: true };
  });

/** Retire un contrôle saisi par erreur ; la date de la fiche revient au contrôle restant le plus récent (vide s'il n'en reste aucun). */
export const supprimerControleOptitraite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ResultatOptitraite> => {
    const refus = await refusEcriture(context.supabase, context.userId);
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const controle = await supabaseAdmin.from("optitraite_checks").select("id, equipement_id, check_date").eq("id", data.id).maybeSingle();
    // Le robot est relu avec les droits de l'appelant : un contrôle d'une autre concession est refusé.
    const robot = controle.data ? await context.supabase.from("equipements").select("id, last_optitraite_date").eq("id", controle.data.equipement_id).maybeSingle() : null;
    if (!controle.data || !robot?.data) return { ok: false, erreur: "Contrôle introuvable dans votre concession." };

    const retrait = await supabaseAdmin.from("optitraite_checks").delete().eq("id", data.id);
    if (retrait.error) {
      console.error("supprimerControleOptitraite:", retrait.error.message);
      return { ok: false, erreur: "La suppression a échoué. Réessayez." };
    }
    if (controle.data.check_date !== robot.data.last_optitraite_date) return { ok: true };
    const restants = await supabaseAdmin.from("optitraite_checks").select("check_date, created_at, notes").eq("equipement_id", robot.data.id);
    const dernier = restants.error ? null : dernierControleRestant(restants.data.map((c) => c.check_date));
    // La note de la fiche appartenait au contrôle supprimé s'il en donnait la date : elle suit alors le contrôle restant.
    const etaitReference = controle.data.check_date === robot.data.last_optitraite_date;
    const maj = restants.error
      ? restants
      : await supabaseAdmin
          .from("equipements")
          .update({ last_optitraite_date: dernier, ...(etaitReference ? { optitraite_notes: noteDuControle(restants.data, dernier) } : {}) })
          .eq("id", robot.data.id).eq("last_optitraite_date", controle.data.check_date);
    if (maj.error) {
      console.error("supprimerControleOptitraite:", maj.error.message);
      return { ok: false, erreur: "Le contrôle est supprimé, mais la date du dernier Optitraite n'a pas pu être recalculée. Corrigez-la à la main." };
    }
    return { ok: true };
  });
