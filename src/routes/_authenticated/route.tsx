import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { BarreBasse } from "@/components/barre-basse";
import { AlerteRetourReseau } from "@/components/brouillons-attente";
import { InviteNotifications } from "@/components/chat";
import { FenetreNouveautes } from "@/components/nouveautes";
import { EnvoiRapportAuto } from "@/components/rapport-mail";
import { BandeauSuperAdmin } from "@/components/super-admin/bandeau";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { supabase } from "@/integrations/supabase/client";
import { ARedonnerProvider } from "@/lib/a-redonner";
import { ChatProvider } from "@/lib/chat";
import { FileAttenteProvider } from "@/lib/file-attente";
import { MenuProvider, useMenu } from "@/lib/menu";
import { PreferencesProvider } from "@/lib/preferences";
import { StockCamionProvider } from "@/lib/stock-camion";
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

/** Le stock camion n'est chargé que si son onglet est affiché dans le menu de ce compte, ou si sa page est ouverte. */
function StockCamion({ children }: { children: ReactNode }) {
  const { visibles } = useMenu();
  const surPage = useLocation({ select: (l) => l.pathname }) === "/stock-camion";
  return <StockCamionProvider actif={surPage || visibles.includes("stock-camion")}>{children}</StockCamionProvider>;
}

function Espace() {
  const deconnexion = useDeconnexion();
  const { userId } = Route.useRouteContext();
  return (
    <PreferencesProvider userId={userId}>
      <StoreProvider userId={userId} onDeconnexion={() => void deconnexion()}>
        {/* La messagerie entoure l'en-tête (pastille des non lus) et toutes les pages. */}
        <FileAttenteProvider userId={userId}>
        <ChatProvider userId={userId}>
        <ARedonnerProvider>
        <MenuProvider userId={userId}>
        <StockCamion>
          {/* Le bandeau Super-Admin et l'en-tête restent ensemble en haut de l'écran. */}
          <div className="sticky top-0 z-40">
            <BandeauSuperAdmin />
            <AppHeader />
          </div>
          <Outlet />
          <InviteNotifications />
          <FenetreNouveautes userId={userId} />
          <AlerteRetourReseau />
          <EnvoiRapportAuto />
          {/* Téléphone et tablette : 4 onglets et le « + » à portée de pouce. */}
          <BarreBasse />
        </StockCamion>
        </MenuProvider>
        </ARedonnerProvider>
        </ChatProvider>
        </FileAttenteProvider>
      </StoreProvider>
    </PreferencesProvider>
  );
}
