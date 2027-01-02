// Agenda côté serveur : roulement d'astreinte (`on_call_rotation`) et remplacements / gardes par jour
// (`on_call_overrides`). Les comptes ne peuvent que lire leur concession dans ces tables : chaque écriture passe
// par ici, après vérification de la concession visible, du rôle et du mode lecture seule du Super-Admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { relierPersonne, semaineAstreinte, semainesAConserver, type Creneau, type Garde, type Personne, type Surcharge } from "./agenda-regles";
import { jourParis } from "./relais-regles";
import { ajouterJours } from "./traite";

type Client = SupabaseClient<Database>;
// Ces deux tables sont créées par le propriétaire et ne figurent pas encore dans les types générés.
const base = supabaseAdmin as unknown as SupabaseClient;

/** `gestion` : administrateur, secrétariat ou Super-Admin, hors simple consultation d'une concession cliente. */
export type AccesAgenda = { concessionId: string; userId: string; ecriture: boolean; gestion: boolean };
export type MembreAgenda = { id: string; nom: string; /** Technicien ou administrateur : apparaît dans le planning de l'équipe. */ terrain: boolean; /** Rôle technicien : a toujours sa ligne dans la grille. */ technicien?: boolean; /** Couleur choisie dans la Liste dépannage. */ couleur?: string | null };
export type ContenuAgenda = { membres: MembreAgenda[]; creneaux: Creneau[]; surcharges: Surcharge[] };

type Erreur = { code?: string; message: string } | null;
type LigneRoulement = { position: number; reference_monday: string; tech1_id: string | null; tech1_label: string; tech2_id: string | null; tech2_label: string | null };
type LigneSurcharge = { week_start: string; day: number; tech1_id: string | null; tech1_label: string | null; tech2_id: string | null; tech2_label: string | null; assigned: number | null };

/** Les tables n'existent pas encore dans la base (script SQL pas encore lancé). */
export class BaseAgendaAbsente extends Error {}

function verifier(erreur: Erreur, quoi: string): void {
  if (!erreur) return;
  if (erreur.code === "42P01" || erreur.code === "PGRST205") throw new BaseAgendaAbsente();
  console.error(`agenda (${quoi}):`, erreur.message);
  throw new Error("agenda_indisponible");
}

export async function accesAgenda(supabase: Client, userId: string): Promise<AccesAgenda | null> {
  const [acces, admin, secretaire, superAdmin] = await Promise.all([
    accesAFaire(supabase),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "secretaire" }),
    supabase.rpc("is_super_admin"),
  ]);
  if (!acces) return null;
  const gestion = acces.ecriture && (admin.data === true || secretaire.data === true || superAdmin.data === true);
  return { ...acces, userId, gestion };
}

export async function membresDe(concessionId: string): Promise<MembreAgenda[]> {
  const profils = await supabaseAdmin.from("profiles").select("*").eq("concession_id", concessionId).order("full_name");
  verifier(profils.error, "équipe");
  const ids = (profils.data ?? []).map((p) => p.id);
  const roles = ids.length ? await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids) : { data: [], error: null };
  verifier(roles.error, "rôles");
  const avecRole = (...voulus: string[]) => new Set((roles.data ?? []).filter((r) => voulus.includes(r.role)).map((r) => r.user_id));
  const terrain = avecRole("tech", "admin");
  const techniciens = avecRole("tech");
  return (profils.data ?? []).map((p) => {
    const plus = p as unknown as { actif?: boolean; list_color?: string | null };
    const actif = plus.actif !== false;
    return { id: p.id, nom: p.full_name, terrain: terrain.has(p.id) && actif, technicien: techniciens.has(p.id) && actif, couleur: plus.list_color ?? null };
  });
}

const personnes = (l: { tech1_id: string | null; tech1_label: string | null; tech2_id: string | null; tech2_label: string | null }, membres: MembreAgenda[]): Personne[] =>
  [
    { id: l.tech1_id, nom: l.tech1_label ?? "" },
    { id: l.tech2_id, nom: l.tech2_label ?? "" },
  ]
    .filter((p) => p.nom.trim())
    // Un libellé resté sans compte se relie dès qu'un compte du même nom existe dans la concession.
    .map((p) => relierPersonne(p, membres));

async function lireRoulement(concessionId: string, membres: MembreAgenda[]): Promise<Creneau[]> {
  const lu = await base.from("on_call_rotation").select("position, reference_monday, tech1_id, tech1_label, tech2_id, tech2_label").eq("concession_id", concessionId).order("position");
  verifier(lu.error, "roulement");
  return ((lu.data ?? []) as LigneRoulement[]).map((l) => ({ ordre: l.position, reference: l.reference_monday, techs: personnes(l, membres) }));
}

async function lireSurcharges(concessionId: string, membres: MembreAgenda[], semaine?: string): Promise<Surcharge[]> {
  let requete = base.from("on_call_overrides").select("week_start, day, tech1_id, tech1_label, tech2_id, tech2_label, assigned").eq("concession_id", concessionId);
  // Sans semaine précise : tout ce qui date de moins d'un an, et tout le futur.
  requete = semaine ? requete.eq("week_start", semaine) : requete.gte("week_start", ajouterJours(new Date().toISOString().slice(0, 10), -370));
  const lu = await requete.order("week_start").limit(5000);
  verifier(lu.error, "remplacements");
  return ((lu.data ?? []) as LigneSurcharge[]).map((l) => ({ semaine: l.week_start, jour: l.day, techs: l.day === -1 ? personnes(l, membres) : [], garde: l.assigned === 1 || l.assigned === 2 ? l.assigned : null }));
}

export async function lireAgenda(acces: AccesAgenda): Promise<ContenuAgenda> {
  const membres = await membresDe(acces.concessionId);
  const [creneaux, surcharges] = await Promise.all([lireRoulement(acces.concessionId, membres), lireSurcharges(acces.concessionId, membres)]);
  return { membres, creneaux, surcharges };
}

/** Un compte venu du navigateur n'est gardé que s'il appartient à la concession ; sinon seul le nom reste. */
function colonnes(techs: readonly Personne[], membres: MembreAgenda[]) {
  const [un, deux] = techs.map((t) => relierPersonne({ id: t.id && membres.some((m) => m.id === t.id) ? t.id : null, nom: t.nom }, membres)).filter((t) => t.nom);
  return { tech1_id: un?.id ?? null, tech1_label: un?.nom ?? null, tech2_id: deux?.id ?? null, tech2_label: deux?.nom ?? null };
}

/**
 * Remplace tout le cycle : chaque créneau prend son rang, les créneaux en trop sont retirés. `aPartirDe` (un lundi) :
 * les semaines d'avant cette date et celles aux jours de garde déjà réglés gardent d'abord leur équipe actuelle.
 */
export async function enregistrerRoulement(acces: AccesAgenda, reference: string, creneaux: readonly (readonly Personne[])[], aPartirDe: string | null = null): Promise<void> {
  const membres = await membresDe(acces.concessionId);
  const maintenant = new Date().toISOString();
  const lignes = creneaux.map((techs, n) => ({ concession_id: acces.concessionId, position: n + 1, reference_monday: reference, ...colonnes(techs, membres), updated_at: maintenant }));
  if (lignes.some((l) => !l.tech1_label)) throw new Error("agenda_creneau_vide");
  if (aPartirDe) {
    const [anciens, surcharges] = await Promise.all([lireRoulement(acces.concessionId, membres), lireSurcharges(acces.concessionId, membres)]);
    const nouveaux = lignes.map((l): Creneau => ({ ordre: l.position, reference, techs: personnes(l, membres) }));
    const gardees = semainesAConserver(anciens, nouveaux, surcharges, aPartirDe, jourParis()).map((s) => ({ concession_id: acces.concessionId, week_start: s.lundi, day: -1, ...colonnes(s.avant, membres), assigned: null, updated_by: acces.userId, updated_at: maintenant }));
    // Écrit avant le nouveau cycle : en cas d'échec, rien n'a changé à l'écran. Un remplacement existant n'est pas touché.
    if (gardees.length > 0) verifier((await base.from("on_call_overrides").upsert(gardees, { onConflict: "concession_id,week_start,day", ignoreDuplicates: true })).error, "semaines conservées");
  }
  verifier((await base.from("on_call_rotation").upsert(lignes, { onConflict: "concession_id,position" })).error, "enregistrement du roulement");
  verifier((await base.from("on_call_rotation").delete().eq("concession_id", acces.concessionId).gt("position", lignes.length)).error, "nettoyage du roulement");
}

/** Remplace l'équipe d'une seule semaine (`techs` null : retour au roulement). Les gardes par jour de cette semaine repartent de « À définir ». */
export async function remplacerSemaine(acces: AccesAgenda, semaine: string, techs: readonly Personne[] | null): Promise<void> {
  const cible = () => base.from("on_call_overrides").delete().eq("concession_id", acces.concessionId).eq("week_start", semaine);
  if (techs === null) {
    verifier((await cible()).error, "retour au roulement");
    return;
  }
  const equipe = colonnes(techs, await membresDe(acces.concessionId));
  if (!equipe.tech1_label) throw new Error("agenda_creneau_vide");
  verifier((await cible().gte("day", 0)).error, "remise à zéro des gardes");
  const ligne = { concession_id: acces.concessionId, week_start: semaine, day: -1, ...equipe, assigned: null, updated_by: acces.userId, updated_at: new Date().toISOString() };
  verifier((await base.from("on_call_overrides").upsert(ligne, { onConflict: "concession_id,week_start,day" })).error, "remplacement");
}

/** Garde d'un jour d'une semaine en binôme : réservée aux deux techniciens concernés et à l'administration. false : refusé. */
export async function attribuerJour(acces: AccesAgenda, semaine: string, jour: number, garde: Garde): Promise<boolean> {
  const membres = await membresDe(acces.concessionId);
  const [creneaux, surcharges] = await Promise.all([lireRoulement(acces.concessionId, membres), lireSurcharges(acces.concessionId, membres, semaine)]);
  const equipe = semaineAstreinte(semaine, creneaux, surcharges);
  if (!equipe.binome || !(acces.gestion || equipe.techs.some((t) => t.id === acces.userId))) return false;
  if (garde === null) {
    verifier((await base.from("on_call_overrides").delete().eq("concession_id", acces.concessionId).eq("week_start", semaine).eq("day", jour)).error, "garde à définir");
    return true;
  }
  const ligne = { concession_id: acces.concessionId, week_start: semaine, day: jour, assigned: garde, updated_by: acces.userId, updated_at: new Date().toISOString() };
  verifier((await base.from("on_call_overrides").upsert(ligne, { onConflict: "concession_id,week_start,day" })).error, "garde du jour");
  return true;
}
