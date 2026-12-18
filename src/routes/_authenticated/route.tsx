import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { AppHeader } from "@/components/app-header";
import { BandeauSuperAdmin } from "@/components/super-admin/bandeau";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { supabase } from "@/integrations/supabase/client";
import { PreferencesProvider } from "@/lib/preferences";
import { StoreProvider } from "@/lib/store";

// Tout ce qui est sous ce dossier exige d'être connecté. La session vit dans le navigateur,
// d'où ssr: false ; les données restent protégées côté base par les règles de concession.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { userId: data.user.id, email: data.user.email ?? "" };
  },
  component: Espace,
});

function Espace() {
  const deconnexion = useDeconnexion();
  const { userId } = Route.useRouteContext();
  return (
    <PreferencesProvider userId={userId}>
      <StoreProvider userId={userId} onDeconnexion={() => void deconnexion()}>
        {/* Le bandeau Super-Admin et l'en-tête restent ensemble en haut de l'écran. */}
        <div className="sticky top-0 z-40">
          <BandeauSuperAdmin />
          <AppHeader />
        </div>
        <Outlet />
      </StoreProvider>
    </PreferencesProvider>
  );
}
