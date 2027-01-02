// Import du planning PDF et lecture des créneaux importés, côté serveur. Les tables `planning_*` n'ont aucun droit
// pour les navigateurs : tout passe ici, toujours filtré sur une concession déterminée par le serveur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { membresDe } from "./agenda.server";
import { relierPersonne } from "./agenda-regles";
import { extrairePage, lirePlanningPdf, type CodeErreurPlanning } from "./planning-pdf.server";
import { normaliserAnalyse, normaliserType, PDF_MAX_OCTETS, peutGererCreneau, reperes, resumeParJour, type BandeauPlanning, type CreneauPlanning, type Reperes, type TypeCreneau } from "./planning-regles";
import { lirePageVectorielle, type LectureVectorielle, type LegendeLue } from "./planning-vectoriel";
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

export type CreneauImporte = CreneauPlanning & { id: string; /** Saisi dans l'Agenda (bouton « + ») : modifiable, et jamais remplacé par un import. */ manuel: boolean };
export type DernierImport = { fichier: string; le: string; nbEvenements: number; semaine: string; origine: "webhook" | "manuel" };
export type PlanningSemaine = { evenements: CreneauImporte[]; bandeaux: BandeauPlanning[]; dernierImport: DernierImport | null };

type LigneEvenement = { id: string; jour: string; heure_debut: string | null; heure_fin: string | null; technicien_id: string | null; technicien_nom: string; titre: string; ferme_id: string | null; type: TypeCreneau; couleur: string | null; source: string };

export async function lirePlanning(concessionId: string, semaine: string): Promise<PlanningSemaine> {
  const [evenements, imports, dernier] = await Promise.all([
    base.from("planning_evenements").select("id, jour, heure_debut, heure_fin, technicien_id, technicien_nom, titre, ferme_id, type, couleur, source").eq("concession_id", concessionId).gte("jour", semaine).lte("jour", ajouterJours(semaine, 6)).order("jour").order("heure_debut").limit(500),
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
      manuel: l.source === "manuel",
    })),
    bandeaux: ((imports.data as { bandeaux: BandeauPlanning[] } | null)?.bandeaux ?? []) as BandeauPlanning[],
    dernierImport: d ? { fichier: d.nom_fichier, le: d.importe_le, nbEvenements: d.nb_evenements, semaine: d.semaine_planning, origine: d.origine } : null,
  };
}

// ---------------------------------------------------------------------------
// Créneaux saisis à la main
// ---------------------------------------------------------------------------

export type SaisieCreneau = { id?: string | undefined; jour: string; heureDebut: string | null; heureFin: string | null; technicienId: string; titre: string; fermeId: string | null };
type Compte = { concessionId: string; userId: string; ecriture: boolean; gestion: boolean };
export type ResultatCreneau = { ok: true } | { ok: false; erreur: string };

const REFUS = "Vous ne pouvez modifier que vos propres créneaux.";

/** La ligne manuelle de la concession, si ce compte a le droit d'y toucher. */
async function creneauModifiable(compte: Compte, id: string): Promise<boolean> {
  const lu = await base.from("planning_evenements").select("technicien_id").eq("concession_id", compte.concessionId).eq("source", "manuel").eq("id", id).maybeSingle();
  verifier(lu.error, "créneau");
  return lu.data !== null && peutGererCreneau(compte, (lu.data as { technicien_id: string | null }).technicien_id);
}

export async function enregistrerCreneauManuel(compte: Compte, s: SaisieCreneau): Promise<ResultatCreneau> {
  if (!peutGererCreneau(compte, s.technicienId)) return { ok: false, erreur: REFUS };
  const technicien = (await membresDe(compte.concessionId)).find((m) => m.id === s.technicienId && m.terrain);
  if (!technicien) return { ok: false, erreur: "Ce technicien n'est pas dans l'équipe." };
  let fermeId: string | null = null;
  if (s.fermeId) {
    const ferme = await supabaseAdmin.from("fermes").select("id").eq("concession_id", compte.concessionId).eq("id", s.fermeId).maybeSingle();
    verifier(ferme.error, "ferme");
    fermeId = ferme.data?.id ?? null;
  }
  const ligne = { jour: s.jour, heure_debut: s.heureDebut, heure_fin: s.heureFin, technicien_id: technicien.id, technicien_nom: technicien.nom, titre: s.titre, ferme_id: fermeId, type: normaliserType("", s.titre) };
  if (!s.id) {
    verifier((await base.from("planning_evenements").insert({ ...ligne, concession_id: compte.concessionId, source: "manuel" })).error, "nouveau créneau");
    return { ok: true };
  }
  if (!(await creneauModifiable(compte, s.id))) return { ok: false, erreur: REFUS };
  verifier((await base.from("planning_evenements").update(ligne).eq("concession_id", compte.concessionId).eq("source", "manuel").eq("id", s.id)).error, "modification");
  return { ok: true };
}

export async function supprimerCreneauManuel(compte: Compte, id: string): Promise<ResultatCreneau> {
  if (!(await creneauModifiable(compte, id))) return { ok: false, erreur: REFUS };
  verifier((await base.from("planning_evenements").delete().eq("concession_id", compte.concessionId).eq("source", "manuel").eq("id", id)).error, "suppression");
  return { ok: true };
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
export type Methode = "vectorielle" | "ia";
export type ResultatImport =
  | { ok: true; semaine: string; nbEvenements: number; bandeaux: BandeauPlanning[]; /** Un planning plus récent de cette semaine était déjà importé. */ ignore: boolean; methode: Methode; legende: LegendeLue[]; resume: Record<string, string[]> }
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

/** Les surnoms des agendas sont ceux du roulement d'astreinte : « Aurélien Leroy (Junior) ». */
async function surnomsDe(concessionId: string, membres: readonly { id: string; nom: string }[]): Promise<Map<string, string[]>> {
  const surnoms = new Map<string, string[]>();
  const lu = await base.from("on_call_rotation").select("tech1_id, tech1_label, tech2_id, tech2_label").eq("concession_id", concessionId);
  // Roulement pas encore activé ou illisible : la légende se lit alors par les seuls noms.
  if (lu.error) return surnoms;
  for (const l of (lu.data ?? []) as { tech1_id: string | null; tech1_label: string | null; tech2_id: string | null; tech2_label: string | null }[])
    for (const [id, label] of [[l.tech1_id, l.tech1_label], [l.tech2_id, l.tech2_label]] as const) {
      const surnom = /\(([^)]+)\)/.exec(label ?? "")?.[1]?.trim();
      const compte = surnom ? relierPersonne({ id, nom: label ?? "" }, membres).id : null;
      if (surnom && compte) surnoms.set(compte, [...new Set([...(surnoms.get(compte) ?? []), surnom])]);
    }
  return surnoms;
}

type Lecture = { ok: true; donnees: unknown; methode: Methode; legende: LegendeLue[] } | { ok: false; statut: number; erreur: string };

const NON_RECONNU: Record<Extract<LectureVectorielle, { statut: "non-reconnu" }>["raison"], string> = {
  jours: "Les colonnes des jours n'ont pas été trouvées dans ce PDF. Rien n'a été modifié.",
  semaine: "La semaine du planning n'a pas été reconnue. Rien n'a été modifié.",
  legende: "La légende en couleurs des techniciens n'a pas été trouvée. Rien n'a été modifié.",
};

/** Lecture exacte des formes du PDF ; l'IA (appel payant, plafonné) seulement pour un scan ou une image. */
async function lireFichier(base64: string, refs: Reperes, concessionId: string): Promise<Lecture> {
  let vectorielle: LectureVectorielle;
  try {
    vectorielle = lirePageVectorielle(await extrairePage(new Uint8Array(Buffer.from(base64, "base64"))), refs);
  } catch (e) {
    console.error("planning : PDF illisible", e instanceof Error ? e.message : e);
    return { ok: false, statut: 422, erreur: "Ce PDF est illisible. Rien n'a été modifié." };
  }
  if (vectorielle.statut === "vectoriel") return { ok: true, donnees: vectorielle.brut, methode: "vectorielle", legende: vectorielle.legende };
  if (vectorielle.statut === "non-reconnu") return { ok: false, statut: 422, erreur: NON_RECONNU[vectorielle.raison] };

  const cle = process.env["GEMINI_API_KEY"];
  if (!cle) return { ok: false, statut: 503, erreur: "Ce PDF est une image et la clé Gemini n'est pas enregistrée côté serveur." };
  const prise = await prendreUneUnite("planning_pdf_consommer", "planning_pdf_rendre", { p_concession: concessionId }, LIMITE_ANALYSES_JOUR);
  if (!prise.ok) return prise.atteint ? { ok: false, statut: 429, erreur: `Limite de ${LIMITE_ANALYSES_JOUR} analyses par jour atteinte. Réessayez demain.` } : { ok: false, statut: 503, erreur: "Import momentanément indisponible. Réessayez." };
  const lu = await lirePlanningPdf(base64, refs, cle);
  if (!lu.ok) {
    await prise.rendre();
    const [statut, erreur] = MESSAGES_IA[lu.erreur];
    return { ok: false, statut, erreur };
  }
  return { ok: true, donnees: lu.donnees, methode: "ia", legende: [] };
}

export async function importerPlanning(demande: DemandeImport): Promise<ResultatImport> {
  const pdf = pdfPropre(demande.pdfBase64);
  if (!pdf) return echec(415, "Ce fichier n'est pas un PDF.");
  if (pdf.octets > PDF_MAX_OCTETS) return echec(413, "PDF trop lourd : 5 Mo au maximum.");
  const { concessionId } = demande;
  try {
    // Vérifié avant toute analyse.
    verifier((await base.from("planning_imports").select("semaine_planning").eq("concession_id", concessionId).limit(1)).error, "tables");
    const [membres, fermes] = await Promise.all([membresDe(concessionId), supabaseAdmin.from("fermes").select("id, name").eq("concession_id", concessionId).order("name")]);
    verifier(fermes.error, "fermes");
    const surnoms = await surnomsDe(concessionId, membres);
    const refs = {
      techniciens: reperes(membres.filter((m) => m.terrain).map((m) => ({ id: m.id, nom: m.nom, technicien: m.technicien === true, surnoms: surnoms.get(m.id) ?? [] })), "T"),
      fermes: reperes((fermes.data ?? []).map((f) => ({ id: f.id, nom: f.name })), "F"),
    };

    const lu = await lireFichier(pdf.base64, refs, concessionId);
    if (!lu.ok) return echec(lu.statut, lu.erreur);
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
    return { ok: true, semaine, nbEvenements: bilan.nb, bandeaux, ignore: bilan.ignore, methode: lu.methode, legende: lu.legende, resume: resumeParJour(evenements) };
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
    return json({
      ok: true,
      semaine: r.semaine,
      nbEvenements: r.nbEvenements,
      methode: r.methode,
      legende: r.legende,
      bandeaux: r.bandeaux.map((b) => ({ technicien: b.technicienNom, role: b.role, ...(b.jours ? { jours: b.jours } : {}) })),
      resume: r.resume,
      ...(r.ignore ? { ignore: true } : {}),
    });
  } catch (e) {
    console.error("planning (webhook):", e instanceof Error ? e.message : e);
    return json({ ok: false, erreur: "Import indisponible." }, 503);
  }
}
