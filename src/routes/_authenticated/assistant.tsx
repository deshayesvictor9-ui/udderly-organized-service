import { createFileRoute } from "@tanstack/react-router";
import { Assistant } from "@/components/assistant";
import { Page } from "@/components/page";

const DESCRIPTION = "Assistant de dépannage des robots de traite : documents techniques, historique de l'atelier et réponses sourcées.";

export const Route = createFileRoute("/_authenticated/assistant")({
  // `c` : conversation ouverte.
  validateSearch: (search: Record<string, unknown>): { c?: string } => {
    const c = search["c"];
    return typeof c === "string" && /^[0-9a-f-]{36}$/i.test(c) ? { c } : {};
  },
  head: () => ({
    meta: [
      { title: "IA Dépannage — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "IA Dépannage — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PageAssistant,
});

function PageAssistant() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <Page className="pb-28 lg:pb-10">
      <Assistant conversationId={c ?? null} ouvrir={(id) => void navigate({ to: ".", search: id ? { c: id } : {} })} />
    </Page>
  );
}
