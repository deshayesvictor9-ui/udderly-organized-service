import { createFileRoute } from "@tanstack/react-router";

// Appelée par l'automatisation qui reçoit le planning PDF : le jeton PLANNING_IMPORT_TOKEN est vérifié avant tout.
export const Route = createFileRoute("/api/import-planning")({
  server: {
    handlers: {
      POST: async ({ request }) => (await import("@/lib/planning.server")).repondreImportPlanning(request),
    },
  },
});
