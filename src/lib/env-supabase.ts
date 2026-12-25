// Les fonctions serveur lisent SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY dans process.env. Netlify ne fournit
// que leurs équivalents VITE_*, figés à la compilation : on complète ce qui manque, sans jamais écraser.
// Réservé à ces deux valeurs publiques (déjà dans le navigateur) : une clé secrète ne doit jamais passer par VITE_*.
type Env = Record<string, string | undefined>;

export function completerEnvSupabase(
  env: Env,
  publiques: { url?: string | undefined; cle?: string | undefined },
): void {
  if (!env["SUPABASE_URL"] && publiques.url) env["SUPABASE_URL"] = publiques.url;
  if (!env["SUPABASE_PUBLISHABLE_KEY"] && publiques.cle)
    env["SUPABASE_PUBLISHABLE_KEY"] = publiques.cle;
}
