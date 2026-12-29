import { createWorkflow, defineSchedule, hourly } from "@lovable.dev/workflows-sdk";
import { z } from "zod";
import { verifierAlertesRelais } from "../../relais-supervision.server";

export const supervisionRelais = createWorkflow({
  id: "supervision-relais",
  version: "v1",
  description: "Surveille le relais téléphonique d'astreinte et alerte le Super-Admin s'il ne confirme pas le bon numéro.",
  input: z.object({}),
}).handler(async (ctx) => {
  return ctx.step("verifier-relais", () => verifierAlertesRelais(), {
    timeout: 120000,
    retry: { maxAttempts: 2, backoff: "exponential", baseMs: 5000 },
    meta: {
      title: "Vérifier les relais",
      description:
        "Contrôle le relais de chaque concession. Envoie au Super-Admin une notification et un e-mail, une seule fois par alerte et par jour de garde.",
    },
  });
});

export const passageRelais = defineSchedule({
  id: "supervision-relais-horaire",
  workflow: supervisionRelais,
  cadence: hourly(),
  timeZone: "Europe/Paris",
  input: {},
  overlapPolicy: "skip",
});
