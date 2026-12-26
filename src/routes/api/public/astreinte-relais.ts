import { createFileRoute } from "@tanstack/react-router";

// Appelée par le téléphone relais d'astreinte (MacroDroid) : le jeton ASTREINTE_RELAY_TOKEN est vérifié avant tout.
export const Route = createFileRoute("/api/public/astreinte-relais")({
  server: {
    handlers: {
      GET: async ({ request }) => (await import("@/lib/relais.server")).repondreRelais(request),
    },
  },
});
