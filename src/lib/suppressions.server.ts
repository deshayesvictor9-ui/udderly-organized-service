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
export async function photosDesEquipements(admin: Client, equipementIds: string[], concessionId: string): Promise<string[]> {
  if (equipementIds.length === 0) return [];
  const lignes = await admin.from("interventions").select("photo_urls").in("equipement_id", equipementIds).eq("concession_id", concessionId).limit(10000);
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
 * Retire, juste avant la suppression d'une ferme ou d'un équipement, les contrôles qui y sont rattachés :
 * historique Optitraite, et entretiens compresseur pour une ferme (ils sont suivis par ferme, jamais par robot).
 * La base les retire aussi d'elle-même avec la ferme ou l'équipement : un échec ici est noté sans bloquer la suppression.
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
