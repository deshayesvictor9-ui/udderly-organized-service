import { createFileRoute } from "@tanstack/react-router";
import { FormulaireIntervention } from "@/components/formulaire-intervention";
import { Introuvable } from "@/components/page";
import { useStore } from "@/lib/store";

export const Route = createFileRoute("/_authenticated/equipements/$equipementId_/intervention")({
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

function NouvelleIntervention() {
  const { equipementId } = Route.useParams();
  const { equipements } = useStore();
  const eq = equipements.find((e) => e.id === equipementId);
  if (!eq) return <Introuvable quoi="Équipement" />;
  // Une clé par robot : changer d'équipement repart du brouillon de ce robot.
  return <FormulaireIntervention key={equipementId} fermeId={eq.fermeId} equipementId={equipementId} />;
}
