import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { fermerCompteHorsLigne } from "@/lib/cache-hors-ligne";
import { useDesinscriptionPush } from "@/lib/push";
import { compteSurAppareil, fermerSessionLocale } from "@/lib/session-locale";

export function useDeconnexion() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter({ warn: false });
  const desinscrire = useDesinscriptionPush();

  // La page de connexion est préparée tant que le réseau est là : elle doit s'ouvrir même hors ligne.
  useEffect(() => {
    const connexion = router?.routesByPath?.["/auth"];
    if (connexion) void Promise.resolve(router.loadRouteChunk(connexion)).catch(() => undefined);
  }, [router]);

  return useCallback(async () => {
    await qc.cancelQueries();
    qc.clear();
    // Les données gardées sur l'appareil partent tout de suite, avant toute attente du réseau.
    const compte = await compteSurAppareil();
    if (compte) await fermerCompteHorsLigne(compte.id);
    // Tant que la session existe encore : cet appareil ne doit plus recevoir les messages de ce compte.
    await desinscrire().catch(() => undefined);
    await fermerSessionLocale();
    qc.clear();
    void navigate({ to: "/auth", replace: true });
  }, [qc, navigate, desinscrire]);
}
