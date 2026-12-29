import { createFileRoute, Navigate } from "@tanstack/react-router";
import { ConseilPerformance } from "@/components/conseil-performance";
import { useStore } from "@/lib/store";

const DESCRIPTION = "Les conseils de performance de la concession, classés par ferme, avec les comptes-rendus envoyés.";

export const Route = createFileRoute("/_authenticated/conseil-performance")({
  head: () => ({
    meta: [
      { title: "Conseil de performance — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Conseil de performance — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Garde,
});

// Visible seulement aux comptes autorisés ; les conseils restent dans l'historique des fermes pour toute l'équipe.
function Garde() {
  const { profil } = useStore();
  return profil.conseil?.onglet ? <ConseilPerformance /> : <Navigate to="/" replace />;
}
