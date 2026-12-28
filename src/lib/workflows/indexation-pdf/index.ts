import { createWorkflow } from "@lovable.dev/workflows-sdk";
import { z } from "zod";
import {
  traiterTranche,
  planifierDocument,
  lotsFile,
  disponibleDocument,
} from "../../indexation-file.server";
import { demarrerLot, continuerDocument } from "../../indexation-demarrage.server";
export const indexationPdf = createWorkflow({
  id: "indexation-pdf",
  version: "v1",
  description: "Distribue les PDF sélectionnés de la concession vers leurs traitements durables.",
  input: z.object({ concession: z.string().uuid(), revision: z.number().int() }),
}).handler(async (ctx) => {
  const lots = await ctx.step("lister-file", () => lotsFile(ctx.input.concession), {
    timeout: 15000,
    retry: { maxAttempts: 3, backoff: "exponential", baseMs: 1000 },
    meta: {
      title: "Lire les documents",
      description:
        "Lit les PDF en attente de cette concession. Ne lance rien lorsque la file est en pause.",
    },
  });
  for (const lot of lots)
    await ctx.step(
      `lot-${lot.id}`,
      () => demarrerLot(ctx.input.concession, ctx.input.revision, lot.fichiers),
      {
        timeout: 15000,
        retry: { maxAttempts: 3, backoff: "exponential", baseMs: 1000 },
        meta: {
          title: "Lancer les PDF",
          description:
            "Démarre le traitement durable des PDF de la concession. Un fichier en erreur ne bloque pas les autres.",
          group: { id: "lots-pdf", label: "Documents à indexer" },
        },
      },
    );
  return { documents: lots.reduce((n, l) => n + l.fichiers.length, 0) };
});
export const indexationDocument = createWorkflow({
  id: "indexation-document",
  version: "v1",
  description: "Indexe un PDF par tranches avec reprise et remplacement complet du texte.",
  input: z.object({
    concession: z.string().uuid(),
    revision: z.number().int(),
    document: z.string().uuid(),
    segment: z.number().int(),
  }),
}).handler(async (ctx) => {
  const disponible = await ctx.step(
    "lire-disponibilite",
    () => disponibleDocument(ctx.input.concession, ctx.input.document),
    {
      timeout: 15000,
      retry: { maxAttempts: 2, backoff: "exponential", baseMs: 1000 },
      meta: {
        title: "Vérifier le fichier",
        description: "Vérifie si un autre traitement travaille déjà sur le même PDF.",
      },
    },
  );
  await ctx.sleepUntil(disponible, {
    id: "attendre-disponibilite",
    meta: {
      title: "Attendre la disponibilité",
      description:
        "Attend seulement si le PDF est déjà en cours de traitement, pour éviter deux lectures simultanées.",
    },
  });
  const tranches = await ctx.step(
    "preparer-pdf",
    () => planifierDocument(ctx.input.concession, ctx.input.document),
    {
      timeout: 15000,
      retry: { maxAttempts: 2, backoff: "fixed", baseMs: 31000 },
      meta: {
        title: "Préparer le PDF",
        description:
          "Lit les premières pages du PDF et sa progression enregistrée. Refuse les fichiers hors de la concession et ne traite rien pendant une pause.",
      },
    },
  );
  for (const tranche of tranches)
    await ctx.step(
      `tranche-${tranche.id}`,
      () => traiterTranche(ctx.input.concession, ctx.input.document),
      {
        timeout: 15000,
        retry: { maxAttempts: 2, backoff: "fixed", baseMs: 31000 },
        meta: {
          title: "Indexer les pages",
          description:
            "Lit les pages suivantes du PDF. Conserve la dernière page enregistrée et les textes des autres documents ; après deux échecs, affiche le motif.",
          group: { id: "pages-pdf", label: "Pages du PDF" },
        },
      },
    );
  await ctx.step(
    "verifier-suite",
    () =>
      continuerDocument(
        ctx.input.concession,
        ctx.input.revision,
        ctx.input.document,
        ctx.input.segment + 1,
      ),
    {
      timeout: 15000,
      retry: { maxAttempts: 3, backoff: "exponential", baseMs: 1000 },
      meta: {
        title: "Vérifier la progression",
        description:
          "Reprend les pages restantes si la lecture a été écourtée. Ne relance ni un fichier terminé ni une file en pause.",
      },
    },
  );
  return { tranches: tranches.length };
});
