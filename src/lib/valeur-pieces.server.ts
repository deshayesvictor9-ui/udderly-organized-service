// Valeur des pièces posées (Stats) : qui a le droit de la voir, et les tarifs du catalogue qui servent au calcul.
// Le droit est toujours décidé ici, jamais par le navigateur ; la case « Voir valeur des pièces » est la colonne
// `profiles.voir_valeur_pieces`, écrite par les administrateurs seulement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { voitValeurPieces } from "./traite";

type Client = SupabaseClient<Database>;
// La colonne est créée par le propriétaire et ne figure pas dans les types générés.
const base = supabaseAdmin as unknown as SupabaseClient;
type Erreur = { code?: string; message: string } | null;
const colonneAbsente = (e: Erreur) => e?.code === "42703" || e?.code === "PGRST204";

type LigneDroit = { id: string; full_name: string | null; voir_valeur_pieces?: boolean | null };

/** Profils avec leur case ; `colonne` faux tant que la colonne n'existe pas (on retombe alors sur le nom). */
async function lireProfils(filtre: { id: string } | { concessionId: string }): Promise<{ colonne: boolean; lignes: LigneDroit[] }> {
  const lire = (colonnes: string) => {
    const requete = base.from("profiles").select(colonnes);
    return "id" in filtre ? requete.eq("id", filtre.id) : requete.eq("concession_id", filtre.concessionId);
  };
  const complet = await lire("id, full_name, voir_valeur_pieces");
  if (!complet.error) return { colonne: true, lignes: (complet.data ?? []) as unknown as LigneDroit[] };
  if (!colonneAbsente(complet.error)) throw new Error(complet.error.message);
  const simple = await lire("id, full_name");
  if (simple.error) throw new Error(simple.error.message);
  return { colonne: false, lignes: (simple.data ?? []) as unknown as LigneDroit[] };
}

/** Le compte connecté peut-il voir la valeur des pièces ? Rôles lus avec ses propres droits. */
export async function droitValeurPieces(supabase: Client, userId: string): Promise<boolean> {
  const [admin, superAdmin] = await Promise.all([supabase.rpc("has_role", { _user_id: userId, _role: "admin" }), supabase.rpc("is_super_admin")]);
  if (admin.data === true || superAdmin.data === true) return true;
  // Technicien ou conseiller : seulement avec la case « Voir valeur des pièces » (lue sur le rôle réel du compte).
  const lu = await supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle();
  const role = (lu.data?.role ?? "") as string;
  if (role !== "tech" && role !== "conseiller_performance") return false;
  const { colonne, lignes } = await lireProfils({ id: userId });
  const moi = lignes[0];
  if (!moi) return false;
  return voitValeurPieces({ role, superAdmin: false, nomComplet: moi.full_name ?? "", ...(colonne ? { valeurPieces: moi.voir_valeur_pieces === true } : {}) });
}

/** Tarifs € HT du catalogue de la concession visible, lus avec les droits du compte (cloisonnement par la base). */
export async function lireTarifs(supabase: Client): Promise<[string, number][]> {
  const PAGE = 1000;
  const tarifs: [string, number][] = [];
  for (let debut = 0; debut < 200_000; debut += PAGE) {
    const page = await (supabase as unknown as SupabaseClient).rpc("infos_catalogue", { p_debut: debut, p_fin: debut + PAGE - 1 });
    if (page.error) {
      // Catalogue sans colonne de prix : toutes les pièces sont « sans tarif », le calcul n'est pas bloqué.
      if (colonneAbsente(page.error) || page.error.code === "PGRST202" || page.error.code === "42883") return [];
      throw new Error(page.error.message);
    }
    for (const l of (page.data ?? []) as { part_ref: string; prix_ht: number | null }[]) {
      const prix = Number(l.prix_ht);
      if (l.part_ref && l.prix_ht !== null && Number.isFinite(prix)) tarifs.push([l.part_ref, prix]);
    }
    if ((page.data ?? []).length < PAGE) break;
  }
  return tarifs;
}

/** Case de chaque technicien de la concession ; les autres rôles n'ont pas de case. */
export async function droitsValeurDe(concessionId: string): Promise<{ colonne: boolean; droits: Record<string, boolean> }> {
  const { colonne, lignes } = await lireProfils({ concessionId });
  const ids = lignes.map((l) => l.id);
  const roles = ids.length ? await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids) : { data: [], error: null };
  if (roles.error) throw new Error(roles.error.message);
  const roleDe = new Map((roles.data ?? []).map((r) => [r.user_id, r.role as string]));
  const droits: Record<string, boolean> = {};
  for (const l of lignes) {
    const role = roleDe.get(l.id);
    if (role !== "tech" && role !== "conseiller_performance") continue;
    droits[l.id] = voitValeurPieces({ role, superAdmin: false, nomComplet: l.full_name ?? "", ...(colonne ? { valeurPieces: l.voir_valeur_pieces === true } : {}) });
  }
  return { colonne, droits };
}

/** Coche ou décoche la case d'un membre de cette concession. "absente" : la colonne n'existe pas encore. */
export async function ecrireDroitValeur(concessionId: string, membreId: string, actif: boolean): Promise<"ok" | "inconnu" | "absente"> {
  const maj = await base.from("profiles").update({ voir_valeur_pieces: actif }).eq("id", membreId).eq("concession_id", concessionId).select("id");
  if (colonneAbsente(maj.error)) return "absente";
  if (maj.error) throw new Error(maj.error.message);
  return (maj.data ?? []).length === 1 ? "ok" : "inconnu";
}
