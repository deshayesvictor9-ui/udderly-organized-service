// « Conseil de performance », côté serveur : création d'un conseil (un seul enregistrement, avec les droits de
// l'appelant) et droits posés par le Super-Admin. La concession vient toujours de la base.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { AUTRE_EQUIPEMENT, avecPresenceClient, droitsConseil, TYPE_CONSEIL, type DroitsConseil, type Role } from "./traite";

type Client = SupabaseClient<Database>;
// Colonnes créées par le script du module, absentes des types générés.
const sansTypes = (c: unknown) => c as SupabaseClient;

export const CONSEIL_INACTIF = "Le module « Conseil de performance » n'est pas encore activé : exécutez le script SQL « six-ameliorations » dans Supabase.";
const REFUS = "Votre compte n'est pas autorisé à créer un conseil de performance.";

const colonneAbsente = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";

/** Droits du compte, lus avec ses propres droits ; null tant que le module n'est pas activé dans la base. */
export async function droitsConseilDe(supabase: Client, userId: string): Promise<DroitsConseil | null> {
  const [profil, role, superAdmin] = await Promise.all([
    sansTypes(supabase).from("profiles").select("acces_onglet_conseil, peut_creer_conseil").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
    supabase.rpc("is_super_admin"),
  ]);
  if (colonneAbsente(profil.error)) return null;
  if (profil.error || role.error || superAdmin.error) throw new Error("Droits « Conseil de performance » illisibles.");
  const d = profil.data as { acces_onglet_conseil: boolean | null; peut_creer_conseil: boolean | null } | null;
  if (!d) return { onglet: false, creer: false };
  return droitsConseil({ role: (role.data?.role ?? "tech") as Role, superAdmin: superAdmin.data === true, onglet: d.acces_onglet_conseil, creer: d.peut_creer_conseil });
}

export type SaisieConseil = {
  demande: string;
  fermeId: string;
  equipementIds: string[];
  autre: boolean;
  autreLibelle: string;
  date: string;
  dureeMinutes: number | null;
  conseils: string;
  technicien: string;
  photos: string[];
};

export type ResultatConseil = { ok: true; id: string } | { ok: false; erreur: string };

const ECHEC = "Le conseil n'a pas pu être enregistré. Réessayez.";

/**
 * Enregistre un conseil de performance : ni pièces, ni astreinte, ni échéance préventive, ni stock camion, et il
 * naît hors de la file Codial. Le même identifiant d'envoi retrouve la même fiche : un renvoi ne la double pas.
 */
export async function creerConseil(supabase: Client, userId: string, s: SaisieConseil): Promise<ResultatConseil> {
  const acces = await accesAFaire(supabase);
  if (!acces?.ecriture) return { ok: false, erreur: "Saisie impossible pendant la consultation d'une concession." };
  const droits = await droitsConseilDe(supabase, userId);
  if (!droits) return { ok: false, erreur: CONSEIL_INACTIF };
  if (!droits.creer) return { ok: false, erreur: REFUS };

  const dejaEnvoye = () => supabase.from("interventions").select("id, tech_id, type").eq("request_id", s.demande).eq("concession_id", acces.concessionId).maybeSingle();
  const deja = await dejaEnvoye();
  if (deja.error) return { ok: false, erreur: ECHEC };
  if (deja.data) return deja.data.tech_id === userId && deja.data.type === TYPE_CONSEIL ? { ok: true, id: deja.data.id } : { ok: false, erreur: "Ce brouillon a déjà servi à un autre rapport : videz-le puis recommencez." };

  const ferme = await supabase.from("fermes").select("id").eq("id", s.fermeId).eq("concession_id", acces.concessionId).maybeSingle();
  if (ferme.error || !ferme.data) return { ok: false, erreur: "Ferme introuvable dans votre concession." };
  const ids = [...new Set(s.equipementIds)];
  if (ids.length === 0 && !s.autre) return { ok: false, erreur: "Cochez au moins un robot ou « Autre (hors robot) »." };
  if (ids.length > 0) {
    const robots = await supabase.from("equipements").select("id, ferme_id").in("id", ids);
    if (robots.error || robots.data.length !== ids.length || robots.data.some((r) => r.ferme_id !== s.fermeId)) return { ok: false, erreur: "Un des robots n'appartient pas à cette ferme." };
  }
  if (s.photos.some((c) => !c.startsWith(`${acces.concessionId}/`) || c.includes(".."))) return { ok: false, erreur: "Photo refusée." };

  const cree = await sansTypes(supabase)
    .from("interventions")
    .insert({
      request_id: s.demande,
      tech_id: userId,
      tech_name: s.technicien,
      date: s.date,
      type: TYPE_CONSEIL,
      duration_minutes: s.dureeMinutes,
      problem_description: avecPresenceClient(s.conseils, null),
      work_done: "",
      maintenance_remarks: "",
      photo_urls: s.photos,
      ferme_id: s.fermeId,
      equipement_id: ids[0] ?? null,
      equipement_ids: ids,
      other_equipment_label: s.autre ? s.autreLibelle || (ids.length > 0 ? AUTRE_EQUIPEMENT : null) : null,
      processed_erp: true,
      is_on_call: false,
    })
    .select("id")
    .single();
  if (cree.error) {
    // Deux envois simultanés : le second retrouve la fiche du premier.
    if (cree.error.code === "23505") {
      const autre = await dejaEnvoye();
      if (autre.data?.tech_id === userId) return { ok: true, id: autre.data.id };
    }
    console.error("creerConseil:", cree.error.message);
    if (cree.error.code === "23514" || cree.error.message.includes("interventions_type_check")) return { ok: false, erreur: CONSEIL_INACTIF };
    if (cree.error.message.includes("CONSEIL_NON_AUTORISE")) return { ok: false, erreur: REFUS };
    return { ok: false, erreur: ECHEC };
  }
  return { ok: true, id: (cree.data as { id: string }).id };
}

export type DroitDemande = "onglet" | "creer";

/**
 * Verrou Super-Admin : seul un Super-Admin (vérifié avec les droits de l'appelant) peut ouvrir ou fermer l'onglet ou la
 * case « Conseil de performance » d'un membre. Un choix égal au défaut du rôle redevient « défaut ».
 */
export async function reglerDroitConseil(supabase: Client, admin: Client, cible: { membreId: string; droit: DroitDemande; actif: boolean }): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const superAdmin = await supabase.rpc("is_super_admin");
  if (superAdmin.error || superAdmin.data !== true) return { ok: false, erreur: "Seul le Super-Admin peut régler l'accès « Conseil de performance »." };
  const [role, cibleSuper] = await Promise.all([
    admin.from("user_roles").select("role").eq("user_id", cible.membreId).maybeSingle(),
    sansTypes(admin).from("super_admins").select("user_id").eq("user_id", cible.membreId).maybeSingle(),
  ]);
  if (role.error || cibleSuper.error) return { ok: false, erreur: "Le réglage n'a pas pu être lu. Réessayez." };
  const defaut = droitsConseil({ role: (role.data?.role ?? "tech") as Role, superAdmin: Boolean(cibleSuper.data) });
  const colonne = cible.droit === "onglet" ? "acces_onglet_conseil" : "peut_creer_conseil";
  const valeur = cible.actif === defaut[cible.droit] ? null : cible.actif;
  const maj = await sansTypes(admin).from("profiles").update({ [colonne]: valeur }).eq("id", cible.membreId).select("id");
  if (colonneAbsente(maj.error)) return { ok: false, erreur: CONSEIL_INACTIF };
  if (maj.error) {
    console.error("reglerDroitConseil:", maj.error.message);
    return { ok: false, erreur: "Le réglage n'a pas pu être enregistré. Réessayez." };
  }
  return (maj.data ?? []).length === 1 ? { ok: true } : { ok: false, erreur: "Ce membre est introuvable." };
}
