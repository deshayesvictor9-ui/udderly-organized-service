import { createMiddleware } from "@tanstack/react-start";
import { bornerAttente } from "./reseau-borne";
import { preparerReseauSession } from "./session-locale";
import { supabase } from "@/integrations/supabase/client";

// Joint le jeton de session à chaque appel de fonction serveur ; le serveur le revalide (requireSupabaseAuth).
export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  preparerReseauSession();
  const { data } = await bornerAttente(supabase.auth.getSession());
  const token = data.session?.access_token;
  return next(token ? { headers: { Authorization: `Bearer ${token}` } } : {});
});
