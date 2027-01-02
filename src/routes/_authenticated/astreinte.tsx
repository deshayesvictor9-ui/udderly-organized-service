import { createFileRoute } from "@tanstack/react-router";
import { FeuilleAstreinte, type ReglageFeuille } from "@/components/feuille-astreinte";
import { Page } from "@/components/page";

const DESCRIPTION = "Feuille d'astreinte par technicien : heures hors 8h–17h et week-end, totaux, PDF et envoi au secrétariat.";
const estDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const Route = createFileRoute("/_authenticated/astreinte")({
  validateSearch: (s: Record<string, unknown>): { du?: string; au?: string; tech?: string } => ({
    ...(estDate(s["du"]) ? { du: s["du"] } : {}),
    ...(estDate(s["au"]) ? { au: s["au"] } : {}),
    ...(typeof s["tech"] === "string" && s["tech"] ? { tech: s["tech"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Feuille d'astreinte — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Feuille d'astreinte — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PageAstreinte,
});

function PageAstreinte() {
  const recherche = Route.useSearch();
  const naviguer = Route.useNavigate();
  const regler = (search: ReglageFeuille) => void naviguer({ to: ".", search, replace: true });
  return (
    <Page className="max-w-4xl">
      <FeuilleAstreinte recherche={recherche} regler={regler} />
    </Page>
  );
}
