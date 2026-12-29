import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { creerCompteRattache, type Resultat } from "./equipe.server";
import { jourDeGarde, remplaçantValide, technicienProgramme, nettoyerTelephone, telephoneValide } from "./relais-regles";

const ROLES = z.enum(["tech", "secretaire", "admin", "conseiller_performance"]);

const nouveauMembre = z.object({
  nomComplet: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  motDePasse: z.string().min(6).max(72),
  role: ROLES,
});

type Client = SupabaseClient<Database>;

/** Ce rôle ouvre l'onglet et la case « Conseil de performance » : seul le Super-Admin peut le donner. */
async function refusRole(supabase: Client, role: z.infer<typeof ROLES>): Promise<string | null> {
  if (role !== "conseiller_performance") return null;
  const superAdmin = await supabase.rpc("is_super_admin");
  return superAdmin.data === true ? null : "Seul le Super-Admin peut attribuer le rôle « Conseiller en performance ».";
}

/** Vérifie, avec les droits de l'appelant, qu'il est admin (ou Super-Admin, quel que soit son rôle de base) et renvoie sa concession. */
async function concessionAdmin(supabase: Client, userId: string, action: string): Promise<{ concessionId: string } | { erreur: string }> {
  const [admin, superAdmin] = await Promise.all([supabase.rpc("has_role", { _user_id: userId, _role: "admin" }), supabase.rpc("is_super_admin")]);
  if (admin.data !== true && superAdmin.data !== true) return { erreur: `Seul un admin peut ${action}.` };
  // Concession affichée par la base : celle du compte, ou celle que le Super-Admin consulte ; aucune si elle est suspendue.
  const concession = await supabase.rpc("current_concession_id");
  if (concession.error || !concession.data) return { erreur: "Concession introuvable pour votre compte." };
  return { concessionId: concession.data };
}

/**
 * Ajoute un membre à la concession de l'admin connecté. La concession vient du serveur, jamais du navigateur.
 * Le rattachement explicite à la concession est fait par creerCompteRattache.
 */
export const ajouterMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => nouveauMembre.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "ajouter des membres");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    const interdit = await refusRole(context.supabase, data.role);
    if (interdit) return { ok: false, erreur: interdit };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return creerCompteRattache(supabaseAdmin, { ...data, concessionId: appelant.concessionId });
  });

const cible = z.object({ id: z.string().uuid() });

/** Vérifie que la cible est un autre membre de la concession de l'admin (lecture avec les droits de l'appelant). */
async function verifierCible(supabase: Client, userId: string, id: string, action: string): Promise<string | null> {
  const appelant = await concessionAdmin(supabase, userId, action);
  if ("erreur" in appelant) return appelant.erreur;
  if (id === userId) return "Vous ne pouvez pas modifier ni retirer votre propre compte admin.";
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { compteProtege } = await import("./equipe-securite.server");
  if (await compteProtege(supabaseAdmin, id)) return "Compte Super-Admin protégé.";
  // La lecture passe par les règles d'accès : un profil d'une autre concession est invisible.
  const membre = await supabase.from("profiles").select("concession_id").eq("id", id).maybeSingle();
  if (membre.error || membre.data?.concession_id !== appelant.concessionId) return "Ce membre ne fait pas partie de votre concession.";
  return null;
}

/** Change le rôle d'un autre membre de la concession. */
export const changerRoleMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.extend({ role: ROLES }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = (await verifierCible(context.supabase, context.userId, data.id, "modifier les rôles")) ?? (await refusRole(context.supabase, data.role));
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const maj = await supabaseAdmin.from("user_roles").upsert({ user_id: data.id, role: data.role as "tech" }, { onConflict: "user_id" });
    if (maj.error) {
      console.error("changerRoleMembre:", maj.error.message);
      return { ok: false, erreur: `Le rôle n'a pas pu être modifié : ${maj.error.message}` };
    }
    return { ok: true };
  });

/** Désactive un membre sans effacer son historique et remplace ses gardes avant le blocage. */
export const retirerMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.extend({ remplacantId: z.string().uuid().nullable().default(null) }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = await verifierCible(context.supabase, context.userId, data.id, "retirer des membres");
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { desactiverCompte } = await import("./equipe-securite.server");
    const appelant = await concessionAdmin(context.supabase, context.userId, "retirer des membres");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    const { lireAgenda } = await import("./agenda.server");
    const { lireRelais, releveDe } = await import("./relais.server");
    const [agenda, relais, releve] = await Promise.all([lireAgenda({ concessionId: appelant.concessionId, userId: context.userId, ecriture: true, gestion: true }), lireRelais(appelant.concessionId), releveDe(appelant.concessionId)]);
    if (technicienProgramme(data.id, jourDeGarde(new Date(), releve), agenda.creneaux, agenda.surcharges, relais.transfert)) {
      const remplacant = data.remplacantId ? await supabaseAdmin.from("profiles").select("id,actif,telephone").eq("id", data.remplacantId).eq("concession_id", appelant.concessionId).maybeSingle() : null;
      if (!remplaçantValide(data.id, remplacant?.data ? { ...remplacant.data, telephone: remplacant.data.telephone ?? "" } : null)) return { ok: false, erreur: "Ce technicien est de garde ou programmé. Désignez un remplaçant actif avec un téléphone valide." };
    }
    const r = await desactiverCompte(supabaseAdmin, data.id, context.userId, data.remplacantId);
    // La transaction remplace les gardes et invalide l'ancienne confirmation avant le blocage Auth.
    const { declencherRelais, signalerTransfert } = await import("./relais.server");
    if (r.ok || r.erreur.startsWith("Accès aux données désactivé")) {
      const relais = await declencherRelais(appelant.concessionId);
      await signalerTransfert(appelant.concessionId);
      if (relais === "echec") return { ok: false, erreur: "Membre désactivé et gardes remplacées, mais le relais n'a pas répondu. Utilisez « Forcer la bascule maintenant » et vérifiez le renvoi." };
    }
    return r;
  });

export type TelephonesEquipe = { ok: true; /** Faux tant que la colonne des numéros n'existe pas dans la base. */ colonne: boolean; telephones: Record<string, string> } | { ok: false; erreur: string };

/** Numéros de téléphone mobile de l'équipe (utilisés par le relais d'astreinte) : lus par les administrateurs. */
export const chargerTelephonesEquipe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TelephonesEquipe> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "consulter les numéros");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    try {
      const { telephonesDe } = await import("./relais.server");
      return { ok: true, ...(await telephonesDe(appelant.concessionId)) };
    } catch {
      return { ok: false, erreur: "Les numéros n'ont pas pu être chargés." };
    }
  });

/** Téléphone mobile d'un membre de la concession de l'admin (le sien compris) ; espaces et points retirés, vide = retiré. */
export const definirTelephoneMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.extend({ telephone: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "modifier les numéros");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    if (data.id !== context.userId) {
      const refus = await verifierCible(context.supabase, context.userId, data.id, "modifier les numéros");
      if (refus) return { ok: false, erreur: refus };
    }
    const telephone = nettoyerTelephone(data.telephone);
    if (!telephoneValide(telephone)) return { ok: false, erreur: "Numéro invalide : saisissez par exemple 0612345678." };
    try {
      const { BaseRelaisAbsente, ecrireTelephone } = await import("./relais.server");
      try {
        const fait = await ecrireTelephone(appelant.concessionId, data.id, telephone || null);
        return fait ? { ok: true } : { ok: false, erreur: "Ce membre ne fait pas partie de votre concession." };
      } catch (e) {
        return { ok: false, erreur: e instanceof BaseRelaisAbsente ? "Les numéros de téléphone ne sont pas encore activés dans la base." : "Le numéro n'a pas pu être enregistré. Réessayez." };
      }
    } catch {
      return { ok: false, erreur: "Le numéro n'a pas pu être enregistré. Réessayez." };
    }
  });

export type DroitsValeurEquipe = { ok: true; /** Faux tant que la case n'existe pas dans la base. */ colonne: boolean; droits: Record<string, boolean> } | { ok: false; erreur: string };

/** Case « Voir valeur des pièces » de chaque technicien : lue par les administrateurs. */
export const chargerDroitsValeurEquipe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DroitsValeurEquipe> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "consulter ce réglage");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    try {
      const { droitsValeurDe } = await import("./valeur-pieces.server");
      return { ok: true, ...(await droitsValeurDe(appelant.concessionId)) };
    } catch {
      return { ok: false, erreur: "Le réglage n'a pas pu être chargé." };
    }
  });

/** Coche ou décoche « Voir valeur des pièces » pour un technicien de la concession de l'admin. */
export const definirValeurPiecesMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.extend({ actif: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const appelant = await concessionAdmin(context.supabase, context.userId, "modifier ce réglage");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    try {
      const refus = await verifierCible(context.supabase, context.userId, data.id, "modifier ce réglage");
      if (refus) return { ok: false, erreur: refus };
      // Super-Admin en simple consultation d'une concession cliente : lecture seule.
      const { accesAFaire } = await import("./a-faire.server");
      const acces = await accesAFaire(context.supabase);
      if (!acces?.ecriture) return { ok: false, erreur: "Mode Super-Admin : ce réglage se modifie depuis un compte de la concession." };
      const { ecrireDroitValeur } = await import("./valeur-pieces.server");
      const fait = await ecrireDroitValeur(appelant.concessionId, data.id, data.actif);
      if (fait === "ok") return { ok: true };
      return { ok: false, erreur: fait === "absente" ? "Ce réglage n'est pas encore activé dans la base." : "Ce membre ne fait pas partie de votre concession." };
    } catch {
      return { ok: false, erreur: "Le réglage n'a pas pu être enregistré. Réessayez." };
    }
  });

/** Recovery email is sent by Supabase; no account deletion and no exposed password. */
export const reinitialiserMotDePasseMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = await verifierCible(context.supabase, context.userId, data.id, "réinitialiser le mot de passe");
    if (refus) return { ok: false, erreur: refus };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const user = await supabaseAdmin.auth.admin.getUserById(data.id);
    if (user.error || !user.data.user?.email) return { ok: false, erreur: "Adresse e-mail du membre indisponible." };
    const r = await context.supabase.auth.resetPasswordForEmail(user.data.user.email, { redirectTo: "https://udderly-organized-service.lovable.app/reinitialiser-mot-de-passe" });
    return r.error ? { ok: false, erreur: "E-mail de réinitialisation non envoyé. Réessayez." } : { ok: true };
  });

export const reactiverMembre = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cible.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const refus = await verifierCible(context.supabase, context.userId, data.id, "réactiver des membres");
    if (refus) return { ok: false, erreur: refus };
    const appelant = await concessionAdmin(context.supabase, context.userId, "réactiver des membres");
    if ("erreur" in appelant) return { ok: false, erreur: appelant.erreur };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { reactiverCompte } = await import("./equipe.server");
    return reactiverCompte(supabaseAdmin, data.id, appelant.concessionId);
  });
