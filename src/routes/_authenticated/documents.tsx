import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/documents")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s["q"] === "string" ? s["q"] : "",
    dossier: typeof s["dossier"] === "string" ? s["dossier"] : undefined,
    vue: s["vue"] === "liens" ? "liens" : undefined,
  }),
  beforeLoad: ({ search }) => { throw redirect({ to: "/parametres", search: { onglet: "docs", ...search }, statusCode: 301 }); },
});
