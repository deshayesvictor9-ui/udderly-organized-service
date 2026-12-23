// Import du catalogue d'articles côté serveur : la table `parts_catalog` est réutilisée telle quelle. Les comptes ne peuvent
// écrire depuis le navigateur que le code-barres, la référence, le nom et les anciennes références : les colonnes
// facultatives (fournisseur, prix, stock…) passent donc par ici, après vérification du rôle et de la concession visible.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire } from "./a-faire.server";
import { CHAMPS_FACULTATIFS, type ArticleAEcrire, type ChampFacultatif, type LigneIgnoree } from "./catalogue-regles";

type Client = SupabaseClient<Database>;
type Erreur = { message: string; code?: string };
type Table = {
  select: (colonnes: string) => { eq: (c: string, v: string) => { in: (c: string, v: string[]) => PromiseLike<{ data: unknown; error: Erreur | null }>; limit: (n: number) => PromiseLike<{ error: Erreur | null }> } };
  upsert: (lignes: Record<string, unknown>[], options: { onConflict: string }) => { select: (colonnes: string) => PromiseLike<{ data: unknown; error: Erreur | null }> };
};
/** Les colonnes facultatives ne figurent pas dans les types générés : elles sont ajoutées par l'utilisateur. */
const table = () => (supabaseAdmin as unknown as { from: (t: string) => Table }).from("parts_catalog");

export type AccesImport = { etat: "ok"; concessionId: string } | { etat: "refuse" | "lecture-seule" | "indisponible" };

/** Admin, secrétariat ou Super-Admin, lu avec les droits de l'appelant ; jamais en consultation d'une concession cliente. */
export async function accesImport(supabase: Client, userId: string): Promise<AccesImport> {
  const [acces, admin, secretaire, superAdmin] = await Promise.all([
    accesAFaire(supabase),
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.rpc("has_role", { _user_id: userId, _role: "secretaire" }),
    supabase.rpc("is_super_admin"),
  ]);
  if (!acces) return { etat: "indisponible" };
  if (admin.data !== true && secretaire.data !== true && superAdmin.data !== true) return { etat: "refuse" };
  if (!acces.ecriture) return { etat: "lecture-seule" };
  return { etat: "ok", concessionId: acces.concessionId };
}

/** Colonnes facultatives réellement présentes dans la table (une lecture vide par colonne). */
export async function colonnesPresentes(concessionId: string): Promise<ChampFacultatif[]> {
  const essais = await Promise.all(CHAMPS_FACULTATIFS.map(async ({ champ }) => ({ champ, res: await table().select(champ).eq("concession_id", concessionId).limit(1) })));
  return essais.filter((e) => !e.res.error).map((e) => e.champ);
}

function raison(e: Erreur): string {
  if (e.code === "22P02") return "Nombre refusé par la base (la colonne attend peut-être un nombre entier)";
  if (e.code === "22003") return "Nombre trop grand pour la colonne";
  if (e.code === "23505") return "Référence ou code-barres déjà pris par une autre pièce";
  if (e.code === "PGRST204" || e.code === "42703") return "Colonne absente de la table catalogue";
  return `Refusée par la base${e.code ? ` (${e.code})` : ""}`;
}

export type ResultatLot = { crees: number; misAJour: number; erreurs: LigneIgnoree[] };
/** Essais d'écriture par lot : un lot refusé est recoupé en deux pour isoler les lignes fautives. */
const ESSAIS_MAX = 24;

/**
 * Écrit un lot : la fiche dont le code-barres existe dans la concession est mise à jour (même identifiant, anciennes
 * références intactes, nom gardé si le fichier n'en donne pas), les autres sont créées. Jamais de doublon.
 */
export async function ecrireLot(concessionId: string, articles: ArticleAEcrire[], champs: ChampFacultatif[]): Promise<ResultatLot> {
  const parCode = new Map(articles.map((a) => [a.codeBarres, a]));
  const codes = [...parCode.keys()];
  const existantes = new Map<string, { part_ref: string; part_name: string }>();
  for (let n = 0; n < codes.length; n += 100) {
    const lu = await table().select("barcode, part_ref, part_name").eq("concession_id", concessionId).in("barcode", codes.slice(n, n + 100));
    if (lu.error) {
      console.error("import catalogue (lecture):", lu.error.message);
      throw new Error("catalogue_indisponible");
    }
    for (const l of lu.data as { barcode: string; part_ref: string; part_name: string }[]) existantes.set(l.barcode, l);
  }
  const lignes = [...parCode.values()].map((a) => {
    const connue = existantes.get(a.codeBarres);
    return {
      article: a,
      connue: connue !== undefined,
      valeurs: {
        concession_id: concessionId,
        barcode: a.codeBarres,
        part_ref: connue ? connue.part_ref : a.reference,
        part_name: a.designation || (connue?.part_name ?? ""),
        ...Object.fromEntries(champs.map((c) => [c, a[c] ?? null])),
      } as Record<string, unknown>,
    };
  });
  const bilan: ResultatLot = { crees: 0, misAJour: 0, erreurs: [] };
  let essais = 0;
  async function ecrire(part: typeof lignes): Promise<void> {
    if (part.length === 0) return;
    essais++;
    const res = await table().upsert(part.map((l) => l.valeurs), { onConflict: "concession_id,barcode" }).select("id");
    if (!res.error) {
      for (const l of part) {
        if (l.connue) bilan.misAJour++;
        else bilan.crees++;
      }
      return;
    }
    if (part.length === 1 || essais >= ESSAIS_MAX) {
      console.error("import catalogue (écriture):", res.error.code, res.error.message);
      const motif = raison(res.error);
      bilan.erreurs.push(...part.map((l) => ({ ligne: l.article.ligne, reference: l.article.reference, raison: motif })));
      return;
    }
    const milieu = Math.ceil(part.length / 2);
    await ecrire(part.slice(0, milieu));
    await ecrire(part.slice(milieu));
  }
  await ecrire(lignes);
  return bilan;
}
