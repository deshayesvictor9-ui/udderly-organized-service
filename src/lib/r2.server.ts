// Stockage Cloudflare R2 des manuels et schémas. Les clés R2_* sont lues ici seulement et ne quittent jamais le serveur.
// Chaque fonction reçoit le dossier de la concession (lu en base, jamais du navigateur) et refuse d'en sortir.
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, S3Client, type ListObjectsV2CommandOutput } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { cleAutorisee, disposition, normaliserPrefixe, typeAffichable, type FichierDocument } from "./documents-regles";

/** Durée de validité d'un lien de document. */
export const DUREE_LIEN_S = 5 * 60;
const PAGES_MAX = 20;
const DELAI_MS = 20_000;

export type ConfigurationR2 = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string };
export type ListeR2 = { fichiers: FichierDocument[]; dossiersVides: string[]; /** Plus de 20 000 fichiers : la liste est coupée. */ tronque: boolean };

/** null tant qu'une des quatre variables manque : « Stockage documents non configuré ». */
export function configurationR2(): ConfigurationR2 | null {
  const lire = (nom: string) => process.env[nom]?.trim() ?? "";
  const endpoint = lire("R2_ENDPOINT");
  const bucket = lire("R2_BUCKET");
  const accessKeyId = lire("R2_ACCESS_KEY_ID");
  const secretAccessKey = lire("R2_SECRET_ACCESS_KEY");
  return endpoint && bucket && accessKeyId && secretAccessKey ? { endpoint, bucket, accessKeyId, secretAccessKey } : null;
}

function client(c: ConfigurationR2): S3Client {
  // Cloudflare affiche parfois l'adresse avec le nom du stockage à la fin : seule l'origine est gardée.
  const endpoint = new URL(c.endpoint.includes("://") ? c.endpoint : `https://${c.endpoint}`).origin;
  return new S3Client({
    region: "auto",
    maxAttempts: 1,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // R2 ne prend pas en charge les sommes de contrôle ajoutées d'office par le SDK.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export async function listerR2(config: ConfigurationR2, prefixe: string): Promise<ListeR2> {
  // Un dossier vide ou douteux listerait le stockage entier : refus.
  if (normaliserPrefixe(prefixe) !== prefixe) throw new Error("dossier_invalide");
  const s3 = client(config);
  const fichiers: FichierDocument[] = [];
  const dossiersVides: string[] = [];
  let suite: string | undefined;
  let pages = 0;
  const signal = AbortSignal.timeout(10_000);
  do {
    const page: ListObjectsV2CommandOutput = await s3.send(new ListObjectsV2Command({ Bucket: config.bucket, Prefix: prefixe, ...(suite ? { ContinuationToken: suite } : {}) }), { abortSignal: signal });
    for (const objet of page.Contents ?? []) {
      const cle = objet.Key ?? "";
      if (!cle.startsWith(prefixe)) continue;
      const chemin = cle.slice(prefixe.length);
      // Les « dossiers » créés depuis Cloudflare sont des objets vides terminés par « / ».
      if (cle.endsWith("/")) {
        const dossier = chemin.slice(0, -1);
        if (dossier && cleAutorisee(cle.slice(0, -1), prefixe)) dossiersVides.push(dossier);
        continue;
      }
      const nom = chemin.slice(chemin.lastIndexOf("/") + 1);
      // Fichiers cachés (.DS_Store…) et clés qu'on refuserait d'ouvrir.
      if (nom.startsWith(".") || !cleAutorisee(cle, prefixe)) continue;
      fichiers.push({ cle, chemin, nom, taille: objet.Size ?? 0, date: objet.LastModified?.toISOString() ?? null, etag: objet.ETag ?? "" });
    }
    suite = page.IsTruncated ? page.NextContinuationToken : undefined;
    pages += 1;
  } while (suite && pages < PAGES_MAX);
  return { fichiers, dossiersVides, tronque: Boolean(suite) };
}

/** Lien temporaire (5 minutes) vers un fichier ; null si la clé n'est pas dans le dossier de la concession. */
export async function signerR2(config: ConfigurationR2, prefixe: string, cle: string, telecharger: boolean): Promise<string | null> {
  if (!cleAutorisee(cle, prefixe)) return null;
  const nom = cle.slice(cle.lastIndexOf("/") + 1);
  const type = typeAffichable(nom);
  const commande = new GetObjectCommand({ Bucket: config.bucket, Key: cle, ResponseContentDisposition: disposition(nom, telecharger), ...(type ? { ResponseContentType: type } : {}) });
  return getSignedUrl(client(config), commande, { expiresIn: DUREE_LIEN_S });
}

/** Taille d'un fichier du dossier de la concession ; null : hors du dossier. */
export async function tailleR2(config: ConfigurationR2, prefixe: string, cle: string): Promise<number | null> {
  if (!cleAutorisee(cle, prefixe)) return null;
  const tete = await client(config).send(new HeadObjectCommand({ Bucket: config.bucket, Key: cle }), { abortSignal: AbortSignal.timeout(DELAI_MS) });
  return tete.ContentLength ?? 0;
}

/** Contenu d'un fichier (ou d'une tranche d'octets), lu par le serveur pour l'indexation ; refus hors du dossier. */
export async function lireR2(config: ConfigurationR2, prefixe: string, cle: string, tranche?: { debut: number; fin: number }, signal?: AbortSignal, etag?: string): Promise<Uint8Array> {
  if (!cleAutorisee(cle, prefixe)) throw new Error("fichier_hors_dossier");
  const commande = new GetObjectCommand({ Bucket: config.bucket, Key: cle, ...(etag ? { IfMatch: etag } : {}), ...(tranche ? { Range: `bytes=${tranche.debut}-${tranche.fin - 1}` } : {}) });
  const objet = await client(config).send(commande, { abortSignal: signal ?? AbortSignal.timeout(DELAI_MS * 2) });
  if (!objet.Body) throw new Error("fichier_vide");
  return objet.Body.transformToByteArray();
}

/** Cause lisible d'un échec, sans rien révéler des clés. */
export function causeR2(e: unknown): string {
  const nom = e instanceof Error ? e.name : "";
  const statut = (e as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
  if (nom === "NoSuchBucket") return "Le stockage indiqué dans R2_BUCKET est introuvable chez Cloudflare.";
  if (nom === "InvalidAccessKeyId" || nom === "SignatureDoesNotMatch" || statut === 401) return "La clé d'accès Cloudflare n'est pas reconnue (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY).";
  if (nom === "AccessDenied" || statut === 403) return "Cloudflare refuse l'accès : vérifiez les droits de la clé sur ce stockage.";
  return "Le stockage Cloudflare ne répond pas. Réessayez.";
}
