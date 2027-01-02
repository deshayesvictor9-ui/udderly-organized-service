import { createFileRoute } from "@tanstack/react-router";

// Même adresse, utilisable même quand le site publié demande une connexion : le jeton PLANNING_IMPORT_TOKEN est vérifié avant tout.
export const Route = createFileRoute("/api/public/import-planning")({
  server: {
    handlers: {
      POST: async ({ request }) => (await import("@/lib/planning.server")).repondreImportPlanning(request),
    },
  },
});
