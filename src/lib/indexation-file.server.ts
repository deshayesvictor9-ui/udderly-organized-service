import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesDocuments, prefixeDe } from "./documents.server";
import { cleAutorisee } from "./documents-regles";
import { configurationR2, listerR2 } from "./r2.server";
import { ouvrirPdf, TAILLE_PDF_MAX, BaseIndexAbsente } from "./indexation.server";
import { preparerPdfs, type DocumentFile, type PreparationPdf } from "./indexation-file";
const db = () => supabaseAdmin as unknown as SupabaseClient;
// Limite commune à la lecture des pages et à l’estimation du nombre de tranches.
const PAGES_PAR_TRANCHE = 25;
const colonnes =
  "id,r2_key,nom_fichier,etag_r2,taille_octets,statut,hash_contenu,pages_totales,pages_indexees,derniere_page_traitee,nb_tentatives,erreur_message";
function verifier(e: { code?: string; message: string } | null) {
  if (!e) return;
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(e.code ?? ""))
    throw new BaseIndexAbsente();
  console.error("file indexation:", e.message);
  throw new Error("Le traitement des documents est indisponible.");
}
export async function accesFile(client: SupabaseClient<Database>, user: string) {
  const acces = await accesDocuments(client, user);
  if (!acces?.admin) throw new Error("Réservé aux administrateurs.");
  return acces;
}
export async function lireFile(concession: string) {
  const fichiers: DocumentFile[] = [];
  for (let debut = 0; debut < 20000; debut += 1000) {
    const r = await db()
      .from("documents_ia_file")
      .select(colonnes)
      .eq("concession_id", concession)
      .order("r2_key")
      .range(debut, debut + 999);
    verifier(r.error);
    fichiers.push(...((r.data ?? []) as DocumentFile[]));
    if ((r.data ?? []).length < 1000) break;
  }
  const p = await db()
    .from("documents_ia_pilotage")
    .select("pause,revision")
    .eq("concession_id", concession)
    .maybeSingle();
  verifier(p.error);
  return { fichiers, pause: p.data?.pause === true };
}
export async function preparationFile(
  concession: string,
  cles: string[],
): Promise<PreparationPdf[]> {
  const config = configurationR2(),
    prefixe = await prefixeDe(concession);
  if (!config || !prefixe || cles.some((c) => !cleAutorisee(c, prefixe)))
    throw new Error("Ce document n’est pas accessible.");
  const [liste, connus] = await Promise.all([listerR2(config, prefixe), lireFile(concession)]);
  // Latest-year selection is computed across the whole tenant, not just the visible folder.
  const prepares = preparerPdfs(liste.fichiers, connus.fichiers);
  return prepares.filter((f) => cles.includes(f.fichier.cle));
}
export async function mettreEnFile(
  concession: string,
  demandes: { cle: string; selectionne: boolean; forcer: boolean }[],
) {
  const prepares = await preparationFile(
    concession,
    demandes.map((d) => d.cle),
  );
  if (prepares.length !== demandes.length)
    throw new Error("Un document a disparu. Actualisez la préparation.");
  const lignes = prepares.map((p) => {
    const d = demandes.find((d) => d.cle === p.fichier.cle)!;
    return {
      r2_key: d.cle,
      nom_fichier: p.fichier.nom,
      dossier: p.fichier.chemin.slice(0, Math.max(0, p.fichier.chemin.lastIndexOf("/"))),
      etag_r2: p.fichier.etag ?? "",
      taille_octets: p.fichier.taille,
      famille_doc: p.famille,
      annee_detectee: p.annee,
      selectionne: d.selectionne,
      forcer: d.forcer,
      motif: d.selectionne ? null : p.motif === "À indexer" ? "Non sélectionné" : p.motif,
    };
  });
  const r = await db().rpc("ia_file_enqueue", { p_concession: concession, p_lignes: lignes });
  verifier(r.error);
  return controlerFile(concession, "reprendre");
}
export async function controlerFile(concession: string, action: "pause" | "reprendre" | "erreurs") {
  const r = await db().rpc("ia_file_control", { p_concession: concession, p_action: action });
  verifier(r.error);
  return Number(r.data);
}
type Claim = DocumentFile & { concession_id: string; lease_token: string };
export async function traiterTranche(
  concession: string,
  id?: string,
): Promise<"suite" | "attendre" | "fini"> {
  const signal = AbortSignal.timeout(11_000);
  const r = await db()
    .rpc("ia_file_claim", { p_concession: concession, p_id: id ?? null })
    .abortSignal(signal);
  verifier(r.error);
  if (r.data?.expired === true) return "suite";
  const f = r.data as Claim | null;
  if (!f) {
    if (id) return (await documentRestant(concession, id)) ? "attendre" : "fini";
    const etat = await lireFile(concession);
    return !etat.pause && etat.fichiers.some((f) => f.statut === "en_cours" || f.statut === "en_attente") ? "attendre" : "fini";
  }
  let pdf: Awaited<ReturnType<typeof ouvrirPdf>> | undefined;
  try {
    const config = configurationR2(),
      prefixe = await prefixeDe(concession);
    if (!config || !prefixe || f.concession_id !== concession || !cleAutorisee(f.r2_key, prefixe))
      throw new Error("Document inaccessible.");
    if (f.taille_octets > TAILLE_PDF_MAX) throw new Error("PDF de plus de 160 Mo.");
    // Abort the PDF parser too, not just its network reads.
    const interruption = new Promise<never>((_, reject) => {
      const arreter = () =>
        reject(new Error("Lecture trop longue ; reprise à la dernière page enregistrée."));
      if (signal.aborted) arreter();
      else signal.addEventListener("abort", arreter, { once: true });
    });
    const ouverture = ouvrirPdf(
      config,
      prefixe,
      f.r2_key,
      Number(f.taille_octets),
      signal,
      f.etag_r2,
    );
    ouverture.then(
      (p) => {
        if (signal.aborted) void p.fermer();
      },
      () => {},
    );
    pdf = await Promise.race([ouverture, interruption]);
    const lignes: { page: number; texte: string }[] = [];
    const debut = Date.now();
    for (let page = f.derniere_page_traitee + 1; page <= pdf.pages && lignes.length < PAGES_PAR_TRANCHE; page++) {
      const texte = await Promise.race([pdf.texte(page), interruption]);
      lignes.push({ page, texte });
      if (Date.now() - debut > 4_000) break;
    }
    const save = await db()
      .rpc("ia_file_save", {
        p_concession: concession,
        p_id: f.id,
        p_token: f.lease_token,
        p_pages: pdf.pages,
        p_lignes: lignes,
      })
      .abortSignal(AbortSignal.timeout(2500));
    verifier(save.error);
    return "suite";
  } catch (e) {
    const fail = await db()
      .rpc("ia_file_fail", {
        p_concession: concession,
        p_id: f.id,
        p_token: f.lease_token,
        p_message: e instanceof Error ? e.message : "PDF illisible.",
      })
      .abortSignal(AbortSignal.timeout(2500));
    verifier(fail.error);
    return "suite";
  } finally {
    if (pdf) void pdf.fermer().catch(() => undefined);
  }
}

export async function planifierDocument(concession: string, id: string) {
  await traiterTranche(concession, id);
  const r = await db()
    .from("documents_ia_file")
    .select("pages_totales,derniere_page_traitee,statut")
    .eq("concession_id", concession)
    .eq("id", id)
    .maybeSingle();
  verifier(r.error);
  if (!r.data || !["en_attente", "en_cours"].includes(r.data.statut)) return [];
  const n = Math.max(1, Math.ceil((r.data.pages_totales - r.data.derniere_page_traitee) / PAGES_PAR_TRANCHE));
  return Array.from({ length: Math.min(n, 300) }, (_, i) => ({ id: i }));
}
export async function lotsFile(concession: string) {
  const etat = await lireFile(concession);
  if (etat.pause) return [];
  const fichiers = etat.fichiers.filter(
    (f) => f.statut === "en_attente" || f.statut === "en_cours",
  );
  return Array.from({ length: Math.ceil(fichiers.length / 5) }, (_, i) => ({
    id: i,
    fichiers: fichiers.slice(i * 5, i * 5 + 5).map((f) => f.id),
  }));
}
export async function documentRestant(concession: string, id: string) {
  const r = await db()
    .from("documents_ia_file")
    .select("statut")
    .eq("concession_id", concession)
    .eq("id", id)
    .maybeSingle();
  verifier(r.error);
  const p = await db()
    .from("documents_ia_pilotage")
    .select("pause")
    .eq("concession_id", concession)
    .maybeSingle();
  verifier(p.error);
  return p.data?.pause !== true && r.data && ["en_attente", "en_cours"].includes(r.data.statut);
}

export async function disponibleDocument(concession: string, id: string) {
  const r = await db()
    .from("documents_ia_file")
    .select("lease_until")
    .eq("concession_id", concession)
    .eq("id", id)
    .maybeSingle();
  verifier(r.error);
  return Math.max(Date.now(), r.data?.lease_until ? Date.parse(r.data.lease_until) + 1000 : 0);
}
