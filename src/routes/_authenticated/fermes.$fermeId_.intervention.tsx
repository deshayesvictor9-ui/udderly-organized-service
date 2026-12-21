import { createFileRoute } from "@tanstack/react-router";
import { FormulaireIntervention } from "@/components/formulaire-intervention";
import { Introuvable } from "@/components/page";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/_authenticated/fermes/$fermeId_/intervention")({
  head: () => ({
    meta: [
      { title: "Nouvelle intervention — Lait's Track" },
      { name: "description", content: "Saisie d'un dépannage ou d'une maintenance préventive, avec les pièces changées." },
      { property: "og:title", content: "Nouvelle intervention — Lait's Track" },
      { property: "og:description", content: "Saisie d'un dépannage ou d'une maintenance préventive, avec les pièces changées." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NouvelleIntervention,
});

/** Intervention « Autre (hors robot) » : rattachée à la ferme, sans équipement. */
function NouvelleIntervention() {
  const { fermeId } = Route.useParams();
  const { fermes } = useStore();
  if (!fermes.some((f) => f.id === fermeId)) return <Introuvable quoi="Ferme" />;
  return <FormulaireIntervention key={fermeId} fermeId={fermeId} equipementId={null} />;
}
