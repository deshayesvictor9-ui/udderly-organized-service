// « Indexer pour l'IA » : le serveur lit un PDF resté sur R2, en extrait le texte page par page et l'enregistre en
// morceaux. Un gros fichier est traité en plusieurs appels (l'écran enchaîne les pages suivantes).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { vectoriser } from "./assistant-gemini.server";
import { decouperPage } from "./assistant-regles";
import { cleAutorisee } from "./documents-regles";
import { accesDocuments, prefixeDe } from "./documents.server";
import { configurationR2, lireR2, tailleR2, type ConfigurationR2 } from "./r2.server";

type Client = SupabaseClient<Database>;
const base = () => supabaseAdmin as unknown as SupabaseClient;

/** Jusqu'à cette taille le PDF est lu d'un bloc ; au-delà, seulement les parties nécessaires. */
const LECTURE_ENTIERE = 30 * 1024 * 1024;
export const TAILLE_PDF_MAX = 160 * 1024 * 1024;
const TRANCHE = 512 * 1024;
const PAGES_PAR_APPEL = 30;
const DUREE_APPEL_MS = 12_000;

export type FichierIndexe = { chemin: string; taille: number; etat: "en_cours" | "ok" | "sans_texte"; pages: number };
export type ResultatIndexation =
  | { ok: true; /** Page où reprendre ; null : fichier terminé. */ suivante: number | null; pages: number; morceaux: number; dejaAJour?: boolean; sansSens?: boolean }
  | { ok: false; erreur: string };

export class BaseIndexAbsente extends Error {}

function verifier(erreur: { code?: string; message: string } | null, quoi: string): void {
  if (!erreur) return;
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(erreur.code ?? "")) throw new BaseIndexAbsente();
  console.error(`indexation (${quoi}):`, erreur.message);
  throw new Error("indexation_indisponible");
}

/** Fichiers déjà indexés de la concession affichée, lus avec les droits de l'appelant. */
export async function fichiersIndexes(supabase: Client): Promise<FichierIndexe[]> {
  const tout: FichierIndexe[] = [];
  for (let debut = 0; debut < 20_000; debut += 1000) {
    const lu = await (supabase as unknown as SupabaseClient).from("documents_ia_fichiers").select("chemin, taille, etat, pages").order("chemin").range(debut, debut + 999);
    verifier(lu.error, "liste");
    tout.push(...((lu.data ?? []) as FichierIndexe[]));
    if ((lu.data ?? []).length < 1000) break;
  }
  return tout;
}

type Pdf = { pages: number; texte: (page: number) => Promise<string>; fermer: () => Promise<void> };

export async function ouvrirPdf(config: ConfigurationR2, prefixe: string, cle: string, taille: number): Promise<Pdf> {
  const { getResolvedPDFJS } = await import("unpdf");
  const pdfjs = await getResolvedPDFJS();
  const options = { isEvalSupported: false, useSystemFonts: true, verbosity: 0 };
  let tache: ReturnType<typeof pdfjs.getDocument>;
  if (taille <= LECTURE_ENTIERE) {
    tache = pdfjs.getDocument({ ...options, data: await lireR2(config, prefixe, cle) });
  } else {
    let echec: (e: unknown) => void = () => {};
    const enEchec = new Promise<never>((_, rejeter) => (echec = rejeter));
    class Tranches extends pdfjs.PDFDataRangeTransport {
      override requestDataRange(debut: number, fin: number) {
        lireR2(config, prefixe, cle, { debut, fin }).then((octets) => this.onDataRange(debut, octets), echec);
      }
    }
    tache = pdfjs.getDocument({ ...options, range: new Tranches(taille, null), rangeChunkSize: TRANCHE, disableAutoFetch: true, disableStream: true });
    const document = await Promise.race([tache.promise, enEchec]);
    return lecteur(document, () => tache.destroy(), enEchec);
  }
  return lecteur(await tache.promise, () => tache.destroy());
}

type Document = { numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: object[] }>; cleanup: () => unknown }> };

function lecteur(document: Document, fermer: () => Promise<void>, enEchec?: Promise<never>): Pdf {
  return {
    pages: document.numPages,
    fermer,
    async texte(n) {
      const lire = async () => {
        const page = await document.getPage(n);
        const contenu = await page.getTextContent();
        page.cleanup();
        return contenu.items.map((i) => ("str" in i ? `${String(i.str)}${"hasEOL" in i && i.hasEOL ? "\n" : " "}` : "")).join("");
      };
      return enEchec ? Promise.race([lire(), enEchec]) : lire();
    },
  };
}

type Outils = { ouvrir: typeof ouvrirPdf; vectoriser: typeof vectoriser };

export async function indexerPdf(
  supabase: Client,
  userId: string,
  demande: { cle: string; page: number; forcer: boolean },
  cleIa: string | undefined,
  outils: Outils = { ouvrir: ouvrirPdf, vectoriser },
): Promise<ResultatIndexation> {
  // Concession et droits viennent de la base ; le fichier doit être dans le dossier de cette concession.
  const acces = await accesDocuments(supabase, userId);
  if (!acces?.admin) return { ok: false, erreur: "Réservé aux administrateurs." };
  const config = configurationR2();
  const prefixe = config ? await prefixeDe(acces.concessionId) : null;
  if (!config || !prefixe || !cleAutorisee(demande.cle, prefixe)) return { ok: false, erreur: "Ce document n'est pas accessible." };
  if (!/\.pdf$/i.test(demande.cle)) return { ok: false, erreur: "Seuls les PDF peuvent être indexés." };

  const taille = await tailleR2(config, prefixe, demande.cle);
  if (taille === null) return { ok: false, erreur: "Ce document n'est pas accessible." };
  if (taille > TAILLE_PDF_MAX) return { ok: false, erreur: "PDF trop lourd pour être indexé (plus de 160 Mo)." };

  const { concessionId } = acces;
  const chemin = demande.cle;
  const nom = chemin.slice(chemin.lastIndexOf("/") + 1).replace(/\.pdf$/i, "");
  const fichiers = () => base().from("documents_ia_fichiers");

  if (demande.page === 1) {
    const connu = await fichiers().select("taille, etat, pages, morceaux").eq("concession_id", concessionId).eq("chemin", chemin).maybeSingle();
    verifier(connu.error, "état");
    const deja = connu.data as { taille: number; etat: string; pages: number; morceaux: number } | null;
    if (!demande.forcer && deja && deja.etat !== "en_cours" && Number(deja.taille) === taille) return { ok: true, suivante: null, pages: deja.pages, morceaux: deja.morceaux, dejaAJour: true };
    const ouvert = await fichiers().upsert({ concession_id: concessionId, chemin, nom, taille, pages: 0, morceaux: 0, etat: "en_cours", indexe_le: new Date().toISOString() }, { onConflict: "concession_id,chemin" });
    verifier(ouvert.error, "début");
    const vide = await base().from("documents_ia_chunks").delete().eq("concession_id", concessionId).eq("chemin", chemin);
    verifier(vide.error, "ancien texte");
  }

  let pdf: Pdf;
  try {
    pdf = await outils.ouvrir(config, prefixe, chemin, taille);
  } catch (e) {
    console.error("indexation (ouverture):", chemin, e instanceof Error ? e.message : e);
    return { ok: false, erreur: "Ce PDF n'a pas pu être lu (protégé, abîmé ou trop lourd)." };
  }
  const lignes: { page: number; morceau: number; contenu: string }[] = [];
  let page = demande.page;
  const debut = Date.now();
  try {
    while (page <= pdf.pages && page < demande.page + PAGES_PAR_APPEL && (page === demande.page || Date.now() - debut < DUREE_APPEL_MS)) {
      decouperPage(await pdf.texte(page)).forEach((contenu, morceau) => lignes.push({ page, morceau, contenu }));
      page += 1;
    }
  } finally {
    await pdf.fermer().catch(() => undefined);
  }

  let sansSens = false;
  if (lignes.length > 0) {
    const vecteurs = cleIa ? await outils.vectoriser(lignes.map((l) => `${nom}\n${l.contenu}`), "RETRIEVAL_DOCUMENT", cleIa) : null;
    sansSens = vecteurs === null;
    const ecrit = await base()
      .from("documents_ia_chunks")
      .upsert(
        lignes.map((l, i) => ({ concession_id: concessionId, chemin, nom, ...l, embedding: vecteurs?.[i] ? JSON.stringify(vecteurs[i]) : null })),
        { onConflict: "concession_id,chemin,page,morceau" },
      );
    verifier(ecrit.error, "texte");
  }

  const termine = page > pdf.pages;
  const compte = await base().from("documents_ia_chunks").select("id", { count: "exact", head: true }).eq("concession_id", concessionId).eq("chemin", chemin);
  verifier(compte.error, "compte");
  const morceaux = compte.count ?? 0;
  const maj = await fichiers()
    .update({ pages: pdf.pages, morceaux, etat: termine ? (morceaux > 0 ? "ok" : "sans_texte") : "en_cours", indexe_le: new Date().toISOString() })
    .eq("concession_id", concessionId)
    .eq("chemin", chemin);
  verifier(maj.error, "fin");
  return { ok: true, suivante: termine ? null : page, pages: pdf.pages, morceaux, ...(sansSens ? { sansSens: true } : {}) };
}
