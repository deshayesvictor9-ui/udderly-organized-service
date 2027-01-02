import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { SUFFIXE_SUPPRIME } from "./traite";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { creerCompteRattache, type Resultat } from "./equipe.server";
import type { BilanCompte } from "./equipe-securite.server";
import type { Role } from "./traite";

// Espace Super-Admin : chaque fonction vérifie d'abord, avec les droits de l'appelant, qu'il figure dans la liste
// protégée des Super-Admins. C'est le seul endroit où une concession est désignée par le navigateur.

type Client = SupabaseClient<Database>;

export type ConcessionGeree = {
  id: string;
  nom: string;
  adresse: string;
  telephone: string;
  emailSecretariat: string;
  active: boolean;
  /** Nouvelle inscription à accepter. */
  enAttente?: boolean;
  membres: number;
  fermes: number;
  equipements: number;
  robots: number;
  interventions: number;
};
export type ListeConcessions = { concessions: ConcessionGeree[]; maConcessionId: string; inspecteeId: string | null };
export type UtilisateurGere = { id: string; nomComplet: string; email: string; role: Role; actif?: boolean };

const ROLES = z.enum(["tech", "secretaire", "admin", "conseiller_performance"]);
const uuid = z.string().uuid();
const coordonnees = z.object({
  nom: z.string().trim().min(1).max(200),
  adresse: z.string().trim().max(500),
  telephone: z.string().trim().max(50),
  emailSecretariat: z.union([z.literal(""), z.string().trim().email().max(320)]),
});
const compte = z.object({
  nomComplet: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(320),
  motDePasse: z.string().min(6).max(72),
});

/** Refuse tout appelant absent de la liste des Super-Admins (équivalent d'un 403), puis donne le client admin. */
async function exigerSuperAdmin(supabase: Client) {
  const verif = await supabase.rpc("is_super_admin");
  if (verif.error || verif.data !== true) throw new Error("Forbidden : action réservée au Super-Admin.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const echec = (quoi: string, detail: string | undefined): Resultat => {
  console.error(`super-admin: ${quoi}:`, detail);
  return { ok: false, erreur: `${quoi} : ${detail ?? "erreur inconnue"}` };
};

async function concessionDe(admin: Client, userId: string): Promise<string | null> {
  const profil = await admin.from("profiles").select("concession_id").eq("id", userId).maybeSingle();
  return profil.data?.concession_id ?? null;
}

export const listerConcessions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ListeConcessions> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const [liste, moi, inspection] = await Promise.all([
      admin.from("concessions").select("id, name, address, phone, secretary_email, is_active").order("name").order("created_at"),
      admin.from("profiles").select("concession_id").eq("id", context.userId).maybeSingle(),
      admin.from("super_admins").select("inspected_concession_id").eq("user_id", context.userId).maybeSingle(),
    ]);
    if (liste.error) throw new Error(`Liste des concessions illisible : ${liste.error.message}`);
    // Colonne créée par le script « six-ameliorations » : absente, aucune demande n'est en attente.
    const statuts = await (admin as unknown as SupabaseClient).from("concessions").select("id, statut").eq("statut", "en_attente");
    const attente = new Set(((statuts.error ? [] : statuts.data) ?? []).map((s: { id: string }) => s.id));
    const nombre = (r: { count: number | null; error: { message: string } | null }) => {
      if (r.error) throw new Error(`Compteurs illisibles : ${r.error.message}`);
      return r.count ?? 0;
    };
    const compter = { count: "exact", head: true } as const;
    const concessions = await Promise.all(
      liste.data.map(async (c): Promise<ConcessionGeree> => {
        const [membres, fermes, equipements, robots, interventions] = await Promise.all([
          admin.from("profiles").select("id", compter).eq("concession_id", c.id),
          admin.from("fermes").select("id", compter).eq("concession_id", c.id),
          admin.from("equipements").select("id", compter).eq("concession_id", c.id).not("name", "like", `%${SUFFIXE_SUPPRIME}`),
          admin.from("equipements").select("id", compter).eq("concession_id", c.id).not("name", "like", `%${SUFFIXE_SUPPRIME}`).in("category", ["Station de traite", "Robot de traite"]),
          admin.from("interventions").select("id", compter).eq("concession_id", c.id),
        ]);
        return {
          id: c.id,
          nom: c.name,
          adresse: c.address ?? "",
          telephone: c.phone ?? "",
          emailSecretariat: c.secretary_email ?? "",
          active: c.is_active,
          ...(attente.has(c.id) ? { enAttente: true } : {}),
          membres: nombre(membres),
          fermes: nombre(fermes),
          equipements: nombre(equipements),
          robots: nombre(robots),
          interventions: nombre(interventions),
        };
      }),
    );
    const maConcessionId = moi.data?.concession_id ?? "";
    const inspectee = inspection.data?.inspected_concession_id ?? null;
    return { concessions, maConcessionId, inspecteeId: inspectee && inspectee !== maConcessionId ? inspectee : null };
  });

/** Crée une concession et, si demandé, son premier compte admin ; si le compte échoue, la concession n'est pas gardée. */
export const creerConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => coordonnees.extend({ admin: compte.nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const creee = await admin
      .from("concessions")
      .insert({ name: data.nom, address: data.adresse, phone: data.telephone, secretary_email: data.emailSecretariat })
      .select("id")
      .single();
    if (creee.error) return echec("La concession n'a pas pu être créée", creee.error.message);
    // Créée par le Super-Admin : active tout de suite (les nouvelles inscriptions, elles, attendent son accord).
    const ouverte = await passerActive(admin, creee.data.id);
    if (ouverte) {
      await admin.from("concessions").delete().eq("id", creee.data.id);
      return echec("La concession n'a pas pu être créée", ouverte);
    }
    if (!data.admin) return { ok: true };
    const premier = await creerCompteRattache(admin, { ...data.admin, concessionId: creee.data.id, role: "admin" });
    if (!premier.ok) {
      const annulation = await admin.from("concessions").delete().eq("id", creee.data.id);
      if (annulation.error) console.error("super-admin: concession non annulée:", annulation.error.message);
      return { ok: false, erreur: `Rien n'a été créé. ${premier.erreur}` };
    }
    return { ok: true };
  });

/** Passe la concession « active » ; rend le message d'erreur, ou null (colonne absente comprise). */
async function passerActive(admin: Client, id: string): Promise<string | null> {
  const r = await (admin as unknown as SupabaseClient).from("concessions").update({ statut: "active" }).eq("id", id);
  if (!r.error || r.error.code === "42703" || r.error.code === "PGRST204") return null;
  console.error("super-admin: statut:", r.error.message);
  return r.error.message;
}

/** « Accepter » une nouvelle inscription : la concession s'ouvre (données, dictée, IA, e-mails). */
export const accepterConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const erreur = await passerActive(admin, data.id);
    return erreur ? echec("La concession n'a pas pu être acceptée", erreur) : { ok: true };
  });

export const modifierConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => coordonnees.extend({ id: uuid, active: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    if (!data.active && data.id === (await concessionDe(admin, context.userId))) {
      return { ok: false, erreur: "Vous ne pouvez pas suspendre votre propre concession." };
    }
    const maj = await admin
      .from("concessions")
      .update({ name: data.nom, address: data.adresse, phone: data.telephone, secretary_email: data.emailSecretariat, is_active: data.active })
      .eq("id", data.id)
      .select("id")
      .maybeSingle();
    if (maj.error) return echec("La concession n'a pas pu être modifiée", maj.error.message);
    if (!maj.data) return { ok: false, erreur: "Cette concession n'existe plus." };
    // Une concession suspendue ne se consulte plus : on quitte la visite en cours.
    if (!data.active) await admin.from("super_admins").update({ inspected_concession_id: null }).eq("inspected_concession_id", data.id);
    return { ok: true };
  });

const DOSSIERS = ["concession-logos", "technical-docs", "intervention-photos", "chat-photos"] as const;

/** Vide un dossier et ses sous-dossiers (les photos de la messagerie sont rangées par conversation). Faux au premier échec. */
async function viderDossier(admin: Client, dossier: string, chemin: string, profondeur = 0): Promise<boolean> {
  for (let tour = 0; tour < 50; tour++) {
    const contenu = await admin.storage.from(dossier).list(chemin, { limit: 1000 });
    if (contenu.error) {
      console.error(`super-admin: fichiers ${dossier} non listés:`, contenu.error.message);
      return false;
    }
    if (contenu.data.length === 0) return true;
    // Une entrée sans identifiant est un sous-dossier : il est vidé d'abord, puis disparaît de la liste.
    const sousDossiers = contenu.data.filter((f) => f.id === null);
    const fichiers = contenu.data.filter((f) => f.id !== null);
    if (sousDossiers.length > 0 && profondeur >= 6) return false;
    for (const d of sousDossiers) if (!(await viderDossier(admin, dossier, `${chemin}/${d.name}`, profondeur + 1))) return false;
    if (fichiers.length > 0) {
      const retrait = await admin.storage.from(dossier).remove(fichiers.map((f) => `${chemin}/${f.name}`));
      if (retrait.error) {
        console.error(`super-admin: fichiers ${dossier} non supprimés:`, retrait.error.message);
        return false;
      }
    } else if (sousDossiers.length === 0) return true;
  }
  return true;
}

/** Vide les dossiers de fichiers d'une concession (logo, PDF, photos, photos de la messagerie) ; un échec est journalisé sans bloquer. */
async function viderFichiers(admin: Client, concessionId: string) {
  for (const dossier of DOSSIERS) await viderDossier(admin, dossier, concessionId);
}

/** Supprime définitivement une concession : ses comptes, toutes ses données et ses fichiers. Le nom exact est exigé. */
export const supprimerConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid, nomConfirme: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    if (data.id === (await concessionDe(admin, context.userId))) return { ok: false, erreur: "Vous ne pouvez pas supprimer votre propre concession." };
    const concession = await admin.from("concessions").select("id, name").eq("id", data.id).maybeSingle();
    if (concession.error) return echec("Concession illisible", concession.error.message);
    if (!concession.data) return { ok: false, erreur: "Cette concession n'existe plus." };
    if (data.nomConfirme !== concession.data.name) return { ok: false, erreur: "Le nom saisi ne correspond pas exactement au nom de la concession." };

    // On ferme d'abord l'accès, pour que plus personne n'écrive pendant la suppression.
    const fermeture = await admin.from("concessions").update({ is_active: false }).eq("id", data.id);
    if (fermeture.error) return echec("La concession n'a pas pu être fermée avant suppression", fermeture.error.message);
    // Si elle était ouverte en visite, on en sort avant de la supprimer.
    await admin.from("super_admins").update({ inspected_concession_id: null }).eq("inspected_concession_id", data.id);
    const membres = await admin.from("profiles").select("id").eq("concession_id", data.id);
    if (membres.error) return echec("Les comptes de la concession sont illisibles", membres.error.message);
    for (const m of membres.data) {
      if (m.id === context.userId) continue;
      const retrait = await admin.auth.admin.deleteUser(m.id);
      if (retrait.error) return echec("Un compte n'a pas pu être supprimé, la concession reste suspendue", retrait.error.message);
    }
    // La suppression de la concession emporte ses fermes, équipements, interventions, pièces, documents et astreintes.
    const suppression = await admin.from("concessions").delete().eq("id", data.id);
    if (suppression.error) return echec("La concession n'a pas pu être supprimée, elle reste suspendue", suppression.error.message);
    await viderFichiers(admin, data.id);
    return { ok: true };
  });

/** Bascule la concession consultée par le Super-Admin ; null revient à sa propre concession. */
export const ouvrirConcession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: uuid.nullable() }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    let cible = data.id;
    if (cible) {
      const concession = await admin.from("concessions").select("id, is_active").eq("id", cible).maybeSingle();
      const statut = await (admin as unknown as SupabaseClient).from("concessions").select("statut").eq("id", cible).maybeSingle();
      if ((statut.data as { statut?: string } | null)?.statut === "en_attente") return { ok: false, erreur: "Acceptez cette demande avant d'ouvrir la concession." };
      if (concession.error) return echec("Concession illisible", concession.error.message);
      if (!concession.data) return { ok: false, erreur: "Cette concession n'existe plus." };
      if (!concession.data.is_active) return { ok: false, erreur: "Cette concession est suspendue : réactivez-la avant de l'ouvrir." };
      if (cible === (await concessionDe(admin, context.userId))) cible = null;
    }
    const maj = await admin.from("super_admins").update({ inspected_concession_id: cible }).eq("user_id", context.userId).select("user_id").maybeSingle();
    if (maj.error) return echec("La bascule n'a pas pu être enregistrée", maj.error.message);
    if (!maj.data) return { ok: false, erreur: "Votre compte n'est plus Super-Admin." };
    return { ok: true };
  });

export const listerUtilisateurs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ concessionId: uuid }).parse(d))
  .handler(async ({ data, context }): Promise<UtilisateurGere[]> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const profils = await admin.from("profiles").select("*").eq("concession_id", data.concessionId).order("created_at");
    if (profils.error) throw new Error(`Équipe illisible : ${profils.error.message}`);
    const ids = profils.data.map((p) => p.id);
    const roles = ids.length ? await admin.from("user_roles").select("user_id, role").in("user_id", ids) : null;
    if (roles?.error) throw new Error(`Rôles illisibles : ${roles.error.message}`);
    const parId = new Map((roles?.data ?? []).map((r) => [r.user_id, r.role]));
    return Promise.all(
      profils.data.map(async (p): Promise<UtilisateurGere> => {
        const auth = await admin.auth.admin.getUserById(p.id);
        return { id: p.id, nomComplet: p.full_name, email: auth.data.user?.email ?? "", role: parId.get(p.id) ?? "tech", actif: (p as unknown as { actif?: boolean }).actif !== false };
      }),
    );
  });

export const ajouterUtilisateur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => compte.extend({ concessionId: uuid, role: ROLES }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const concession = await admin.from("concessions").select("id").eq("id", data.concessionId).maybeSingle();
    if (concession.error || !concession.data) return { ok: false, erreur: "Cette concession n'existe plus." };
    return creerCompteRattache(admin, data);
  });

const utilisateur = z.object({ concessionId: uuid, id: uuid });

/** La cible doit appartenir à la concession indiquée, et ne peut pas être le Super-Admin lui-même. */
async function refusCible(admin: Client, moi: string, cible: z.infer<typeof utilisateur>): Promise<string | null> {
  if (cible.id === moi) return "Vous ne pouvez pas modifier ni supprimer votre propre compte.";
  const { compteProtege } = await import("./equipe-securite.server");
  if (await compteProtege(admin, cible.id)) return "Compte Super-Admin protégé.";
  if ((await concessionDe(admin, cible.id)) !== cible.concessionId) return "Cet utilisateur ne fait pas partie de cette concession.";
  return null;
}

export const changerRoleUtilisateur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => utilisateur.extend({ role: ROLES }).parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const refus = await refusCible(admin, context.userId, data);
    if (refus) return { ok: false, erreur: refus };
    const maj = await admin.from("user_roles").upsert({ user_id: data.id, role: data.role as "tech" }, { onConflict: "user_id" });
    return maj.error ? echec("Le rôle n'a pas pu être modifié", maj.error.message) : { ok: true };
  });

export const supprimerUtilisateur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => utilisateur.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const refus = await refusCible(admin, context.userId, data);
    if (refus) return { ok: false, erreur: refus };
    const { desactiverCompte } = await import("./equipe-securite.server");
    return desactiverCompte(admin, data.id, context.userId);
  });

export const reinitialiserMotDePasseUtilisateur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => utilisateur.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const refus = await refusCible(admin, context.userId, data);
    if (refus) return { ok: false, erreur: refus };
    const r = await admin.auth.admin.getUserById(data.id);
    if (r.error || !r.data.user?.email) return { ok: false, erreur: "E-mail du membre indisponible." };
    const envoi = await context.supabase.auth.resetPasswordForEmail(r.data.user.email, { redirectTo: "https://udderly-organized-service.lovable.app/reinitialiser-mot-de-passe" });
    return envoi.error ? { ok: false, erreur: "E-mail non envoyé. Réessayez." } : { ok: true };
  });

/** Ce qui serait effacé, affiché dans l'avertissement avant la suppression définitive. */
export const bilanSuppressionUtilisateur = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => utilisateur.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; bilan: BilanCompte } | { ok: false; erreur: string }> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const refus = await refusCible(admin, context.userId, data);
    if (refus) return { ok: false, erreur: refus };
    const { bilanCompte } = await import("./equipe-securite.server");
    return { ok: true, bilan: await bilanCompte(admin, data.id) };
  });

/** Efface pour de bon un compte déjà désactivé (Super-Admin seulement). */
export const supprimerDefinitivementUtilisateur = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => utilisateur.parse(d))
  .handler(async ({ data, context }): Promise<Resultat> => {
    const admin = await exigerSuperAdmin(context.supabase);
    const refus = await refusCible(admin, context.userId, data);
    if (refus) return { ok: false, erreur: refus };
    const { supprimerCompteDefinitivement } = await import("./equipe-securite.server");
    return supprimerCompteDefinitivement(admin, data.id, context.userId);
  });
