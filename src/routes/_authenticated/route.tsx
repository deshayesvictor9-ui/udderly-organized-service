import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { AlerteRelaisSuperAdmin } from "@/components/alerte-relais";
import { AppHeader } from "@/components/app-header";
import { BandeauMiseAJour } from "@/components/bandeau-mise-a-jour";
import { BarreBasse } from "@/components/barre-basse";
import { AlerteRetourReseau } from "@/components/brouillons-attente";
import { InviteNotifications } from "@/components/chat";
import { FenetreNouveautes } from "@/components/nouveautes";
import { EnvoiRapportAuto } from "@/components/rapport-mail";
import { BandeauSuperAdmin } from "@/components/super-admin/bandeau";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { ARedonnerProvider } from "@/lib/a-redonner";
import { definirCompteBrouillons } from "@/lib/brouillon";
import { ChatProvider } from "@/lib/chat";
import { FileAttenteProvider } from "@/lib/file-attente";
import { MenuProvider, useMenu } from "@/lib/menu";
import { PreferencesProvider } from "@/lib/preferences";
import { demarrerServiceWorker } from "@/lib/service-worker";
import { compteSurAppareil } from "@/lib/session-locale";
import { StockCamionProvider } from "@/lib/stock-camion";
import { StoreProvider } from "@/lib/store";

// Tout ce qui est sous ce dossier exige d'être connecté. La session vit dans le navigateur,
// d'où ssr: false ; les données restent protégées côté base par les règles de concession.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Lu sur l'appareil, sans appel réseau : hors ligne ou en réseau faible, personne n'est renvoyé à la connexion.
    const compte = await compteSurAppareil();
    if (!compte) throw redirect({ to: "/auth" });
    await definirCompteBrouillons(compte.id).catch(() => undefined);
    return { userId: compte.id, email: compte.email };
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
  // Ouverture sans réseau, que les notifications soient activées ou non.
  useEffect(() => {
    let arreter: (() => void) | undefined;
    void demarrerServiceWorker().then((fin) => (arreter = fin));
    return () => arreter?.();
  }, []);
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
            <AlerteRelaisSuperAdmin />
            <AppHeader />
            <BandeauMiseAJour />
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
