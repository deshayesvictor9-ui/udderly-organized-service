import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { droitsSuppression, lireEtatAcces, type DroitsSuppression } from "./traite";

type Client = SupabaseClient<Database>;
const PHOTOS = "intervention-photos";

/**
 * Droits de suppression de l'appelant, lus avec ses propres droits : rôle admin dans `user_roles`, liste protégée
 * des Super-Admins, et aucune suppression pendant la consultation d'une concession cliente.
 */
export async function droitsDe(supabase: Client, userId: string): Promise<DroitsSuppression> {
  const [admin, superAdmin, acces] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("is_super_admin"),
    supabase.rpc("etat_acces"),
  ]);
  const etat = acces.error ? null : lireEtatAcces(acces.data);
  if (!etat || etat.suspendue) return { equipement: false, intervention: false, ferme: false };
  return droitsSuppression({ role: admin.data === true ? "admin" : "tech", superAdmin: superAdmin.data === true, inspection: etat.inspection });
}

/** Photos des interventions de ces équipements, à retirer du dossier après la suppression. */
export async function photosDesEquipements(admin: Client, equipementIds: string[], concessionId: string, /** Suppression d'une ferme : ses interventions hors robot comprises. */ fermeId?: string): Promise<string[]> {
  if (equipementIds.length === 0 && !fermeId) return [];
  const requete = admin.from("interventions").select("photo_urls").eq("concession_id", concessionId);
  const duRobot = equipementIds.length > 0 ? `equipement_id.in.(${equipementIds.join(",")})` : "";
  const lignes = await (fermeId ? requete.or([duRobot, `ferme_id.eq.${fermeId}`].filter(Boolean).join(",")) : requete.in("equipement_id", equipementIds)).limit(10000);
  if (lignes.error) {
    console.error("photosDesEquipements:", lignes.error.message);
    return [];
  }
  return lignes.data.flatMap((l) => l.photo_urls ?? []);
}

/** Retire les photos du dossier privé ; un échec ne bloque pas la suppression déjà faite. Jamais hors du dossier de la concession. */
export async function retirerPhotos(admin: Client, chemins: string[], concessionId: string): Promise<void> {
  const dansLeDossier = chemins.filter((c) => c.startsWith(`${concessionId}/`));
  for (let n = 0; n < dansLeDossier.length; n += 100) {
    const retrait = await admin.storage.from(PHOTOS).remove(dansLeDossier.slice(n, n + 100));
    if (retrait.error) console.error("retirerPhotos:", retrait.error.message);
  }
}

/**
 * Retire les contrôles rattachés à une ferme ou un équipement supprimé : historique Optitraite, et entretiens
 * compresseur pour une ferme (suivis par ferme, jamais par robot). La base les retire déjà d'elle-même en cascade
 * (aucune erreur de clé étrangère possible) ; ce passage, fait une fois la suppression réussie, garantit qu'il n'en
 * reste aucun sans jamais effacer l'historique d'une ferme ou d'un robot dont la suppression aurait échoué.
 */
export async function nettoyerControles(admin: Client, cible: { fermeId: string } | { equipementId: string }, concessionId: string): Promise<void> {
  const retraits =
    "fermeId" in cible
      ? await Promise.all([
          admin.from("optitraite_checks").delete().eq("ferme_id", cible.fermeId).eq("concession_id", concessionId),
          admin.from("compressor_service_checks").delete().eq("ferme_id", cible.fermeId).eq("concession_id", concessionId),
        ])
      : [await admin.from("optitraite_checks").delete().eq("equipement_id", cible.equipementId).eq("concession_id", concessionId)];
  for (const r of retraits) if (r.error) console.error("nettoyerControles:", r.error.message);
}
