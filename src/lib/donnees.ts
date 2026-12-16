// Accès aux données Supabase depuis le navigateur. Le cloisonnement par concession est
// imposé par la base (RLS) : aucun filtre de concession n'est nécessaire ici.
import { supabase } from "@/integrations/supabase/client";
import { enDataUrl } from "./images";
import type { Categorie, Concession, Equipement, Ferme, Intervention, LigneCatalogue, Membre, Piece, PieceCatalogue, Profil, TypeIntervention } from "./traite";
import { ALERTE_DEFAUT, CATEGORIES } from "./traite";

function verifier<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data == null) throw new Error("Aucune donnée reçue");
  return res.data;
}

export async function chargerProfil(userId: string): Promise<Profil | null> {
  const [profil, role] = await Promise.all([
    supabase.from("profiles").select("id, full_name, concession_id, concessions(name, logo_url, address, phone, secretary_email, alert_min_count, alert_days_window)").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
  ]);
  if (profil.error) throw new Error(profil.error.message);
  if (role.error) throw new Error(role.error.message);
  if (!profil.data) return null;
  return {
    id: profil.data.id,
    nomComplet: profil.data.full_name,
    role: role.data?.role ?? "tech",
    concessionId: profil.data.concession_id,
    concessionNom: profil.data.concessions?.name ?? "",
    concession: {
      id: profil.data.concession_id,
      nom: profil.data.concessions?.name ?? "",
      logoChemin: profil.data.concessions?.logo_url ?? "",
      adresse: profil.data.concessions?.address ?? "",
      telephone: profil.data.concessions?.phone ?? "",
      emailSecretariat: profil.data.concessions?.secretary_email ?? "",
      alerteMin: profil.data.concessions?.alert_min_count ?? ALERTE_DEFAUT.min,
      alerteJours: profil.data.concessions?.alert_days_window ?? ALERTE_DEFAUT.jours,
    },
  };
}

export async function chargerEquipe(): Promise<Membre[]> {
  const [profils, roles] = await Promise.all([
    supabase.from("profiles").select("id, full_name").order("created_at"),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  const parId = new Map(verifier(roles).map((r) => [r.user_id, r.role]));
  return verifier(profils).map((p) => ({ id: p.id, nomComplet: p.full_name, role: parId.get(p.id) ?? "tech" }));
}

const PAGE = 1000;

/** Lit toutes les lignes par pages : Supabase en renvoie 1000 au plus par requête. */
async function toutLire<T>(page: (debut: number, fin: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const tout: T[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const lignes = verifier(await page(debut, debut + PAGE - 1));
    tout.push(...lignes);
    if (lignes.length < PAGE) return tout;
  }
}

export async function chargerFermes(): Promise<Ferme[]> {
  const lignes = await toutLire((d, f) => supabase.from("fermes").select("*").order("name").order("id").range(d, f));
  return lignes.map((f) => ({ id: f.id, nom: f.name, commune: f.city, telephone: f.phone, noteAcces: f.access_notes }));
}

function categorie(valeur: string): Categorie {
  return (CATEGORIES as readonly string[]).includes(valeur) ? (valeur as Categorie) : "Autre";
}

export async function chargerEquipements(): Promise<Equipement[]> {
  const lignes = await toutLire((d, f) => supabase.from("equipements").select("*").order("created_at").order("id").range(d, f));
  return lignes.map((e) => ({
    id: e.id,
    fermeId: e.ferme_id,
    nom: e.name,
    categorie: categorie(e.category),
    numeroSerie: e.serial_number,
    notes: e.tech_notes,
  }));
}

/** Toutes les interventions de la concession, lues par pages (Supabase renvoie 1000 lignes au plus par requête). */
export async function chargerInterventions(): Promise<Intervention[]> {
  const resultat: Intervention[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const lignes = verifier(
      await supabase
        .from("interventions")
        .select("*, intervention_parts(part_ref, part_name, quantity, to_reorder)")
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(debut, debut + PAGE - 1),
    );
    for (const i of lignes) {
      resultat.push({
        id: i.id,
        equipementId: i.equipement_id,
        date: i.date,
        type: (i.type === "preventif" ? "preventif" : "depannage") satisfies TypeIntervention,
        technicien: i.tech_name,
        dureeMinutes: i.duration_minutes,
        probleme: i.problem_description,
        travaux: i.work_done,
        remarques: i.maintenance_remarks,
        pieces: i.intervention_parts.map((p) => ({
          reference: p.part_ref,
          designation: p.part_name,
          quantite: p.quantity,
          aRecommander: p.to_reorder,
        })),
        saisiCodial: i.processed_erp,
      });
    }
    if (lignes.length < PAGE) return resultat;
  }
}

export type SaisieFerme = { id?: string; nom: string; commune: string; telephone: string; noteAcces: string };

export async function enregistrerFerme(f: SaisieFerme): Promise<string> {
  const valeurs = { name: f.nom, city: f.commune, phone: f.telephone, access_notes: f.noteAcces };
  if (f.id) {
    verifier(await supabase.from("fermes").update(valeurs).eq("id", f.id).select("id").single());
    return f.id;
  }
  return verifier(await supabase.from("fermes").insert(valeurs).select("id").single()).id;
}

export type SaisieEquipement = { id?: string; fermeId: string; nom: string; categorie: Categorie; numeroSerie: string };

export async function enregistrerEquipement(e: SaisieEquipement): Promise<string> {
  const valeurs = { name: e.nom, category: e.categorie, serial_number: e.numeroSerie };
  if (e.id) {
    verifier(await supabase.from("equipements").update(valeurs).eq("id", e.id).select("id").single());
    return e.id;
  }
  return verifier(await supabase.from("equipements").insert({ ...valeurs, ferme_id: e.fermeId }).select("id").single()).id;
}

export async function enregistrerNote(equipementId: string, texte: string): Promise<void> {
  verifier(await supabase.from("equipements").update({ tech_notes: texte }).eq("id", equipementId).select("id").single());
}

export type SaisieIntervention = Omit<Intervention, "id" | "saisiCodial">;

/** L'intervention et ses pièces sont enregistrées ensemble : tout ou rien. */
export async function creerIntervention(i: SaisieIntervention): Promise<string> {
  const pieces = i.pieces.map((p: Piece) => ({
    part_ref: p.reference,
    part_name: p.designation,
    quantity: p.quantite,
    to_reorder: p.aRecommander,
  }));
  return verifier(
    await supabase.rpc("creer_intervention", {
      p_equipement_id: i.equipementId,
      p_date: i.date,
      p_type: i.type,
      p_tech_name: i.technicien,
      p_duration_minutes: i.dureeMinutes ?? 0,
      p_problem_description: i.probleme,
      p_work_done: i.travaux,
      p_maintenance_remarks: i.remarques,
      p_parts: pieces,
    }),
  );
}

export async function marquerCodial(interventionId: string, saisi: boolean): Promise<void> {
  verifier(await supabase.from("interventions").update({ processed_erp: saisi }).eq("id", interventionId).select("id").single());
}

// ---------------------------------------------------------------------------
// Catalogue de pièces
// ---------------------------------------------------------------------------

/** Le code-barres existe déjà sur une autre pièce du catalogue. */
export class CodeBarresDejaPris extends Error {}

type LigneCatalogueBase = { id: string; barcode: string; part_ref: string; part_name: string };
const versPiece = (l: LigneCatalogueBase): PieceCatalogue => ({ id: l.id, codeBarres: l.barcode, reference: l.part_ref, designation: l.part_name });
const COLONNES_CATALOGUE = "id, barcode, part_ref, part_name";

export async function chargerCatalogue(): Promise<PieceCatalogue[]> {
  const lignes = await toutLire((d, f) => supabase.from("parts_catalog").select(COLONNES_CATALOGUE).order("part_ref").order("id").range(d, f));
  return lignes.map(versPiece);
}

export type SaisiePieceCatalogue = LigneCatalogue & { id?: string };

/** Crée la pièce, ou la met à jour (par son identifiant, sinon par son code-barres). */
export async function enregistrerPieceCatalogue(p: SaisiePieceCatalogue): Promise<PieceCatalogue> {
  const valeurs = { barcode: p.codeBarres.trim(), part_ref: p.reference.trim(), part_name: p.designation.trim() };
  const res = p.id
    ? await supabase.from("parts_catalog").update(valeurs).eq("id", p.id).select(COLONNES_CATALOGUE).single()
    : await supabase.from("parts_catalog").upsert(valeurs, { onConflict: "concession_id,barcode" }).select(COLONNES_CATALOGUE).single();
  if (res.error?.code === "23505") throw new CodeBarresDejaPris();
  return versPiece(verifier(res));
}

export async function supprimerPieceCatalogue(id: string): Promise<void> {
  verifier(await supabase.from("parts_catalog").delete().eq("id", id).select("id").single());
}

/** Import par lots : une pièce dont le code-barres existe déjà est mise à jour, jamais doublée. */
export async function importerCatalogue(lignes: LigneCatalogue[]): Promise<number> {
  let total = 0;
  for (let debut = 0; debut < lignes.length; debut += 500) {
    const lot = lignes.slice(debut, debut + 500).map((l) => ({ barcode: l.codeBarres, part_ref: l.reference, part_name: l.designation }));
    total += verifier(await supabase.from("parts_catalog").upsert(lot, { onConflict: "concession_id,barcode" }).select("id")).length;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Concession (modifiable par l'admin uniquement : la base refuse les autres rôles)
// ---------------------------------------------------------------------------

export type SaisieConcession = Partial<Omit<Concession, "id" | "logoChemin">>;

export async function enregistrerConcession(id: string, c: SaisieConcession): Promise<void> {
  const valeurs = {
    ...(c.nom !== undefined ? { name: c.nom.trim() } : {}),
    ...(c.adresse !== undefined ? { address: c.adresse.trim() } : {}),
    ...(c.telephone !== undefined ? { phone: c.telephone.trim() } : {}),
    ...(c.emailSecretariat !== undefined ? { secretary_email: c.emailSecretariat.trim() } : {}),
    ...(c.alerteMin !== undefined ? { alert_min_count: c.alerteMin } : {}),
    ...(c.alerteJours !== undefined ? { alert_days_window: c.alerteJours } : {}),
  };
  verifier(await supabase.from("concessions").update(valeurs).eq("id", id).select("id").single());
}

const LOGOS = "concession-logos";

/** Dépose le nouveau logo, l'enregistre sur la concession, puis retire l'ancien fichier. */
export async function envoyerLogo(concession: Pick<Concession, "id" | "logoChemin">, image: Blob): Promise<void> {
  const chemin = `${concession.id}/${crypto.randomUUID()}.png`;
  const depot = await supabase.storage.from(LOGOS).upload(chemin, image, { contentType: "image/png" });
  if (depot.error) throw new Error(depot.error.message);
  try {
    verifier(await supabase.from("concessions").update({ logo_url: chemin }).eq("id", concession.id).select("id").single());
  } catch (e) {
    void supabase.storage.from(LOGOS).remove([chemin]);
    throw e;
  }
  if (concession.logoChemin) void supabase.storage.from(LOGOS).remove([concession.logoChemin]);
}

export async function supprimerLogo(concession: Pick<Concession, "id" | "logoChemin">): Promise<void> {
  verifier(await supabase.from("concessions").update({ logo_url: null }).eq("id", concession.id).select("id").single());
  if (concession.logoChemin) void supabase.storage.from(LOGOS).remove([concession.logoChemin]);
}

/** Logo lu dans le dossier privé des logos (réservé aux membres de la concession), en data URL. */
export async function lireLogo(chemin: string): Promise<string> {
  const res = await supabase.storage.from(LOGOS).download(chemin);
  if (res.error) throw new Error(res.error.message);
  return enDataUrl(res.data);
}
