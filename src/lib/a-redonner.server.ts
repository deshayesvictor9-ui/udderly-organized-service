// « Pièces à redonner » côté serveur. Les comptes n'ont aucun accès direct à `parts_to_return` : tout passe par ici,
// après vérification de la concession visible et du mode lecture seule du Super-Admin (`accesAFaire`).
// Information strictement interne à l'équipe : rien ici n'est lu par les PDF ni par les mails.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire, type AccesAFaire } from "./a-faire.server";
import { couleurListeValide, planEmprunts, type Emprunt, type PieceARedonner, type Role } from "./traite";

type Client = SupabaseClient<Database>;
type Reponse = { data: unknown; error: { message: string } | null };
export type MembrePret = { id: string; nom: string; couleur: string | null; role: Role | null };
export type ContenuARedonner = { lignes: PieceARedonner[]; equipe: MembrePret[] };

const HISTORIQUE_MAX = 60;
const COLONNES = "id, borrower_id, borrower_name, lender_id, lender_name, part_reference, part_name, quantity, status, created_at, returned_at, intervention_id, ferme_id";

function verifier<R extends Reponse>(res: R, quoi: string): Extract<R, { error: null }>["data"] {
  if (res.error) {
    console.error(`pièces à redonner (${quoi}):`, res.error.message);
    throw new Error("a_redonner_indisponible");
  }
  return res.data as Extract<R, { error: null }>["data"];
}

const roleValide = (r: string): Role | null => (r === "admin" || r === "tech" || r === "secretaire" || r === "conseiller_performance" ? r : null);

/** Équipe de la concession visible, dans l'ordre d'arrivée (couleurs) avec le rôle de chacun. */
async function equipeDe(concessionId: string): Promise<MembrePret[]> {
  const profils = verifier(await supabaseAdmin.from("profiles").select("id, full_name, list_color").eq("concession_id", concessionId).order("created_at").order("id"), "équipe");
  const ids = profils.map((p) => p.id);
  const roles = ids.length ? verifier(await supabaseAdmin.from("user_roles").select("user_id, role").in("user_id", ids), "rôles") : [];
  const role = new Map(roles.map((r) => [r.user_id, roleValide(r.role)]));
  return profils.map((p) => ({ id: p.id, nom: p.full_name, couleur: couleurListeValide(p.list_color), role: role.get(p.id) ?? null }));
}

/** Tout ce qui est en attente, plus les dernières pièces redonnées (historique). */
export async function lireARedonner(acces: AccesAFaire): Promise<ContenuARedonner> {
  const table = () => supabaseAdmin.from("parts_to_return").select(COLONNES).eq("concession_id", acces.concessionId);
  const [attente, rendues, equipe] = await Promise.all([
    table().eq("status", "pending").order("created_at", { ascending: false }).order("id").limit(500),
    table().eq("status", "returned").order("returned_at", { ascending: false }).order("id").limit(HISTORIQUE_MAX),
    equipeDe(acces.concessionId),
  ]);
  const lues = [...verifier(attente, "en attente"), ...verifier(rendues, "historique")];
  const fermeIds = [...new Set(lues.flatMap((l) => (l.ferme_id ? [l.ferme_id] : [])))];
  const fermes = fermeIds.length ? verifier(await supabaseAdmin.from("fermes").select("id, name").eq("concession_id", acces.concessionId).in("id", fermeIds), "fermes") : [];
  const nomFerme = new Map(fermes.map((f) => [f.id, f.name]));
  return {
    equipe,
    lignes: lues.map((l) => ({
      id: l.id,
      emprunteurId: l.borrower_id,
      emprunteur: l.borrower_name,
      preteurId: l.lender_id,
      preteur: l.lender_name,
      reference: l.part_reference ?? "",
      designation: l.part_name,
      quantite: l.quantity,
      rendue: l.status === "returned",
      creeLe: l.created_at,
      rendueLe: l.returned_at,
      interventionId: l.intervention_id,
      fermeNom: nomFerme.get(l.ferme_id ?? "") ?? "",
    })),
  };
}

/** Noms des comptes demandés, limités à la concession : un prêteur d'une autre concession est simplement inconnu. */
async function nomsDe(concessionId: string, ids: string[]): Promise<Map<string, string>> {
  const uniques = [...new Set(ids)];
  if (uniques.length === 0) return new Map();
  const profils = verifier(await supabaseAdmin.from("profiles").select("id, full_name").eq("concession_id", concessionId).in("id", uniques), "noms");
  return new Map(profils.map((p) => [p.id, p.full_name]));
}

/** Pièces du catalogue de la concession correspondant à ces références (lien facultatif). */
async function piecesCatalogue(concessionId: string, references: string[]): Promise<Map<string, string>> {
  const refs = [...new Set(references.filter(Boolean))];
  if (refs.length === 0) return new Map();
  const trouvees = await supabaseAdmin.from("parts_catalog").select("id, part_ref").eq("concession_id", concessionId).in("part_ref", refs);
  // Le lien au catalogue est un plus : son absence n'empêche jamais de noter l'emprunt.
  return new Map((trouvees.data ?? []).map((p) => [p.part_ref, p.id]));
}

/** Ajout manuel (emprunt hors intervention) : l'emprunteur est toujours le compte connecté. Faux : collègue inconnu. */
export async function ajouterManuel(acces: AccesAFaire, userId: string, saisie: { reference: string; designation: string; quantite: number; preteurId: string }): Promise<boolean> {
  if (saisie.preteurId === userId) return false;
  const [noms, catalogue] = await Promise.all([nomsDe(acces.concessionId, [userId, saisie.preteurId]), piecesCatalogue(acces.concessionId, [saisie.reference])]);
  const preteur = noms.get(saisie.preteurId);
  const moi = noms.get(userId);
  if (!preteur || moi === undefined) return false;
  verifier(
    await supabaseAdmin
      .from("parts_to_return")
      .insert({
        concession_id: acces.concessionId,
        borrower_id: userId,
        borrower_name: moi,
        lender_id: saisie.preteurId,
        lender_name: preteur,
        part_id: catalogue.get(saisie.reference) ?? null,
        part_reference: saisie.reference || null,
        part_name: saisie.designation || saisie.reference,
        quantity: saisie.quantite,
        status: "pending",
      })
      .select("id")
      .single(),
    "ajout manuel",
  );
  return true;
}

/** Restitution validée (deuxième étape) : seulement si la ligne est encore en attente. Faux : déjà traitée par un collègue. */
export async function redonner(acces: AccesAFaire, userId: string, id: string): Promise<boolean> {
  return Boolean(
    verifier(
      await supabaseAdmin.from("parts_to_return").update({ status: "returned", returned_at: new Date().toISOString(), returned_by: userId }).eq("id", id).eq("concession_id", acces.concessionId).eq("status", "pending").select("id").maybeSingle(),
      "restitution",
    ),
  );
}

/** Retour en attente depuis l'historique (après confirmation à l'écran). */
export async function remettreEnAttente(acces: AccesAFaire, id: string): Promise<boolean> {
  return Boolean(
    verifier(await supabaseAdmin.from("parts_to_return").update({ status: "pending", returned_at: null, returned_by: null }).eq("id", id).eq("concession_id", acces.concessionId).eq("status", "returned").select("id").maybeSingle(), "remise en attente"),
  );
}

/**
 * Aligne les lignes « à redonner » d'une intervention sur ses pièces empruntées (création, modification, renvoi d'un
 * brouillon) : jamais de doublon, une pièce déjà redonnée n'est pas touchée. `supabase` est le client de l'appelant :
 * seul l'auteur de l'intervention, hors consultation Super-Admin. Faux : rien n'a pu être noté.
 */
export async function synchroniserEmprunts(supabase: Client, userId: string, interventionId: string, emprunts: Emprunt[]): Promise<boolean> {
  try {
    const [acces, lue] = await Promise.all([accesAFaire(supabase), supabase.from("interventions").select("id, tech_id, concession_id, ferme_id, equipement_id").eq("id", interventionId).maybeSingle()]);
    if (!acces?.ecriture || lue.error || !lue.data || lue.data.tech_id !== userId || lue.data.concession_id !== acces.concessionId) return false;
    const concessionId = acces.concessionId;
    const existantes = verifier(await supabaseAdmin.from("parts_to_return").select("id, part_reference, part_name, quantity, lender_id, status").eq("intervention_id", interventionId).eq("concession_id", concessionId), "lignes de l'intervention");
    const noms = await nomsDe(concessionId, [userId, ...emprunts.map((e) => e.preteurId)]);
    // Un prêteur inconnu de la concession (ou soi-même) est ignoré : la pièce redevient « ma propre pièce ».
    const voulus = emprunts.filter((e) => e.preteurId !== userId && noms.has(e.preteurId));
    const plan = planEmprunts(
      existantes.map((e) => ({ id: e.id, reference: e.part_reference ?? "", designation: e.part_name, quantite: e.quantity, preteurId: e.lender_id, rendue: e.status === "returned" })),
      voulus,
    );
    if (plan.ajouter.length === 0 && plan.modifier.length === 0 && plan.retirer.length === 0) return true;
    if (plan.ajouter.length > 0) {
      let fermeId = lue.data.ferme_id;
      if (!fermeId && lue.data.equipement_id) fermeId = (await supabase.from("equipements").select("ferme_id").eq("id", lue.data.equipement_id).maybeSingle()).data?.ferme_id ?? null;
      const catalogue = await piecesCatalogue(concessionId, plan.ajouter.map((e) => e.reference));
      verifier(
        await supabaseAdmin
          .from("parts_to_return")
          .insert(
            plan.ajouter.map((e) => ({
              concession_id: concessionId,
              intervention_id: interventionId,
              ferme_id: fermeId,
              borrower_id: userId,
              borrower_name: noms.get(userId) ?? "",
              lender_id: e.preteurId,
              lender_name: noms.get(e.preteurId) ?? "",
              part_id: catalogue.get(e.reference) ?? null,
              part_reference: e.reference,
              part_name: e.designation || e.reference,
              quantity: e.quantite,
              status: "pending",
            })),
          )
          .select("id"),
        "emprunts ajoutés",
      );
    }
    for (const m of plan.modifier) verifier(await supabaseAdmin.from("parts_to_return").update({ quantity: m.quantite, part_name: m.designation }).eq("id", m.id).eq("concession_id", concessionId).eq("status", "pending"), "emprunt modifié");
    if (plan.retirer.length > 0) verifier(await supabaseAdmin.from("parts_to_return").delete().in("id", plan.retirer).eq("concession_id", concessionId).eq("intervention_id", interventionId).eq("status", "pending"), "emprunts retirés");
    await prevenirARedonner(concessionId);
    return true;
  } catch (e) {
    console.error("synchroniserEmprunts:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Canal temps réel de la concession, dérivé avec la clé du serveur : impossible à deviner, et sans aucun contenu. */
export async function canalARedonner(concessionId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("a_redonner_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`a-redonner:${concessionId}`)));
  return `lf-aredonner-${Array.from(signature.slice(0, 20), (o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel (Supabase Realtime, diffusion) : la liste a changé. Un échec ne bloque jamais l'écriture. */
export async function prevenirARedonner(concessionId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle) return;
  try {
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, body: JSON.stringify({ messages: [{ topic: await canalARedonner(concessionId), event: "pieces", payload: {} }] }) });
    if (!res.ok) console.error("pièces à redonner (signal):", res.status);
  } catch (e) {
    console.error("pièces à redonner (signal):", e instanceof Error ? e.message : e);
  }
}
