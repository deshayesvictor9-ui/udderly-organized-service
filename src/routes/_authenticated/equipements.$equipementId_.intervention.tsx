import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FormulaireIntervention } from "@/components/formulaire-intervention";
import { Introuvable } from "@/components/page";
import { listerBrouillons } from "@/lib/brouillon";
import { useStore } from "@/lib/store";
import { estSupprime } from "@/lib/traite";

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
  const { tousEquipements } = useStore();
  const eq = tousEquipements.find((e) => e.id === equipementId);
  // Robot supprimé : seul un brouillon commencé avant la suppression reste ouvrable.
  const [aBrouillon] = useState(() => listerBrouillons().some((b) => b.equipementId === equipementId));
  if (!eq || (estSupprime(eq) && !aBrouillon)) return <Introuvable quoi="Équipement" />;
  // Une clé par robot : changer d'équipement repart du brouillon de ce robot.
  return <FormulaireIntervention key={equipementId} fermeId={eq.fermeId} equipementId={equipementId} />;
}
