import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useDesinscriptionPush } from "@/lib/push";

export function useDeconnexion() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const desinscrire = useDesinscriptionPush();
  return useCallback(async () => {
    await qc.cancelQueries();
    qc.clear();
    // Tant que la session existe encore : cet appareil ne doit plus recevoir les messages de ce compte.
    await desinscrire().catch(() => undefined);
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }, [qc, navigate, desinscrire]);
}
