import { separerTrajet } from "./traite";
// Accès aux données Supabase depuis le navigateur. Le cloisonnement par concession est
// imposé par la base (RLS) : aucun filtre de concession n'est nécessaire ici.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { docTechniqueObsolete } from "./documents-regles";
import type { InfosArticle } from "./catalogue-regles";
import { enDataUrl } from "./images";
import type { Categorie, Concession, DocTechnique, Equipement, Ferme, IdentiteTechnique, Intervention, LigneAstreinte, LigneCatalogue, Membre, Piece, PieceCatalogue, Profil, Rappel, RobotSaisi, TypeIntervention } from "./traite";
import { lireTypeHorsRobot, droitsConseil, classerPieces, NoteModifiee, NoteTropLongue, motifRecherche, motsRecherche, ALERTE_DEFAUT, separerPresenceClient, kitValide, lireEtatAcces, categorieDepuisBase, cibleDepuisBase, formaterAnciennesRefs, motifReferenceExacte, pieceEnDoublon, GENERATIONS, generationDepuisBase, generationPourModele, identiteAEnregistrer, modeleDepuisBase, modeleDocDepuisBase, optionDocDepuisBase, optionsDepuisBase, orientationDepuisBase, periodeDepuisBase } from "./traite";

function verifier<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data == null) throw new Error("Aucune donnée reçue");
  return res.data;
}

export async function chargerProfil(userId: string): Promise<Profil | null> {
  // La base dit elle-même qui est le compte, s'il est Super-Admin, et quelle concession il voit.
  const brut = await supabase.rpc("etat_acces");
  if (brut.error) throw new Error(brut.error.message);
  const etat = lireEtatAcces(brut.data);
  if (!etat) return null;
  // La concession visible est celle du compte, ou celle que le Super-Admin consulte ; aucune si l'accès est suspendu.
  const [c, moi] = await Promise.all([
    etat.concessionEffectiveId
      ? supabase.from("concessions").select("id, name, logo_url, address, phone, secretary_email, alert_min_count, alert_days_window").eq("id", etat.concessionEffectiveId).maybeSingle()
      : Promise.resolve(null),
    supabase.from("profiles").select("full_name, notification_prompt_shown, voir_valeur_pieces").eq("id", userId).maybeSingle(),
  ]);
  if (c?.error) throw new Error(c.error.message);
  // Lecture facultative : sans réponse, ne pas reposer l'invitation ; les droits sont revérifiés côté serveur.
  const concessionId = c?.data?.id ?? etat.concessionId;
  const nom = c?.data?.name ?? etat.concessionNom;
  return {
    id: userId,
    // Le nom du profil de ce compte fait foi ; etat_acces reste le secours si cette lecture est indisponible.
    nomComplet: moi.data?.full_name?.trim() || etat.nomComplet,
    role: etat.role,
    concessionId,
    concessionNom: nom,
    concession: {
      id: concessionId,
      nom,
      logoChemin: c?.data?.logo_url ?? "",
      adresse: c?.data?.address ?? "",
      telephone: c?.data?.phone ?? "",
      emailSecretariat: c?.data?.secretary_email ?? "",
      alerteMin: c?.data?.alert_min_count ?? ALERTE_DEFAUT.min,
      alerteJours: c?.data?.alert_days_window ?? ALERTE_DEFAUT.jours,
    },
    superAdmin: etat.superAdmin,
    suspendue: etat.suspendue,
    inspection: etat.inspection,
    inviteNotificationsVue: moi.error ? true : moi.data?.notification_prompt_shown === true,
    ...(!moi.error && moi.data ? { valeurPieces: moi.data.voir_valeur_pieces === true } : {}),
    // Colonnes du module absentes (script pas encore exécuté) : seul le Super-Admin voit l'onglet, avec l'explication.
    ...(etat.enAttente ? { enAttente: true } : {}),
    ...(etat.choixConseil ? { conseil: droitsConseil({ role: etat.role, superAdmin: etat.superAdmin, ...etat.choixConseil }) } : etat.superAdmin ? { conseil: { onglet: true, creer: false, inactif: true } } : {}),
  };
}

/** Membres de la concession affichée (le filtre écarte le compte du Super-Admin quand il consulte une concession cliente). */
export async function chargerEquipe(concessionId: string): Promise<Membre[]> {
  const [profils, roles] = await Promise.all([
    supabase.from("profiles").select("*").eq("concession_id", concessionId).order("created_at"),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  const parId = new Map(verifier(roles).map((r) => [r.user_id, r.role]));
  return verifier(profils).map((p) => {
    const extra = p as unknown as { actif?: boolean; acces_onglet_conseil?: boolean | null; peut_creer_conseil?: boolean | null };
    return { id: p.id, nomComplet: p.full_name, role: parId.get(p.id) ?? "tech", actif: extra.actif !== false, ...(extra.peut_creer_conseil !== undefined ? { conseilOnglet: extra.acces_onglet_conseil ?? null, conseilCreer: extra.peut_creer_conseil } : {}) };
  });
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
  return lignes.map((f) => ({ id: f.id, nom: f.name, commune: f.city, telephone: f.phone, noteAcces: f.access_notes, adresse: f.address, telephone2: f.phone_secondary, codePortail: f.gate_code, portesIntelligentes: f.smart_gates_count, options: optionsDepuisBase(f.farm_options), dernierEntretien: f.last_maintenance_date, prochainEntretien: f.next_maintenance_date, dernierKit: kitValide(f.last_kit_number), prochainKit: kitValide(f.next_kit_number), notesEntretien: f.maintenance_notes ?? "", secteur: f.sector ?? "", intervalleCompresseur: f.compressor_interval_years, dernierCompresseur: f.last_compressor_service_date, notesCompresseur: f.compressor_service_notes ?? "", email: f.email?.trim() ?? "" }));
}

export async function chargerEquipements(): Promise<Equipement[]> {
  const lignes = await toutLire((d, f) => supabase.from("equipements").select("*").order("created_at").order("id").range(d, f));
  // Les robots créés avec leur ferme ont la même date : le nom ("Robot 1", "Robot 2"...) les départage.
  lignes.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.name.localeCompare(b.name, "fr", { numeric: true }));
  return lignes.map((e) => ({
    id: e.id,
    fermeId: e.ferme_id,
    nom: e.name,
    categorie: categorieDepuisBase(e.category),
    numeroSerie: e.serial_number,
    notes: e.tech_notes,
    modele: modeleDepuisBase(e.robot_model),
    generation: generationDepuisBase(e.generation),
    orientation: orientationDepuisBase(e.orientation),
    options: optionsDepuisBase(e.options),
    dernierEntretien: e.last_maintenance_date,
    prochainEntretien: e.next_maintenance_date,
    notesEntretien: e.maintenance_notes ?? "",
    prochainKit: kitValide(e.next_kit_number),
    miseEnRoute: e.commissioning_date,
    dernierOptitraite: e.last_optitraite_date,
    notesOptitraite: e.optitraite_notes ?? "",
  }));
}

const requeteInterventions = () => supabase.from("interventions").select("*, intervention_parts(*)");
type RequeteInterventions = ReturnType<typeof requeteInterventions>;

/**
 * Interventions de la concession. `depuis` (AAAA-MM-JJ) : seulement à partir de cette date, plus les rapports pas
 * encore saisis dans Codial quelle que soit leur date (le secrétariat ne doit en perdre aucun) ; null : tout l'historique.
 */
export function chargerInterventions(depuis: string | null = null): Promise<Intervention[]> {
  return lireInterventions((r) => (depuis ? r.or(`date.gte.${depuis},processed_erp.eq.false`) : r));
}

/**
 * Interventions de ces équipements antérieures à `avant` : complète l'historique récent sur les fiches ferme et équipement.
 * `fermeId` : ajoute celles rattachées directement à cette ferme (« Autre (hors robot) »).
 */
export function chargerInterventionsAnciennes(equipementIds: string[], avant: string, fermeId?: string): Promise<Intervention[]> {
  if (equipementIds.length === 0 && !fermeId) return Promise.resolve([]);
  // Un robot peut être le premier de l'intervention (`equipement_id`) ou l'un des suivants (`equipement_ids`).
  const robots = `equipement_id.in.(${equipementIds.join(",")}),equipement_ids.ov.{${equipementIds.join(",")}}`;
  if (!fermeId) return lireInterventions((r) => r.or(robots).lt("date", avant));
  const duRobot = equipementIds.length > 0 ? `${robots},` : "";
  return lireInterventions((r) => r.or(`${duRobot}ferme_id.eq.${fermeId}`).lt("date", avant));
}

const typeDepuisBase = (type: string): TypeIntervention => (type === "preventif" || type === "conseil_performance" ? type : "depannage");

/** Tous les conseils de performance de la concession, toutes années confondues (onglet dédié). */
export function chargerConseils(): Promise<Intervention[]> {
  return lireInterventions((r) => r.eq("type", "conseil_performance"));
}

/** Un rapport relu en base, tel qu'il est enregistré maintenant ; null : introuvable. */
export async function chargerIntervention(id: string): Promise<Intervention | null> {
  return (await lireInterventions((r) => r.eq("id", id)))[0] ?? null;
}

/** Comptes-rendus envoyés au client, par intervention. Table absente (script pas encore exécuté) : liste vide. */
export async function chargerEnvoisMail(): Promise<Map<string, { destinataire: string; envoyeLe: string }>> {
  const envois = new Map<string, { destinataire: string; envoyeLe: string }>();
  for (let debut = 0; ; debut += PAGE) {
    const r = await (supabase as unknown as SupabaseClient).from("interventions_mail").select("intervention_id, destinataire, envoye_le").order("intervention_id").range(debut, debut + PAGE - 1);
    if (r.error) {
      if (r.error.code === "42P01" || r.error.code === "PGRST205") return envois;
      throw new Error(r.error.message);
    }
    for (const l of (r.data ?? []) as { intervention_id: string; destinataire: string; envoye_le: string }[]) envois.set(l.intervention_id, { destinataire: l.destinataire, envoyeLe: l.envoye_le });
    if ((r.data ?? []).length < PAGE) return envois;
  }
}

// Colonnes de facturation : ajoutées par `.lovable/sql/facturation.sql`, absentes tant qu'il n'est pas lancé.
function facturationPiece(ligne: unknown): Pick<Piece, "aFacturer" | "tempsFacturableMinutes"> {
  const l = ligne as { is_billable?: boolean | null; billable_labor_minutes?: number | null };
  return typeof l.is_billable === "boolean" ? { aFacturer: l.is_billable, tempsFacturableMinutes: l.billable_labor_minutes ?? 0 } : {};
}

function facturationIntervention(ligne: unknown): Pick<Intervention, "toutFacturer" | "horsRobotFacture"> {
  const l = ligne as { is_full_billable?: boolean | null; non_robot_type?: string | null; non_robot_description?: string | null; non_robot_labor_minutes?: number | null };
  if (typeof l.is_full_billable !== "boolean") return {};
  const type = lireTypeHorsRobot(l.non_robot_type);
  return {
    toutFacturer: l.is_full_billable,
    horsRobotFacture: type ? { ...type, description: l.non_robot_description ?? "", minutes: l.non_robot_labor_minutes ?? 0 } : null,
  };
}

/** La base a-t-elle les colonnes de facturation ? Faux tant que le script n'est pas lancé : les écrans restent comme avant. */
export async function chargerFacturationDisponible(): Promise<boolean> {
  const base = supabase as unknown as SupabaseClient;
  const [pieces, rapports] = await Promise.all([
    base.from("intervention_parts").select("is_billable, billable_labor_minutes").limit(1),
    base.from("interventions").select("is_full_billable, non_robot_type, non_robot_description, non_robot_labor_minutes").limit(1),
  ]);
  const erreur = pieces.error ?? rapports.error;
  if (!erreur) return true;
  if (erreur.code === "42703" || erreur.code === "PGRST204") return false;
  throw new Error(erreur.message);
}

/** Lecture par pages (Supabase renvoie 1000 lignes au plus par requête). */
async function lireInterventions(filtrer: (r: RequeteInterventions) => RequeteInterventions): Promise<Intervention[]> {
  const resultat: Intervention[] = [];
  for (let debut = 0; ; debut += PAGE) {
    const lignes = verifier(
      await filtrer(requeteInterventions())
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(debut, debut + PAGE - 1),
    );
    for (const i of lignes) {
      // La réponse « client présent » est rangée en dernière ligne du compte-rendu : elle en est retirée ici.
      const probleme = separerPresenceClient(i.problem_description);
      const travaux = separerPresenceClient(i.work_done);
      const trajetProbleme = separerTrajet(probleme.texte);
      const trajetTravaux = separerTrajet(travaux.texte);
      resultat.push({
        id: i.id,
        revision: i.revision_brouillon,
        techId: i.tech_id,
        equipementId: i.equipement_id,
        // Le premier robot reste `equipement_id` ; les anciennes lignes n'ont que lui.
        equipementIds: [...new Set([...(i.equipement_id ? [i.equipement_id] : []), ...(i.equipement_ids ?? [])])],
        fermeId: i.ferme_id,
        autreLibelle: i.other_equipment_label ?? "",
        date: i.date,
        type: typeDepuisBase(i.type),
        technicien: i.tech_name,
        dureeMinutes: i.duration_minutes,
        probleme: trajetProbleme.texte,
        travaux: trajetTravaux.texte,
        trajetMinutes: trajetProbleme.trajetMinutes || trajetTravaux.trajetMinutes,
        clientPresent: probleme.clientPresent ?? travaux.clientPresent,
        remarques: i.maintenance_remarks,
        pieces: i.intervention_parts.map((p) => ({
          ...facturationPiece(p),
          reference: p.part_ref,
          designation: p.part_name,
          quantite: p.quantity,
          aRecommander: p.to_reorder,
          sousGarantie: p.under_warranty,
          // Robot de la pièce : absent des anciennes lignes d'une intervention sur un robot (il se déduit alors de l'intervention).
          // Sans robot sur une fiche « robot(s) + Autre » : la pièce a été posée hors robot, et le reste à la modification.
          ...(p.equipement_id ? { equipementId: p.equipement_id } : i.equipement_id && i.other_equipment_label?.trim() ? { equipementId: null } : {}),
          ...(p.is_warranty_auto ? { garantieAuto: true, posePrecedente: p.warranty_previous_date } : {}),
        })),
        ...facturationIntervention(i),
        saisiCodial: i.processed_erp,
        // Colonne facultative : absente de la base, le badge « Modifié après saisie » ne s'affiche simplement pas.
        ...((i as { modified_after_erp?: boolean | null }).modified_after_erp === true ? { modifieApresSaisie: true } : {}),
        numeroVisite: i.preventive_visit_number,
        photos: i.photo_urls,
        astreinte: i.is_on_call,
        heureDebut: i.start_time,
        heureFin: i.end_time,
      });
    }
    if (lignes.length < PAGE) return resultat;
  }
}

export type SaisieFerme = {
  id?: string;
  nom: string;
  commune: string;
  telephone: string;
  /** Absent : adresse conservée ; vide : adresse effacée. */
  email?: string;
  noteAcces: string;
  adresse: string;
  telephone2: string;
  codePortail: string;
  portesIntelligentes: number;
  options: Ferme["options"];
  /** À la création seulement : parc de robots créé avec la ferme. */
  robots?: RobotSaisi[];
  /** À la création seulement : créer aussi l'équipement "Portes intelligentes" (catégorie Autre). */
  creerPortes?: boolean;
};

/** Modification d'une ferme, ou création de la ferme et de son parc de robots ensemble (tout ou rien). */
export async function enregistrerFerme(f: SaisieFerme): Promise<string> {
  const portes = Math.max(0, Math.min(50, Math.round(f.portesIntelligentes) || 0));
  const options = optionsDepuisBase(f.options);
  if (f.id) {
    const valeurs = { name: f.nom, city: f.commune, phone: f.telephone, access_notes: f.noteAcces, address: f.adresse.trim(), phone_secondary: f.telephone2.trim(), gate_code: f.codePortail.trim(), smart_gates_count: portes, farm_options: options, ...(f.email !== undefined ? { email: f.email.trim() } : {}) };
    verifier(await supabase.from("fermes").update(valeurs).eq("id", f.id).select("id").single());
    return f.id;
  }
  return verifier(
    await supabase.rpc("creer_ferme_complete", {
      p_name: f.nom,
      p_city: f.commune,
      p_phone: f.telephone,
      p_access_notes: f.noteAcces,
      p_smart_gates_count: portes,
      p_farm_options: options,
      p_robots: (f.robots ?? [])
        .filter((r) => r.nom.trim())
        .map((r, rang) => ({ name: r.nom.trim(), robot_model: r.modele, generation: generationPourModele(r.modele, r.generation) ?? "", orientation: r.orientation ?? "", rang })),
      p_create_gates: (f.creerPortes ?? false) && portes > 0,
      p_address: f.adresse,
      p_phone_secondary: f.telephone2,
      p_gate_code: f.codePortail,
    }),
  );
}

/** `entretien` absent : les dates et notes d'entretien de la fiche ne sont pas touchées. */
/** Dates de mise en route des robots créés avec une ferme (la création de la ferme ne les transmet pas). */
export async function enregistrerMisesEnRoute(fermeId: string, robots: readonly RobotSaisi[]): Promise<void> {
  for (const r of robots) {
    if (!r.nom.trim() || !r.miseEnRoute) continue;
    const maj = await supabase.from("equipements").update({ commissioning_date: r.miseEnRoute }).eq("ferme_id", fermeId).eq("name", r.nom.trim()).select("id");
    if (maj.error) throw new Error(maj.error.message);
  }
}

export type SaisieEquipement = { id?: string; fermeId: string; nom: string; categorie: Categorie; numeroSerie: string; /** Absente : la date de mise en route n'est pas touchée ; "" : effacée. */ miseEnRoute?: string; /** Absent : le dernier Optitraite n'est pas touché ; "" : effacé. */ dernierOptitraite?: string; entretien?: { dernier: string; prochain: string; notes: string }; /** Modification : laisser la colonne « génération » telle qu'elle est en base. */ garderGeneration?: boolean } & IdentiteTechnique;

export async function enregistrerEquipement(e: SaisieEquipement): Promise<string> {
  const { modele, ...identite } = identiteAEnregistrer(e.categorie, e);
  const entretien = e.entretien
    ? { last_maintenance_date: e.entretien.dernier || null, next_maintenance_date: e.entretien.prochain || null, maintenance_notes: e.entretien.notes.trim() || null }
    : {};
  const valeurs = { name: e.nom, category: e.categorie, serial_number: e.numeroSerie, robot_model: modele, ...identite, ...entretien, ...(e.miseEnRoute === undefined ? {} : { commissioning_date: e.miseEnRoute || null }), ...(e.dernierOptitraite === undefined ? {} : { last_optitraite_date: e.dernierOptitraite || null }) };
  if (e.id) {
    const { generation, ...sansGeneration } = valeurs;
    verifier(await supabase.from("equipements").update(e.garderGeneration ? sansGeneration : { ...sansGeneration, generation }).eq("id", e.id).select("id").single());
    return e.id;
  }
  return verifier(await supabase.from("equipements").insert({ ...valeurs, ferme_id: e.fermeId }).select("id").single()).id;
}

/** Correction manuelle du dernier Optitraite et de sa note sur la fiche du robot (l'historique des contrôles n'est pas touché). */
export async function corrigerOptitraite(equipementId: string, date: string, notes: string): Promise<void> {
  verifier(await supabase.from("equipements").update({ last_optitraite_date: date || null, optitraite_notes: notes.trim() || null }).eq("id", equipementId).select("id").single());
}

/**
 * Place maximale d'une note dans l'adresse de la requête (la base accepte davantage). Aucune note plus grande n'est
 * écrite : la version lue tient donc toujours dans la condition de la mise à jour, quelle que soit la longueur.
 */
const NOTE_ADRESSE_MAX = 16_000;

/**
 * Contrôle de version de la note entre techniciens : elle n'est remplacée que si elle contient encore `base`, le texte lu
 * avant la saisie (comparaison et écriture en une seule opération). Sinon `NoteModifiee` rend la version du collègue.
 */
export async function enregistrerNote(equipementId: string, texte: string, base: string): Promise<void> {
  if (new URLSearchParams({ t: texte }).toString().length - 2 > NOTE_ADRESSE_MAX) throw new NoteTropLongue();
  const ecrites = verifier(await supabase.from("equipements").update({ tech_notes: texte }).eq("id", equipementId).eq("tech_notes", base).select("id"));
  if (ecrites.length > 0) return;
  const actuelle = verifier(await supabase.from("equipements").select("tech_notes").eq("id", equipementId).single()).tech_notes;
  // Déjà enregistrée par un premier envoi dont la réponse s'est perdue.
  if (actuelle === texte) return;
  if (actuelle === base) throw new Error("La note n'a pas pu être enregistrée.");
  throw new NoteModifiee(actuelle);
}

export type { SaisieIntervention } from "./traite";

export class RapportCodialModifie extends Error {
  constructor() { super("Ce rapport a été modifié depuis son ouverture. La liste a été rechargée : relisez la nouvelle version avant de valider Codial."); }
}
/** Version vérifiée dans l’écriture elle-même, jamais lecture puis écriture sans condition. */
export async function marquerCodial(interventionId: string, saisi: boolean, revision?: number): Promise<void> {
  if (revision === undefined) throw new RapportCodialModifie();
  const r = await supabase.from("interventions")
    .update({ processed_erp: saisi, ...(saisi ? { modified_after_erp: false } : {}) })
    .eq("id", interventionId).eq("revision_brouillon", revision).select("id").maybeSingle();
  if (r.error) verifier(r);
  if (!r.data) throw new RapportCodialModifie();
}

/** Chaque rapport garde la version relue à l’ouverture de la confirmation. */
export async function marquerCodialGroupe(interventionIds: string[], revisions: Readonly<Record<string, number | undefined>> = {}): Promise<void> {
  for (const id of [...new Set(interventionIds)]) await marquerCodial(id, true, revisions[id]);
}

// ---------------------------------------------------------------------------
// Catalogue de pièces
// ---------------------------------------------------------------------------

/** Le code-barres existe déjà sur une autre pièce du catalogue. */
export class CodeBarresDejaPris extends Error {}

type LigneCatalogueBase = { id: string; barcode: string; part_ref: string; part_name: string; old_refs: string };
const versPiece = (l: LigneCatalogueBase): PieceCatalogue => ({ id: l.id, codeBarres: l.barcode, reference: l.part_ref, designation: l.part_name, anciennesRefs: l.old_refs });
const COLONNES_CATALOGUE = "id, barcode, part_ref, part_name, old_refs";

/** Code exact pour un scan fait avant la fin du chargement du catalogue. */
export async function chercherPieceParCode(code: string): Promise<PieceCatalogue | null> {
  const res = await supabase.from("parts_catalog").select(COLONNES_CATALOGUE).eq("barcode", code.trim()).maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data ? versPiece(res.data) : null;
}

/** La fiche du catalogue qui porte déjà cette référence ou ce code-barres, demandée à la base avant un ajout. */
export async function chercherDoublonPiece(reference: string, codeBarres: string): Promise<PieceCatalogue | null> {
  const codes = [...new Set([codeBarres.trim(), reference.trim()].filter(Boolean))];
  const lectures = await Promise.all([
    supabase.from("parts_catalog").select(COLONNES_CATALOGUE).filter("part_ref", "imatch", motifReferenceExacte(reference)).limit(5),
    supabase.from("parts_catalog").select(COLONNES_CATALOGUE).in("barcode", codes).limit(5),
  ]);
  return pieceEnDoublon(lectures.flatMap((r) => verifier(r).map(versPiece)), { reference, codeBarres });
}

export async function chargerCatalogue(): Promise<PieceCatalogue[]> {
  const lignes = await toutLire((d, f) => supabase.from("parts_catalog").select(COLONNES_CATALOGUE).order("part_ref").order("id").range(d, f));
  return lignes.map(versPiece);
}

/**
 * Recherche de pièces faite par la base (tout le catalogue de la concession, quelle que soit sa taille) :
 * chaque mot doit figurer dans la référence, le nom, le code-barres ou les anciennes références.
 */
export async function rechercherPieces(texte: string): Promise<PieceCatalogue[]> {
  const mots = motsRecherche(texte);
  if (mots.length === 0) return [];
  let requete = supabase.from("parts_catalog").select(COLONNES_CATALOGUE);
  for (const mot of mots) {
    const motif = motifRecherche(mot);
    requete = requete.or(["part_ref", "part_name", "barcode", "old_refs"].map((colonne) => `${colonne}.imatch."${motif}"`).join(","));
  }
  // Plus large que l'affichage : le classement (référence d'abord) se fait ensuite sur ces lignes.
  const lignes = verifier(await requete.order("part_ref").order("id").limit(200));
  return classerPieces(lignes.map(versPiece), texte);
}

export type InfosCatalogue = {
  /** Nombre exact d'articles de la concession, compté par la base ; null si le comptage a échoué. */
  total: number | null;
  /** Prix, stock et fournisseur par identifiant de pièce ; null tant que ces colonnes n'existent pas dans la table. */
  infos: Map<string, InfosArticle> | null;
};

type LigneInfos = { id: string; fournisseur: string | null; marque: string | null; prix_ht: number | string | null; prix_ttc: number | string | null; stock: number | string | null };
type PageInfos = { data: LigneInfos[] | null; error: { message: string; code?: string } | null };
const enNombre = (v: number | string | null): number | null => {
  const n = v === null || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Prix et stock concession, lus à part du catalogue et réservés à l'onglet Pièces : par tranches de 1 000 lignes
 * (aucune limite au-delà), avec le vrai total compté par la base. Ces colonnes sont ajoutées par l'utilisateur et
 * absentes des types générés ; tant qu'elles manquent, `infos` vaut null et le reste de l'application ne change pas.
 */
export async function chargerInfosCatalogue(): Promise<InfosCatalogue> {
  const compte = await supabase.from("parts_catalog").select("id", { count: "exact", head: true });
  const total = compte.error ? null : compte.count;
  const table = () => (supabase as unknown as { from: (t: string) => { select: (c: string) => { order: (c: string) => { range: (d: number, f: number) => PromiseLike<PageInfos> } } } }).from("parts_catalog");
  const infos = new Map<string, InfosArticle>();
  for (let debut = 0; ; debut += PAGE) {
    let page = await (supabase as unknown as { rpc: (n: string, a: { p_debut: number; p_fin: number }) => PromiseLike<PageInfos> }).rpc("infos_catalogue", { p_debut: debut, p_fin: debut + PAGE - 1 });
    if (page.error?.code === "PGRST202" || page.error?.code === "42883") {
      const brut = await table().select("id, fournisseur, marque, stock").order("id").range(debut, debut + PAGE - 1);
      page = { ...brut, data: brut.data?.map(l => ({ ...l, prix_ht: null, prix_ttc: null })) ?? null };
    }
    if (page.error) {
      if (page.error.code === "42703" || page.error.code === "PGRST204") return { total, infos: null };
      throw new Error(page.error.message);
    }
    const lignes = page.data ?? [];
    for (const l of lignes) infos.set(l.id, { fournisseur: l.fournisseur ?? "", marque: l.marque ?? "", prixHt: enNombre(l.prix_ht), prixTtc: enNombre(l.prix_ttc), stock: enNombre(l.stock) });
    if (lignes.length < PAGE) return { total, infos };
  }
}

export type SaisiePieceCatalogue = LigneCatalogue & { id?: string };

/** Crée la pièce, ou la met à jour (par son identifiant, sinon par son code-barres). */
export async function enregistrerPieceCatalogue(p: SaisiePieceCatalogue): Promise<PieceCatalogue> {
  // Les anciennes références ne sont touchées que si la saisie les donne (un scan de sachet ne les efface pas).
  const valeurs = {
    barcode: p.codeBarres.trim(),
    part_ref: p.reference.trim(),
    part_name: p.designation.trim(),
    ...(p.anciennesRefs !== undefined ? { old_refs: formaterAnciennesRefs(p.anciennesRefs) } : {}),
  };
  // Un ajout n'écrase jamais une fiche existante : un code-barres déjà pris est refusé.
  const res = p.id
    ? await supabase.from("parts_catalog").update(valeurs).eq("id", p.id).select(COLONNES_CATALOGUE).single()
    : await supabase.from("parts_catalog").insert(valeurs).select(COLONNES_CATALOGUE).single();
  if (res.error?.code === "23505") throw new CodeBarresDejaPris();
  return versPiece(verifier(res));
}

export async function supprimerPieceCatalogue(id: string): Promise<void> {
  verifier(await supabase.from("parts_catalog").delete().eq("id", id).select("id").single());
}

/** Import par lots : une pièce dont le code-barres existe déjà est mise à jour, jamais doublée. */
export async function importerCatalogue(lignes: LigneCatalogue[], progres?: (faites: number) => void): Promise<number> {
  let total = 0;
  // Sans colonne d'anciennes références dans le fichier, celles du catalogue sont laissées telles quelles.
  const avecAnciennes = lignes.some((l) => l.anciennesRefs !== undefined);
  for (let debut = 0; debut < lignes.length; debut += 500) {
    const lot = lignes
      .slice(debut, debut + 500)
      .map((l) => ({ barcode: l.codeBarres, part_ref: l.reference, part_name: l.designation, ...(avecAnciennes ? { old_refs: l.anciennesRefs ?? "" } : {}) }));
    total += verifier(await supabase.from("parts_catalog").upsert(lot, { onConflict: "concession_id,barcode" }).select("id")).length;
    progres?.(Math.min(lignes.length, debut + 500));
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

// ---------------------------------------------------------------------------
// Documents techniques (PDF) : lus par tous les membres, gérés par l'admin (la base refuse les autres rôles)
// ---------------------------------------------------------------------------

const DOCS = "technical-docs";
const COLONNES_DOC = "id, title, file_path, target_category, target_model, target_generations, required_option";
type LigneDoc = { id: string; title: string; file_path: string; target_category: string; target_model: string; target_generations: string[]; required_option: string | null };

const versDoc = (l: LigneDoc): DocTechnique => ({
  id: l.id,
  titre: l.title,
  chemin: l.file_path,
  categorieCible: cibleDepuisBase(l.target_category),
  modeleCible: modeleDocDepuisBase(l.target_model),
  generations: GENERATIONS.filter((g) => l.target_generations.includes(g)),
  optionRequise: optionDocDepuisBase(l.required_option),
});

export async function chargerDocs(): Promise<DocTechnique[]> {
  const lignes = await toutLire((d, f) => supabase.from("technical_docs").select(COLONNES_DOC).order("title").order("id").range(d, f));
  return lignes.filter((l) => !docTechniqueObsolete(l.title)).map(versDoc);
}

export type SaisieDoc = Pick<DocTechnique, "titre" | "categorieCible" | "modeleCible" | "generations" | "optionRequise">;

const valeursDoc = (d: SaisieDoc) => ({
  title: d.titre.trim(),
  target_category: d.categorieCible,
  target_model: d.modeleCible,
  target_generations: d.generations,
  required_option: d.optionRequise,
});

/** Dépose le PDF puis enregistre sa fiche ; si la fiche échoue, le fichier est retiré. */
export async function ajouterDoc(concessionId: string, d: SaisieDoc, pdf: Blob): Promise<DocTechnique> {
  const chemin = `${concessionId}/${crypto.randomUUID()}.pdf`;
  const depot = await supabase.storage.from(DOCS).upload(chemin, pdf, { contentType: "application/pdf" });
  if (depot.error) throw new Error(depot.error.message);
  try {
    return versDoc(verifier(await supabase.from("technical_docs").insert({ ...valeursDoc(d), file_path: chemin, file_url: chemin }).select(COLONNES_DOC).single()));
  } catch (e) {
    void supabase.storage.from(DOCS).remove([chemin]);
    throw e;
  }
}

export async function modifierDoc(id: string, d: SaisieDoc): Promise<DocTechnique> {
  return versDoc(verifier(await supabase.from("technical_docs").update(valeursDoc(d)).eq("id", id).select(COLONNES_DOC).single()));
}

/**
 * Supprime le fichier, puis la fiche. Dans cet ordre, un échec laisse toujours la fiche en place :
 * l'admin peut relancer la suppression (retirer un fichier déjà absent n'est pas une erreur).
 */
export async function supprimerDoc(doc: Pick<DocTechnique, "id" | "chemin">): Promise<void> {
  const retrait = await supabase.storage.from(DOCS).remove([doc.chemin]);
  if (retrait.error) throw new Error(retrait.error.message);
  verifier(await supabase.from("technical_docs").delete().eq("id", doc.id).select("id").single());
}

/** Durée de validité des liens d'ouverture ; ils sont renouvelés bien avant. */
export const VALIDITE_LIENS_S = 2 * 3600;

/** Liens temporaires d'ouverture des PDF (dossier privé, réservé aux membres de la concession), par emplacement. */
export async function lierDocs(chemins: string[]): Promise<Record<string, string>> {
  if (chemins.length === 0) return {};
  const res = await supabase.storage.from(DOCS).createSignedUrls(chemins, VALIDITE_LIENS_S);
  if (res.error) throw new Error(res.error.message);
  const liens: Record<string, string> = {};
  for (const l of res.data) if (l.path && l.signedUrl && !l.error) liens[l.path] = l.signedUrl;
  return liens;
}

// ---------------------------------------------------------------------------
// Photos d'intervention (dossier privé : déposées et lues par les membres de la concession)
// ---------------------------------------------------------------------------

const PHOTOS = "intervention-photos";

/** Dépose une photo déjà compressée (JPEG) et renvoie son emplacement. */
export async function envoyerPhoto(concessionId: string, photo: Blob): Promise<string> {
  const chemin = `${concessionId}/${crypto.randomUUID()}.jpg`;
  const depot = await supabase.storage.from(PHOTOS).upload(chemin, photo, { contentType: "image/jpeg" });
  if (depot.error) throw new Error(depot.error.message);
  return chemin;
}

/** Liens temporaires d'affichage des photos, par emplacement. */
export async function lierPhotos(chemins: string[]): Promise<Record<string, string>> {
  if (chemins.length === 0) return {};
  const res = await supabase.storage.from(PHOTOS).createSignedUrls(chemins, 3600);
  if (res.error) throw new Error(res.error.message);
  const liens: Record<string, string> = {};
  for (const l of res.data) if (l.path && l.signedUrl && !l.error) liens[l.path] = l.signedUrl;
  return liens;
}

// ---------------------------------------------------------------------------
// Rappels "À prévoir à la prochaine visite"
// ---------------------------------------------------------------------------

const COLONNES_RAPPEL = "id, equipement_id, description, created_by_name, created_at";
type LigneRappel = { id: string; equipement_id: string; description: string; created_by_name: string; created_at: string };
const versRappel = (l: LigneRappel): Rappel => ({ id: l.id, equipementId: l.equipement_id, description: l.description, auteur: l.created_by_name, date: l.created_at.slice(0, 10) });

/** Rappels encore à faire, du plus ancien au plus récent. */
export async function chargerRappels(): Promise<Rappel[]> {
  const lignes = await toutLire((d, f) => supabase.from("equipment_followups").select(COLONNES_RAPPEL).eq("is_done", false).order("created_at").order("id").range(d, f));
  return lignes.map(versRappel);
}

/** L'auteur est inscrit par la base (nom du compte connecté). */
export async function ajouterRappel(equipementId: string, description: string): Promise<Rappel> {
  return versRappel(verifier(await supabase.from("equipment_followups").insert({ equipement_id: equipementId, description: description.trim() }).select(COLONNES_RAPPEL).single()));
}

/** La date et le nom de celui qui marque "fait" sont inscrits par la base. */
export async function marquerRappelFait(id: string): Promise<void> {
  verifier(await supabase.from("equipment_followups").update({ is_done: true }).eq("id", id).select("id").single());
}

// ---------------------------------------------------------------------------
// Feuille d'astreinte : la base ne montre à un technicien que ses lignes, à l'admin et au secrétariat celles de toute la concession
// ---------------------------------------------------------------------------

const COLONNES_ASTREINTE = "id, tech_id, tech_name, intervention_id, ferme_name, entry_date, start_time, end_time, duration_minutes, period_type, reason, sent_to_secretary";
type LigneAstreinteBase = {
  id: string;
  tech_id: string;
  tech_name: string;
  intervention_id: string | null;
  ferme_name: string;
  entry_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  period_type: string;
  reason: string;
  sent_to_secretary: boolean;
};
const versAstreinte = (l: LigneAstreinteBase): LigneAstreinte => ({
  id: l.id,
  techId: l.tech_id,
  technicien: l.tech_name,
  interventionId: l.intervention_id,
  ferme: l.ferme_name,
  date: l.entry_date,
  debut: l.start_time,
  fin: l.end_time,
  minutes: l.duration_minutes,
  periode: periodeDepuisBase(l.period_type),
  motif: l.intervention_id && !l.start_time && !l.end_time && /— Trajet : \d+ min \(ligne sans horaires\)$/.test(l.reason) ? "Temps de trajet (aller / retour)" : l.reason,
  envoyee: l.sent_to_secretary,
});

export async function chargerAstreintes(): Promise<LigneAstreinte[]> {
  const lignes = await toutLire((d, f) => supabase.from("on_call_entries").select(COLONNES_ASTREINTE).order("entry_date").order("start_time").order("id").range(d, f));
  return lignes.map(versAstreinte);
}

export type SaisieAstreinte = Pick<LigneAstreinte, "techId" | "technicien" | "ferme" | "date" | "debut" | "fin" | "minutes" | "periode" | "motif"> & { id?: string; /** Portion ajoutée à une ligne issue d'une intervention : elle reste rattachée à celle-ci. */ interventionId?: string | null };

const valeursAstreinte = (l: SaisieAstreinte) => ({
  ferme_name: l.ferme.trim(),
  entry_date: l.date,
  start_time: l.debut,
  end_time: l.fin,
  duration_minutes: Math.max(0, Math.min(2880, Math.round(l.minutes) || 0)),
  period_type: l.periode,
  reason: l.motif.trim(),
});

/**
 * Ligne manuelle ajoutée, ou ligne corrigée. La durée est recalculée par la base quand les deux heures sont données.
 * `suite` : les autres portions de la même saisie (ex. après minuit un vendredi), ajoutées en un seul envoi ; si la
 * correction de la ligne d'origine échoue ensuite, elles sont retirées.
 */
export async function enregistrerAstreinte(l: SaisieAstreinte, suite: SaisieAstreinte[] = []): Promise<LigneAstreinte[]> {
  const ajouts = (l.id ? suite : [l, ...suite]).map((x) => ({ ...valeursAstreinte(x), tech_id: x.techId, tech_name: x.technicien, ...(x.interventionId ? { intervention_id: x.interventionId } : {}) }));
  const ajoutees = ajouts.length > 0 ? verifier(await supabase.from("on_call_entries").insert(ajouts).select(COLONNES_ASTREINTE)).map(versAstreinte) : [];
  if (!l.id) return ajoutees;
  const maj = await supabase.from("on_call_entries").update(valeursAstreinte(l)).eq("id", l.id).select(COLONNES_ASTREINTE).single();
  if (maj.error && ajoutees.length > 0) await supabase.from("on_call_entries").delete().in("id", ajoutees.map((x) => x.id));
  return [versAstreinte(verifier(maj)), ...ajoutees];
}

export async function supprimerAstreinte(id: string): Promise<void> {
  verifier(await supabase.from("on_call_entries").delete().eq("id", id).select("id").single());
}

export async function marquerAstreintesEnvoyees(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  verifier(await supabase.from("on_call_entries").update({ sent_to_secretary: true }).in("id", ids).select("id"));
}

