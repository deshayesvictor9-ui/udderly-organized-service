// Import du planning PDF et lecture des créneaux importés, côté serveur. Les tables `planning_*` n'ont aucun droit
// pour les navigateurs : tout passe ici, toujours filtré sur une concession déterminée par le serveur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { membresDe } from "./agenda.server";
import { lirePlanningPdf, type CodeErreurPlanning } from "./planning-pdf.server";
import { normaliserAnalyse, PDF_MAX_OCTETS, reperes, type BandeauPlanning, type CreneauPlanning, type TypeCreneau } from "./planning-regles";
import { prendreUneUnite } from "./quotas.server";
import { jetonValide } from "./relais-regles";
import { ajouterJours } from "./traite";

// Ces tables et fonctions viennent du script `planning-pdf.sql` et ne figurent pas dans les types générés.
const base = supabaseAdmin as unknown as SupabaseClient;

/** Analyses par jour et par concession : largement au-dessus d'un usage normal, loin d'un emballement. */
export const LIMITE_ANALYSES_JOUR = 30;

type Erreur = { code?: string; message: string } | null;
export class BasePlanningAbsente extends Error {}
const absente = (e: Erreur) => e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "PGRST202";

function verifier(erreur: Erreur, quoi: string): void {
  if (!erreur) return;
  if (absente(erreur)) throw new BasePlanningAbsente();
  console.error(`planning (${quoi}):`, erreur.message);
  throw new Error("planning_indisponible");
}

// ---------------------------------------------------------------------------
// Lecture pour l'Agenda
// ---------------------------------------------------------------------------

export type CreneauImporte = CreneauPlanning & { id: string };
export type DernierImport = { fichier: string; le: string; nbEvenements: number; semaine: string; origine: "webhook" | "manuel" };
export type PlanningSemaine = { evenements: CreneauImporte[]; bandeaux: BandeauPlanning[]; dernierImport: DernierImport | null };

type LigneEvenement = { id: string; jour: string; heure_debut: string | null; heure_fin: string | null; technicien_id: string | null; technicien_nom: string; titre: string; ferme_id: string | null; type: TypeCreneau; couleur: string | null };

export async function lirePlanning(concessionId: string, semaine: string): Promise<PlanningSemaine> {
  const [evenements, imports, dernier] = await Promise.all([
    base.from("planning_evenements").select("id, jour, heure_debut, heure_fin, technicien_id, technicien_nom, titre, ferme_id, type, couleur").eq("concession_id", concessionId).gte("jour", semaine).lte("jour", ajouterJours(semaine, 6)).order("jour").order("heure_debut").limit(500),
    base.from("planning_imports").select("bandeaux").eq("concession_id", concessionId).eq("semaine_planning", semaine).maybeSingle(),
    base.from("planning_imports").select("nom_fichier, importe_le, nb_evenements, semaine_planning, origine").eq("concession_id", concessionId).order("importe_le", { ascending: false }).limit(1).maybeSingle(),
  ]);
  verifier(evenements.error, "créneaux");
  verifier(imports.error, "bandeaux");
  verifier(dernier.error, "dernier import");
  const d = dernier.data as { nom_fichier: string; importe_le: string; nb_evenements: number; semaine_planning: string; origine: "webhook" | "manuel" } | null;
  return {
    evenements: ((evenements.data ?? []) as LigneEvenement[]).map((l) => ({
      id: l.id,
      jour: l.jour,
      heureDebut: l.heure_debut?.slice(0, 5) ?? null,
      heureFin: l.heure_fin?.slice(0, 5) ?? null,
      technicienId: l.technicien_id,
      technicienNom: l.technicien_nom,
      titre: l.titre,
      fermeId: l.ferme_id,
      type: l.type,
      couleur: l.couleur,
    })),
    bandeaux: ((imports.data as { bandeaux: BandeauPlanning[] } | null)?.bandeaux ?? []) as BandeauPlanning[],
    dernierImport: d ? { fichier: d.nom_fichier, le: d.importe_le, nbEvenements: d.nb_evenements, semaine: d.semaine_planning, origine: d.origine } : null,
  };
}

// ---------------------------------------------------------------------------
// Import (bouton de l'Agenda et webhook : même chemin)
// ---------------------------------------------------------------------------

export type DemandeImport = {
  concessionId: string;
  fichier: string;
  pdfBase64: string;
  origine: "webhook" | "manuel";
  expediteur?: string | null;
  objet?: string | null;
  recuLe?: Date;
};
export type ResultatImport =
  | { ok: true; semaine: string; nbEvenements: number; bandeaux: BandeauPlanning[]; /** Un planning plus récent de cette semaine était déjà importé. */ ignore: boolean }
  | { ok: false; statut: number; erreur: string };

const echec = (statut: number, erreur: string): ResultatImport => ({ ok: false, statut, erreur });
const BASE_ABSENTE = "Import pas encore activé : lancez le script planning-pdf.sql dans Supabase.";
const MESSAGES_IA: Record<CodeErreurPlanning, [number, string]> = {
  ia_saturee: [429, "Google limite les analyses avec votre clé Gemini pour le moment. Réessayez dans une minute."],
  ia_indisponible: [502, "L'IA est indisponible pour le moment. Réessayez."],
  ia_illisible: [502, "L'IA n'a pas rendu une réponse lisible. Réessayez."],
  ia_trop_longue: [504, "L'analyse a pris trop de temps. Réessayez."],
};

/** Le PDF en base64 « nu » (préfixe « data: » retiré) ; null : pas un PDF. */
export function pdfPropre(recu: string): { base64: string; octets: number } | null {
  const base64 = recu.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  // « JVBERi » : les premiers octets « %PDF- » encodés.
  if (!base64.startsWith("JVBERi") || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  return { base64, octets: Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0) };
}

export async function importerPlanning(demande: DemandeImport): Promise<ResultatImport> {
  const pdf = pdfPropre(demande.pdfBase64);
  if (!pdf) return echec(415, "Ce fichier n'est pas un PDF.");
  if (pdf.octets > PDF_MAX_OCTETS) return echec(413, "PDF trop lourd : 5 Mo au maximum.");
  const cle = process.env["GEMINI_API_KEY"];
  if (!cle) return echec(503, "La clé Gemini n'est pas enregistrée côté serveur.");
  const { concessionId } = demande;
  try {
    // Vérifié avant l'appel payant.
    verifier((await base.from("planning_imports").select("semaine_planning").eq("concession_id", concessionId).limit(1)).error, "tables");
    const [membres, fermes] = await Promise.all([membresDe(concessionId), supabaseAdmin.from("fermes").select("id, name").eq("concession_id", concessionId).order("name")]);
    verifier(fermes.error, "fermes");
    const refs = { techniciens: reperes(membres.filter((m) => m.terrain), "T"), fermes: reperes((fermes.data ?? []).map((f) => ({ id: f.id, nom: f.name })), "F") };

    const prise = await prendreUneUnite("planning_pdf_consommer", "planning_pdf_rendre", { p_concession: concessionId }, LIMITE_ANALYSES_JOUR);
    if (!prise.ok) return prise.atteint ? echec(429, `Limite de ${LIMITE_ANALYSES_JOUR} imports par jour atteinte. Réessayez demain.`) : echec(503, "Import momentanément indisponible. Réessayez.");
    const lu = await lirePlanningPdf(pdf.base64, refs, cle);
    if (!lu.ok) {
      await prise.rendre();
      return echec(...MESSAGES_IA[lu.erreur]);
    }
    const net = normaliserAnalyse(lu.donnees, refs);
    if (!net.ok) return echec(422, net.erreur === "semaine" ? "La semaine du planning n'a pas été reconnue. Rien n'a été modifié." : "Aucun créneau reconnu dans ce PDF. Rien n'a été modifié.");

    const { semaine, evenements, bandeaux } = net.analyse;
    const ecrit = await base.rpc("remplacer_planning_semaine", {
      p_concession: concessionId,
      p_semaine: semaine,
      p_evenements: evenements.map((e) => ({ jour: e.jour, heure_debut: e.heureDebut, heure_fin: e.heureFin, technicien_id: e.technicienId, technicien_nom: e.technicienNom, titre: e.titre, ferme_id: e.fermeId, type: e.type, couleur: e.couleur })),
      p_bandeaux: bandeaux,
      p_fichier: demande.fichier.slice(0, 200),
      p_origine: demande.origine,
      p_expediteur: demande.expediteur?.slice(0, 200) ?? null,
      p_objet: demande.objet?.slice(0, 300) ?? null,
      p_recu_le: (demande.recuLe ?? new Date()).toISOString(),
    });
    verifier(ecrit.error, "enregistrement");
    const bilan = ecrit.data as { ignore: boolean; nb: number };
    return { ok: true, semaine, nbEvenements: bilan.nb, bandeaux, ignore: bilan.ignore };
  } catch (e) {
    if (e instanceof BasePlanningAbsente) return echec(503, BASE_ABSENTE);
    console.error("planning (import):", e instanceof Error ? e.message : e);
    return echec(503, "Planning non enregistré. Réessayez.");
  }
}

// ---------------------------------------------------------------------------
// Webhook : POST /api/import-planning
// ---------------------------------------------------------------------------

const json = (corps: unknown, status = 200) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const CORPS = z.object({
  filename: z.string().trim().min(1).max(300),
  pdfBase64: z.string().min(1),
  sender: z.string().max(500).nullish(),
  subject: z.string().max(1000).nullish(),
  receivedAt: z.string().max(60).nullish(),
});
/** 5 Mo encodés en base64, avec la marge du reste du message. */
const CORPS_MAX = Math.ceil(PDF_MAX_OCTETS / 3) * 4 + 100_000;

/**
 * Le webhook n'a pas de compte connecté : la concession est celle de `PLANNING_IMPORT_CONCESSION_ID`, sinon la seule
 * concession active. Jamais choisie par l'appelant ni devinée d'après le contenu du PDF.
 */
async function concessionDuWebhook(): Promise<string | null> {
  const reglee = process.env["PLANNING_IMPORT_CONCESSION_ID"]?.trim();
  // « * » : la colonne `statut` n'existe que si le script des six améliorations a été lancé.
  const lu = await supabaseAdmin.from("concessions").select("*").eq("is_active", true).limit(100);
  verifier(lu.error, "concession");
  const actives = (lu.data ?? []).filter((c) => (c as { statut?: string }).statut !== "en_attente");
  if (reglee) return actives.some((c) => c.id === reglee) ? reglee : null;
  return actives.length === 1 ? actives[0]!.id : null;
}

export async function repondreImportPlanning(request: Request): Promise<Response> {
  const attendu = process.env["PLANNING_IMPORT_TOKEN"]?.trim();
  const recu = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim();
  if (!jetonValide(recu, attendu)) return json({ ok: false, erreur: "Jeton invalide." }, 401);

  if (Number(request.headers.get("content-length") ?? 0) > CORPS_MAX) return json({ ok: false, erreur: "PDF trop lourd : 5 Mo au maximum." }, 413);
  let corps: z.infer<typeof CORPS>;
  try {
    const texte = await request.text();
    if (texte.length > CORPS_MAX) return json({ ok: false, erreur: "PDF trop lourd : 5 Mo au maximum." }, 413);
    corps = CORPS.parse(JSON.parse(texte));
  } catch {
    return json({ ok: false, erreur: 'Corps attendu : { "filename": "...", "pdfBase64": "..." }' }, 400);
  }
  try {
    const concessionId = await concessionDuWebhook();
    if (!concessionId) return json({ ok: false, erreur: "Concession non déterminée : renseignez PLANNING_IMPORT_CONCESSION_ID." }, 409);
    const recuLe = corps.receivedAt ? new Date(corps.receivedAt) : null;
    const r = await importerPlanning({
      concessionId,
      fichier: corps.filename,
      pdfBase64: corps.pdfBase64,
      origine: "webhook",
      expediteur: corps.sender ?? null,
      objet: corps.subject ?? null,
      ...(recuLe && !Number.isNaN(recuLe.getTime()) ? { recuLe } : {}),
    });
    if (!r.ok) return json({ ok: false, erreur: r.erreur }, r.statut);
    return json({ ok: true, semaine: r.semaine, nbEvenements: r.nbEvenements, bandeaux: r.bandeaux.map((b) => ({ technicien: b.technicienNom, role: b.role })), ...(r.ignore ? { ignore: true } : {}) });
  } catch (e) {
    console.error("planning (webhook):", e instanceof Error ? e.message : e);
    return json({ ok: false, erreur: "Import indisponible." }, 503);
  }
}
