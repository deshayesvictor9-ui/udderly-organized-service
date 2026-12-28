import { startRun } from "@lovable.dev/workflows-sdk";
import { indexationPdf, indexationDocument } from "./workflows/indexation-pdf";
import { documentRestant } from "./indexation-file.server";
export async function demarrerIndexation(concession: string, revision: number) {
  try {
    await startRun(
      indexationPdf,
      { concession, revision },
      { idempotencyKey: `pdf:${concession}:${revision}`, signal: AbortSignal.timeout(8000) },
    );
  } catch (e) {
    console.error("Démarrage indexation:", e instanceof Error ? e.name : "échec");
    throw new Error(
      "La file est enregistrée, mais le démarrage a échoué. Publiez la nouvelle version puis cliquez sur Reprendre.",
    );
  }
}
async function demarrerDocument(
  concession: string,
  revision: number,
  document: string,
  segment: number,
) {
  await startRun(
    indexationDocument,
    { concession, revision, document, segment },
    { idempotencyKey: `doc:${document}:${revision}:${segment}`, signal: AbortSignal.timeout(8000) },
  );
}
export async function demarrerLot(concession: string, revision: number, documents: string[]) {
  await Promise.all(documents.map((id) => demarrerDocument(concession, revision, id, 0)));
  return { documents: documents.length };
}
export async function continuerDocument(
  concession: string,
  revision: number,
  document: string,
  segment: number,
) {
  if (await documentRestant(concession, document))
    await demarrerDocument(concession, revision, document, segment);
  return { verifie: true };
}
