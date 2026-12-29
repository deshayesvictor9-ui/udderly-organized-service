import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { droitsSuppression, estSupprime, lireEtatAcces, SUFFIXE_SUPPRIME, type DroitsSuppression } from "./traite";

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

export type ResultatRestauration = { ok: true; nom: string; /** Le nom d'origine était déjà repris par un autre équipement. */ renomme: boolean } | { ok: false; erreur: string };

/**
 * Remet en service un équipement supprimé (le suffixe « (supprimé) » est retiré) : mêmes droits que la suppression,
 * donc Admin / Super-Admin, jamais en consultation. Son historique, ses pièces et ses garanties n'ont jamais bougé.
 * Si un équipement actif de la ferme porte déjà son nom, il revient sous « Nom (restauré) ».
 */
export async function restaurer(supabase: Client, userId: string, id: string): Promise<ResultatRestauration> {
  const droits = await droitsDe(supabase, userId);
  if (!droits.equipement) return { ok: false, erreur: "Seuls les admins peuvent restaurer un équipement." };
  const cible = await supabase.from("equipements").select("id, concession_id, ferme_id, name").eq("id", id).maybeSingle();
  if (cible.error || !cible.data) return { ok: false, erreur: "Équipement introuvable dans votre concession." };
  const actuel = cible.data.name;
  if (!estSupprime({ nom: actuel })) return { ok: true, nom: actuel, renomme: false };
  let nom = actuel;
  while (nom.endsWith(SUFFIXE_SUPPRIME)) nom = nom.slice(0, -SUFFIXE_SUPPRIME.length);
  const voisins = await supabase.from("equipements").select("name").eq("ferme_id", cible.data.ferme_id);
  if (voisins.error) return { ok: false, erreur: "La restauration a échoué. Réessayez." };
  const pris = new Set(voisins.data.map((v) => v.name.trim().toLocaleLowerCase("fr")));
  const origine = nom;
  for (let n = 1; pris.has(nom.trim().toLocaleLowerCase("fr")); n++) nom = `${origine} (restauré${n > 1 ? ` ${n}` : ""})`;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const maj = await supabaseAdmin.from("equipements").update({ name: nom }).eq("id", id).eq("concession_id", cible.data.concession_id).eq("name", actuel).select("id");
  if (maj.error || maj.data.length !== 1) {
    if (maj.error) console.error("restaurer:", maj.error.message);
    return { ok: false, erreur: "La restauration a échoué. Rechargez la fiche puis réessayez." };
  }
  return { ok: true, nom, renomme: nom !== origine };
}
