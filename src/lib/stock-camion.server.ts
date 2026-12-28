// « Pièces reçues / Stock camion » côté serveur : suivi STRICTEMENT personnel (`user_id` = compte connecté).
// Les comptes n'ont aucun accès direct à `technician_pending_orders` ni `technician_van_stock` : tout passe par ici,
// après vérification de la concession visible et du mode lecture seule du Super-Admin (`accesAFaire`).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { accesAFaire, type AccesAFaire } from "./a-faire.server";
import { clePiece, commandesVoulues, lignesDeLaPiece, mouvementsStock, planCommandes, posesHorsEmprunt, stockApres, type CommandeCamion, type LigneStock, type PieceSaisie, type PieceSuivie } from "./stock-regles";
import { normaliserReference } from "./traite";

type Client = SupabaseClient<Database>;
type Reponse = { data: unknown; error: { message: string } | null };
export type ContenuStock = { attente: CommandeCamion[]; recues: CommandeCamion[]; stock: LigneStock[] };
type Piece = Omit<PieceSuivie, "quantite">;

const HISTORIQUE_MAX = 60;
const ESSAIS = 4;
const COLONNES = "id, part_reference, part_name, quantity, status, created_at, received_at, ferme_id";
const maintenant = () => new Date().toISOString();

function verifier<R extends Reponse>(res: R, quoi: string): Extract<R, { error: null }>["data"] {
  if (res.error) {
    console.error(`stock camion (${quoi}):`, res.error.message);
    throw new Error("stock_camion_indisponible");
  }
  return res.data as Extract<R, { error: null }>["data"];
}

/** Pièces à recevoir, dernières pièces reçues et contenu du camion du compte connecté, dans la concession visible. */
export async function lireStockCamion(acces: AccesAFaire, userId: string): Promise<ContenuStock> {
  const commandes = () => supabaseAdmin.from("technician_pending_orders").select(COLONNES).eq("user_id", userId).eq("concession_id", acces.concessionId);
  const [attente, recues, stock] = await Promise.all([
    commandes().eq("status", "pending").order("created_at", { ascending: false }).order("id").limit(500),
    commandes().eq("status", "received").order("received_at", { ascending: false }).order("id").limit(HISTORIQUE_MAX),
    supabaseAdmin.from("technician_van_stock").select("id, part_reference, part_name, quantity, updated_at").eq("user_id", userId).eq("concession_id", acces.concessionId).order("part_name").order("id").limit(2000),
  ]);
  const enAttente = verifier(attente, "à recevoir");
  const dejaRecues = verifier(recues, "historique");
  const fermeIds = [...new Set([...enAttente, ...dejaRecues].flatMap((l) => (l.ferme_id ? [l.ferme_id] : [])))];
  const fermes = fermeIds.length ? verifier(await supabaseAdmin.from("fermes").select("id, name").eq("concession_id", acces.concessionId).in("id", fermeIds), "fermes") : [];
  const nomFerme = new Map(fermes.map((f) => [f.id, f.name]));
  const commande = (l: (typeof enAttente)[number]): CommandeCamion => ({
    id: l.id,
    reference: l.part_reference ?? "",
    designation: l.part_name,
    quantite: l.quantity,
    recue: l.status === "received",
    creeLe: l.created_at,
    recueLe: l.received_at,
    fermeNom: nomFerme.get(l.ferme_id ?? "") ?? "",
  });
  return {
    attente: enAttente.map(commande),
    recues: dejaRecues.map(commande),
    stock: verifier(stock, "camion").map((l) => ({ id: l.id, reference: l.part_reference ?? "", designation: l.part_name, quantite: l.quantity, majLe: l.updated_at })),
  };
}

/** Fiches catalogue de la concession pour ces références : la clé d'une pièce en dépend, donc une lecture ratée arrête tout. */
async function idsCatalogue(concessionId: string, references: string[]): Promise<(reference: string) => string | null> {
  const refs = [...new Set(references.map((r) => r.trim()).filter(Boolean))];
  if (refs.length === 0) return () => null;
  const trouvees = verifier(await supabaseAdmin.from("parts_catalog").select("id, part_ref").eq("concession_id", concessionId).in("part_ref", refs), "catalogue");
  const parRef = new Map(trouvees.map((p) => [normaliserReference(p.part_ref), p.id]));
  return (reference) => parRef.get(normaliserReference(reference)) ?? null;
}

/**
 * Entrée (+) ou sortie (−) d'une pièce dans le camion, sans jamais passer sous 0. La mise à jour n'est acceptée que
 * si la quantité lue n'a pas bougé entre-temps (deux appuis rapprochés), sinon elle est rejouée.
 * `creer` : ajoute la référence si elle n'est pas encore dans le camion (jamais pour une sortie).
 */
async function bougerStock(concessionId: string, userId: string, piece: Piece, delta: number, creer: boolean): Promise<void> {
  let reste = delta;
  for (let essai = 0; essai < ESSAIS; essai++) {
    const camion = verifier(await supabaseAdmin.from("technician_van_stock").select("id, quantity, part_key, part_reference, part_id").eq("user_id", userId).eq("concession_id", concessionId).order("id").limit(2000), "camion lu");
    const lignes = lignesDeLaPiece(camion, piece);
    if (lignes.length === 0) {
      if (!creer || reste <= 0) return;
      const cree = await supabaseAdmin
        .from("technician_van_stock")
        .insert({ concession_id: concessionId, user_id: userId, part_id: piece.partId, part_reference: piece.reference || null, part_name: piece.designation || piece.reference, part_key: piece.cle, quantity: reste })
        .select("id")
        .maybeSingle();
      if (!cree.error) return;
      // Créée au même instant par un autre appui : on relit et on additionne.
      if (cree.error.code !== "23505") verifier(cree, "camion ajouté");
      continue;
    }
    let refuse = false;
    for (const m of mouvementsStock(lignes, reste)) {
      const maj = verifier(await supabaseAdmin.from("technician_van_stock").update({ quantity: m.apres, updated_at: maintenant() }).eq("id", m.id).eq("quantity", m.avant).select("id").maybeSingle(), "camion modifié");
      if (!maj) {
        refuse = true;
        break;
      }
      // Ce qui est déjà passé n'est jamais rejoué.
      reste -= m.apres - m.avant;
    }
    if (!refuse || reste === 0) return;
  }
  throw new Error("stock_camion_indisponible");
}

/** Deuxième étape « Valider — Mis dans mon camion » : la ligne passe en reçue, puis sa quantité entre dans le camion. */
export async function recevoir(acces: AccesAFaire, userId: string, id: string): Promise<boolean> {
  const ligne = verifier(
    await supabaseAdmin
      .from("technician_pending_orders")
      .update({ status: "received", received_at: maintenant() })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("concession_id", acces.concessionId)
      .eq("status", "pending")
      .select("id, part_id, part_reference, part_name, part_key, quantity")
      .maybeSingle(),
    "réception",
  );
  if (!ligne) return false;
  try {
    await bougerStock(acces.concessionId, userId, { cle: ligne.part_key, partId: ligne.part_id, reference: ligne.part_reference ?? "", designation: ligne.part_name }, ligne.quantity, true);
  } catch (e) {
    // Le camion n'a pas pu être mis à jour : la pièce reste « à recevoir », rien n'est à moitié fait.
    await supabaseAdmin.from("technician_pending_orders").update({ status: "pending", received_at: null }).eq("id", id).eq("user_id", userId).eq("status", "received");
    throw e;
  }
  return true;
}

/** Réception annulée depuis l'historique (après confirmation) : la pièce redevient « à recevoir » et sort du camion. */
export async function annulerReception(acces: AccesAFaire, userId: string, id: string): Promise<boolean> {
  const ligne = verifier(
    await supabaseAdmin
      .from("technician_pending_orders")
      .update({ status: "pending", received_at: null })
      .eq("id", id)
      .eq("user_id", userId)
      .eq("concession_id", acces.concessionId)
      .eq("status", "received")
      .select("id, part_id, part_reference, part_name, part_key, quantity")
      .maybeSingle(),
    "annulation",
  );
  if (!ligne) return false;
  try {
    await bougerStock(acces.concessionId, userId, { cle: ligne.part_key, partId: ligne.part_id, reference: ligne.part_reference ?? "", designation: ligne.part_name }, -ligne.quantity, false);
  } catch (e) {
    await supabaseAdmin.from("technician_pending_orders").update({ status: "received", received_at: maintenant() }).eq("id", id).eq("user_id", userId).eq("status", "pending");
    throw e;
  }
  return true;
}

/** « + Ajouter une pièce » : entre une quantité dans le camion (référence du catalogue ou texte libre). */
export async function ajouterAuCamion(acces: AccesAFaire, userId: string, saisie: PieceSaisie): Promise<boolean> {
  const reference = saisie.reference.trim();
  const designation = saisie.designation.trim();
  const partId = (await idsCatalogue(acces.concessionId, [reference]))(reference);
  await bougerStock(acces.concessionId, userId, { cle: clePiece({ partId, reference, designation }), partId, reference, designation: designation || reference }, saisie.quantite, true);
  return true;
}

/** Boutons − et + d'une ligne du camion. Faux : la ligne n'existe plus. */
export async function ajusterLigne(acces: AccesAFaire, userId: string, id: string, delta: number): Promise<boolean> {
  for (let essai = 0; essai < ESSAIS; essai++) {
    const lue = verifier(await supabaseAdmin.from("technician_van_stock").select("id, quantity").eq("id", id).eq("user_id", userId).eq("concession_id", acces.concessionId).maybeSingle(), "ligne lue");
    if (!lue) return false;
    const apres = stockApres(lue.quantity, delta);
    if (apres === lue.quantity) return true;
    const maj = verifier(await supabaseAdmin.from("technician_van_stock").update({ quantity: apres, updated_at: maintenant() }).eq("id", id).eq("quantity", lue.quantity).select("id").maybeSingle(), "ligne modifiée");
    if (maj) return true;
  }
  throw new Error("stock_camion_indisponible");
}

/** Corbeille (après confirmation) : la référence quitte le camion. */
export async function retirerLigne(acces: AccesAFaire, userId: string, id: string): Promise<boolean> {
  return Boolean(verifier(await supabaseAdmin.from("technician_van_stock").delete().eq("id", id).eq("user_id", userId).eq("concession_id", acces.concessionId).select("id").maybeSingle(), "ligne retirée"));
}

/**
 * Après l'enregistrement ou la modification d'une intervention par son auteur :
 * - aligne ses « pièces à recevoir » sur les pièces cochées « À commander » (jamais de doublon, une pièce déjà reçue
 *   n'est pas touchée) ; le Secrétariat / Codial n'est pas concerné, il lit toujours les pièces de l'intervention ;
 * - `deduire` (première création seulement, jamais sur un renvoi ni une modification) : sort du camion les pièces
 *   posées qui n'ont pas été empruntées à un collègue, sans stock négatif ni ligne créée.
 * `supabase` est le client de l'appelant. Faux : rien n'a pu être noté ; l'intervention n'en dépend jamais.
 */
export async function suivreIntervention(supabase: Client, userId: string, interventionId: string, saisie: { pieces: (PieceSaisie & { aRecommander: boolean })[]; emprunts: { reference: string; quantite: number }[]; deduire: boolean }): Promise<boolean> {
  try {
    const [acces, lue] = await Promise.all([accesAFaire(supabase), supabase.from("interventions").select("id, tech_id, concession_id, ferme_id, equipement_id").eq("id", interventionId).maybeSingle()]);
    if (!acces?.ecriture || lue.error || !lue.data || lue.data.tech_id !== userId || lue.data.concession_id !== acces.concessionId) return false;
    const concessionId = acces.concessionId;
    const existantes = verifier(await supabaseAdmin.from("technician_pending_orders").select("id, part_key, part_reference, quantity, status").eq("intervention_id", interventionId).eq("user_id", userId).eq("concession_id", concessionId), "lignes de l'intervention");
    if (existantes.length === 0 && saisie.pieces.length === 0) return true;
    const idCatalogue = await idsCatalogue(concessionId, saisie.pieces.map((p) => p.reference));
    const plan = planCommandes(
      existantes.map((e) => ({ id: e.id, cle: e.part_key, reference: e.part_reference, quantite: e.quantity, recue: e.status === "received" })),
      commandesVoulues(saisie.pieces, idCatalogue),
    );
    if (plan.ajouter.length > 0) {
      let fermeId = lue.data.ferme_id;
      if (!fermeId && lue.data.equipement_id) fermeId = (await supabase.from("equipements").select("ferme_id").eq("id", lue.data.equipement_id).maybeSingle()).data?.ferme_id ?? null;
      verifier(
        await supabaseAdmin
          .from("technician_pending_orders")
          .insert(plan.ajouter.map((p) => ({ concession_id: concessionId, user_id: userId, intervention_id: interventionId, ferme_id: fermeId, part_id: p.partId, part_reference: p.reference || null, part_name: p.designation, part_key: p.cle, quantity: p.quantite, status: "pending" })))
          .select("id"),
        "pièces à recevoir ajoutées",
      );
    }
    for (const m of plan.modifier) verifier(await supabaseAdmin.from("technician_pending_orders").update({ quantity: m.quantite }).eq("id", m.id).eq("user_id", userId).eq("status", "pending"), "pièce à recevoir modifiée");
    if (plan.retirer.length > 0) verifier(await supabaseAdmin.from("technician_pending_orders").delete().in("id", plan.retirer).eq("user_id", userId).eq("intervention_id", interventionId).eq("status", "pending"), "pièces à recevoir retirées");
    if (saisie.deduire) for (const p of posesHorsEmprunt(saisie.pieces, saisie.emprunts, idCatalogue)) await bougerStock(concessionId, userId, p, -p.quantite, false);
    await prevenirStock(userId);
    return true;
  } catch (e) {
    console.error("suivreIntervention:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Vrai si cet envoi a déjà créé son intervention (renvoi d'un brouillon) : le camion ne doit pas être débité deux fois. Dans le doute, vrai. */
export async function envoiDejaTraite(supabase: Client, requestId: string): Promise<boolean> {
  const lue = await supabase.from("interventions").select("id").eq("request_id", requestId).limit(1);
  return Boolean(lue.error) || (lue.data?.length ?? 0) > 0;
}

/** Canal temps réel du compte, dérivé avec la clé du serveur : impossible à deviner, et sans aucun contenu. */
export async function canalStock(userId: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("stock_camion_indisponible");
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cle, texte.encode(`stock-camion:${userId}`)));
  return `lf-camion-${Array.from(signature.slice(0, 20), (o) => o.toString(16).padStart(2, "0")).join("")}`;
}

/** Signal temps réel (Supabase Realtime, diffusion) aux autres appareils du même compte. Un échec ne bloque jamais l'écriture. */
export async function prevenirStock(userId: string): Promise<void> {
  const url = process.env["SUPABASE_URL"];
  const cle = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !cle) return;
  try {
    const entetes = new Headers({ apikey: cle, "Content-Type": "application/json" });
    if (!cle.startsWith("sb_")) entetes.set("Authorization", `Bearer ${cle}`);
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, { method: "POST", headers: entetes, body: JSON.stringify({ messages: [{ topic: await canalStock(userId), event: "stock", payload: {} }] }) });
    if (!res.ok) console.error("stock camion (signal):", res.status);
  } catch (e) {
    console.error("stock camion (signal):", e instanceof Error ? e.message : e);
  }
}
