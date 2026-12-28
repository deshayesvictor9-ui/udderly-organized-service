// Lecteur PDF R2 partagé par les traitements durables ; aucune indexation ne dépend du navigateur.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { cleAutorisee } from "./documents-regles";
import { accesDocuments, prefixeDe } from "./documents.server";
import { configurationR2, lireR2, type ConfigurationR2 } from "./r2.server";

type Client = SupabaseClient<Database>;

/** Jusqu'à cette taille le PDF est lu d'un bloc ; au-delà, seulement les parties nécessaires. */
const LECTURE_ENTIERE = 4 * 1024 * 1024;
export const TAILLE_PDF_MAX = 160 * 1024 * 1024;
const TRANCHE = 512 * 1024;

export type FichierIndexe = {
  chemin: string;
  taille: number;
  etat: "en_cours" | "ok" | "sans_texte";
  pages: number;
};
export type ResultatIndexation =
  | {
      ok: true;
      /** Page où reprendre ; null : fichier terminé. */ suivante: number | null;
      pages: number;
      morceaux: number;
      dejaAJour?: boolean;
      sansSens?: boolean;
    }
  | { ok: false; erreur: string };

export class BaseIndexAbsente extends Error {}

function verifier(erreur: { code?: string; message: string } | null, quoi: string): void {
  if (!erreur) return;
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(erreur.code ?? ""))
    throw new BaseIndexAbsente();
  console.error(`indexation (${quoi}):`, erreur.message);
  throw new Error("indexation_indisponible");
}

/** Fichiers déjà indexés de la concession affichée, lus avec les droits de l'appelant. */
export async function fichiersIndexes(supabase: Client): Promise<FichierIndexe[]> {
  const tout: FichierIndexe[] = [];
  for (let debut = 0; debut < 20_000; debut += 1000) {
    const lu = await (supabase as unknown as SupabaseClient)
      .from("documents_ia_fichiers")
      .select("chemin, taille, etat, pages")
      .order("chemin")
      .range(debut, debut + 999);
    verifier(lu.error, "liste");
    tout.push(...((lu.data ?? []) as FichierIndexe[]));
    if ((lu.data ?? []).length < 1000) break;
  }
  return tout;
}

type Pdf = { pages: number; texte: (page: number) => Promise<string>; fermer: () => Promise<void> };

export async function ouvrirPdf(
  config: ConfigurationR2,
  prefixe: string,
  cle: string,
  taille: number,
  signal?: AbortSignal,
  etag?: string,
): Promise<Pdf> {
  const { getResolvedPDFJS } = await import("unpdf");
  const pdfjs = await getResolvedPDFJS();
  const options = { isEvalSupported: false, useSystemFonts: true, verbosity: 0 };
  let tache: ReturnType<typeof pdfjs.getDocument>;
  if (taille <= LECTURE_ENTIERE) {
    tache = pdfjs.getDocument({
      ...options,
      data: await lireR2(config, prefixe, cle, undefined, signal, etag),
    });
  } else {
    let echec: (e: unknown) => void = () => {};
    const enEchec = new Promise<never>((_, rejeter) => (echec = rejeter));
    class Tranches extends pdfjs.PDFDataRangeTransport {
      override requestDataRange(debut: number, fin: number) {
        lireR2(config, prefixe, cle, { debut, fin }, signal, etag).then(
          (octets) => this.onDataRange(debut, octets),
          echec,
        );
      }
    }
    tache = pdfjs.getDocument({
      ...options,
      range: new Tranches(taille, null),
      rangeChunkSize: TRANCHE,
      disableAutoFetch: true,
      disableStream: true,
    });
    const document = await Promise.race([tache.promise, enEchec]);
    return lecteur(document, () => tache.destroy(), enEchec);
  }
  return lecteur(await tache.promise, () => tache.destroy());
}

type Document = {
  numPages: number;
  getPage: (
    n: number,
  ) => Promise<{ getTextContent: () => Promise<{ items: object[] }>; cleanup: () => unknown }>;
};

function lecteur(document: Document, fermer: () => Promise<void>, enEchec?: Promise<never>): Pdf {
  return {
    pages: document.numPages,
    fermer,
    async texte(n) {
      const lire = async () => {
        const page = await document.getPage(n);
        const contenu = await page.getTextContent();
        page.cleanup();
        return contenu.items
          .map((i) =>
            "str" in i ? `${String(i.str)}${"hasEOL" in i && i.hasEOL ? "\n" : " "}` : "",
          )
          .join("");
      };
      return enEchec ? Promise.race([lire(), enEchec]) : lire();
    },
  };
}

// Legacy entry kept for access tests; indexing now goes exclusively through the persistent queue.
export async function indexerPdf(
  supabase: Client,
  userId: string,
  demande: { cle: string; page: number; forcer: boolean },
  _cleIa?: string,
  _outils?: unknown,
): Promise<ResultatIndexation> {
  const acces = await accesDocuments(supabase, userId);
  if (!acces?.admin) return { ok: false, erreur: "Réservé aux administrateurs." };
  const config = configurationR2();
  const prefixe = config ? await prefixeDe(acces.concessionId) : null;
  if (!prefixe || !cleAutorisee(demande.cle, prefixe))
    return { ok: false, erreur: "Ce document n'est pas accessible." };
  return { ok: false, erreur: "Utilisez la préparation de l’indexation en arrière-plan." };
}
