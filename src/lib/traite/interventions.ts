// Saisie d'une intervention : contrôles, rapport, secrétariat, dictée, brouillons et messages d'erreur.

import { avecTrajet, motifAvecTrajet, separerTrajet, dureeHoraire, lignesFeuilleAstreinte, minutesDeHeure, reconnaitreHeure } from "./astreinte";
import type { Concession, Equipement, Ferme, Intervention, Membre, Piece, Role, TypeIntervention } from "./commun";
import { AUTRE_EQUIPEMENT, LIBELLE_TYPE, estPanneReseau, formatDate, formatDateCourte, nomEquipementDe, normaliserReference, robotsDe, sansAccents } from "./commun";
import type { Emprunt } from "./pieces";
import { bilanFacturation, formatMinutes, libelleHorsRobot, texteFacturation } from "./facturation";
import { aRecommander, robotDePiece, sousGarantie } from "./pieces";

// ---------------------------------------------------------------------------
// Client présent durant l'intervention (mention portée sur le rapport)
// ---------------------------------------------------------------------------

const PRESENCE_CLIENT = "Client présent durant l'intervention : ";

const LIGNE_PRESENCE = /(?:^|\n)[ \t]*Client présent durant l'intervention : (Oui|Non)[ \t]*$/;

/**
 * La réponse est rangée en dernière ligne du compte-rendu enregistré (la base n'a pas de champ pour elle) ;
 * l'application la retire du texte à la lecture et la remet à l'enregistrement. null : aucune ligne ajoutée.
 */
export function avecPresenceClient(texte: string, present: boolean | null | undefined): string {
  const propre = separerPresenceClient(texte).texte;
  if (present === null || present === undefined) return propre;
  return `${propre}${propre ? "\n\n" : ""}${PRESENCE_CLIENT}${present ? "Oui" : "Non"}`;
}

/** Sépare le compte-rendu de la réponse « client présent » rangée en dernière ligne ; null si elle n'y est pas. */
export function separerPresenceClient(texte: string): { texte: string; clientPresent: boolean | null } {
  const fin = texte.trimEnd();
  const trouve = LIGNE_PRESENCE.exec(fin);
  if (!trouve) return { texte, clientPresent: null };
  return { texte: fin.slice(0, trouve.index).trimEnd(), clientPresent: trouve[1] === "Oui" };
}

/** Phrase du rapport PDF et du mail ; "" quand la question n'a pas été posée (anciens rapports). */
export function mentionPresenceClient(present: boolean | null | undefined): string {
  if (present === null || present === undefined) return "";
  return present ? "Le client était présent durant l'intervention." : "Le client n'était pas présent durant l'intervention.";
}

export type ChampObligatoire = "technicien" | "date" | "ferme" | "equipement" | "temps" | "heuresAstreinte" | "compteRendu" | "clientPresent";

export const LIBELLE_CHAMP: Record<ChampObligatoire, string> = {
  heuresAstreinte: "Heures d'astreinte (début et fin)",
  technicien: "Technicien",
  date: "Date",
  ferme: "Ferme",
  equipement: "Équipement",
  temps: "Temps passé (durée ou heures de début et de fin)",
  compteRendu: "Compte-rendu / Travaux effectués",
  clientPresent: "Client présent (Oui / Non)",
};

/**
 * Champs obligatoires encore vides, dans l'ordre du formulaire. Pièces et photos ne sont jamais exigées.
 * `equipement` : true dès qu'un robot ou « Autre (hors robot) » est choisi. Temps : une durée > 0 ou les deux horaires,
 * pour un dépannage seulement (un préventif occupe la journée : aucun temps demandé). Client présent : Oui ou Non.
 */
export function champsManquants(s: { type: TypeIntervention; technicien: string; date: string; ferme: boolean; equipement: boolean; dureeMinutes: number; heureDebut: string | null; heureFin: string | null; compteRendu: string; clientPresent: boolean | null; /** Case « Astreinte » cochée : les heures de début et de fin deviennent obligatoires. */ astreinte?: boolean }): ChampObligatoire[] {
  const manquants: ChampObligatoire[] = [];
  if (!s.ferme) manquants.push("ferme");
  if (!s.equipement) manquants.push("equipement");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) manquants.push("date");
  if (!s.technicien.trim()) manquants.push("technicien");
  if (s.type === "depannage" && !(s.dureeMinutes > 0) && !(s.heureDebut && s.heureFin)) manquants.push("temps");
  if (s.astreinte && !(minutesDeHeure(s.heureDebut) !== null && minutesDeHeure(s.heureFin) !== null)) manquants.push("heuresAstreinte");
  if (!s.compteRendu.trim()) manquants.push("compteRendu");
  if (s.clientPresent === null) manquants.push("clientPresent");
  return manquants;
}

export const PHOTOS_MAX = 3;

/** Plus grande dimension d'une photo après allègement (largeur d'un paysage, hauteur d'un portrait). */
export const PHOTO_COTE_MAX = 1280;

export const PHOTO_QUALITE = 0.75;

/** En dessous de 200 Ko, une photo JPEG est déjà légère : elle est gardée telle quelle. */
export const PHOTO_POIDS_INTACT = 200 * 1024;

/** Limite du dossier de photos : au-delà, l'envoi serait refusé. */
export const PHOTO_POIDS_MAX = 3 * 1024 * 1024;

/** Photo à garder sans la retravailler : JPEG (seul format accepté par le dossier de photos) de moins de 200 Ko. */
export function photoIntacte(octets: number, type: string): boolean {
  return octets > 0 && octets < PHOTO_POIDS_INTACT && type === "image/jpeg";
}

/** Texte de l'indicateur pendant l'allègement : « Compression 2 / 3… » dès qu'il y a plusieurs photos. */
export function libelleCompression(rang: number, total: number): string {
  return total > 1 ? `Compression ${Math.min(rang, total)} / ${total}…` : "Préparation…";
}

/** Taille d'une photo avant envoi : plus grande dimension à 1280 px au plus, proportions gardées, jamais agrandie. */
export function dimensionsPhoto(largeur: number, hauteur: number, max = PHOTO_COTE_MAX): { largeur: number; hauteur: number } {
  const echelle = Math.min(1, max / Math.max(largeur, hauteur, 1));
  return { largeur: Math.max(1, Math.round(largeur * echelle)), hauteur: Math.max(1, Math.round(hauteur * echelle)) };
}

export function formatTemps(i: Pick<Intervention, "type" | "dureeMinutes">): string {
  if (i.type === "preventif") return "Préventif";
  const total = i.dureeMinutes ?? 0;
  if (total <= 0) return "—";
  const h = Math.floor(total / 60);
  const min = total % 60;
  if (h === 0) return `${min} min`;
  return `${h} h ${String(min).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Rapport, secrétariat et dictée
// ---------------------------------------------------------------------------

/**
 * Contenu du rapport PDF remis au client. Les champs sont recopiés un par un : les
 * « Notes entre techs » de l'équipement n'en font volontairement pas partie.
 */
export type DonneesRapport = {
  concession: string;
  adresse: string;
  telephone: string;
  /** Logo de la concession (image PNG ou JPEG en data URL), ajouté au moment de créer le PDF. */
  logo?: string;
  date: string;
  type: TypeIntervention;
  /** Numéro de visite du cycle préventif, null pour un dépannage. */
  numeroVisite: number | null;
  technicien: string;
  ferme: string;
  ville: string;
  equipement: string;
  numeroSerie: string;
  dureeMinutes: number | null;
  probleme: string;
  travaux: string;
  remarques: string;
  /** `robot` : nom du robot de la pièce (ou « Autre (hors robot) »), présent seulement s'il est connu. */
  pieces: (Piece & { robot?: string })[];
  /** Date de mise en route, présente seulement si le robot est sous garantie à la date de l'intervention. */
  garantieMiseEnRoute?: string;
  /** Réponse à « Client présent durant l'intervention ? » ; absente des anciens rapports. */
  clientPresent?: boolean;
  /** Référence courte du rapport (début de son identifiant). */
  reference?: string;
  /** Adresse complète et numéros de la ferme, quand ils sont renseignés. */
  fermeAdresse?: string;
  fermeTelephones?: string[];
  heureDebut?: string;
  heureFin?: string;
  astreinte?: boolean;
  /** Intervention « Autre (hors robot) ». */
  horsRobot?: boolean;
  /** Photos de l'intervention (images en data URL), ajoutées au moment de créer le PDF. */
  photos?: string[];
  /** Présent seulement s'il y a quelque chose à facturer ; jamais de prix sur le rapport du client. */
  facturation?: { toutFacturer: boolean; horsRobot: { libelle: string; description: string; minutes: string } | null; total: string };
};

export function donneesRapport(
  concession: string | Pick<Concession, "nom" | "adresse" | "telephone">,
  i: Intervention,
  equipement: (Pick<Equipement, "nom" | "numeroSerie"> & Partial<Pick<Equipement, "miseEnRoute">>) | undefined,
  ferme: (Pick<Ferme, "nom" | "commune"> & Partial<Pick<Ferme, "adresse" | "telephone" | "telephone2">>) | undefined,
  /** Équipements de la concession : nomme les autres robots d'une intervention sur plusieurs robots, et le robot de chaque pièce. */
  tous: readonly Pick<Equipement, "id" | "nom" | "numeroSerie">[] = [],
): DonneesRapport {
  const miseEnRoute = equipement?.miseEnRoute;
  const parId = new Map(tous.map((e) => [e.id, e]));
  const ids = robotsDe(i);
  const plusieurs = ids.length > 1 || (ids.length === 1 && Boolean(i.autreLibelle?.trim()));
  const series = ids.flatMap((id) => {
    const e = id === i.equipementId && equipement ? equipement : parId.get(id);
    return e?.numeroSerie ? [ids.length > 1 ? `${e.nom} : ${e.numeroSerie}` : e.numeroSerie] : [];
  });
  const robotPiece = (p: Piece): string | undefined => {
    const id = robotDePiece(p, i);
    if (id === undefined || !plusieurs) return undefined;
    return id === null ? i.autreLibelle?.trim() || AUTRE_EQUIPEMENT : ((id === i.equipementId && equipement ? equipement.nom : parId.get(id)?.nom) ?? undefined);
  };
  const depannage = i.type === "depannage";
  const c = typeof concession === "string" ? { nom: concession, adresse: "", telephone: "" } : concession;
  return {
    concession: c.nom,
    adresse: c.adresse,
    telephone: c.telephone,
    date: i.date,
    type: i.type,
    numeroVisite: depannage ? null : i.numeroVisite,
    technicien: i.technicien,
    ferme: ferme?.nom ?? "",
    ville: ferme?.commune ?? "",
    equipement: ids.length === 0 || equipement || parId.size > 0 ? nomEquipementDe(i, equipement, (id) => parId.get(id)?.nom).replace(/^—$/, "") : "",
    numeroSerie: series.join(" · "),
    dureeMinutes: depannage ? i.dureeMinutes : null,
    // Compte-rendu unique ; `travaux` ne porte plus que le complément des anciennes interventions saisies en deux champs.
    probleme: compteRendu(i).principal,
    travaux: compteRendu(i).complement,
    remarques: depannage ? "" : i.remarques,
    pieces: i.pieces.map((p) => {
      const robot = robotPiece(p);
      return {
        reference: p.reference,
        designation: p.designation,
        quantite: p.quantite,
        aRecommander: p.aRecommander,
        ...(p.sousGarantie ? { sousGarantie: true } : {}),
        ...(p.garantieAuto ? { garantieAuto: true, posePrecedente: p.posePrecedente ?? null } : {}),
        ...(typeof p.aFacturer === "boolean" ? { aFacturer: p.aFacturer, tempsFacturableMinutes: p.aFacturer && !(i.toutFacturer === true && (i.dureeMinutes ?? 0) > 0) ? (p.tempsFacturableMinutes ?? 0) : 0 } : {}),
        ...(robot ? { robot } : {}),
      };
    }),
    ...(miseEnRoute && i.toutFacturer !== true && sousGarantie(miseEnRoute, i.date) ? { garantieMiseEnRoute: miseEnRoute } : {}),
    ...facturationDuRapport(i),
    ...(typeof i.clientPresent === "boolean" ? { clientPresent: i.clientPresent } : {}),
    ...(i.id ? { reference: i.id.replace(/-/g, "").slice(0, 8).toUpperCase() } : {}),
    ...(ferme?.adresse?.trim() ? { fermeAdresse: ferme.adresse.trim() } : {}),
    ...([ferme?.telephone, ferme?.telephone2].some((t) => t?.trim()) ? { fermeTelephones: [ferme?.telephone, ferme?.telephone2].flatMap((t) => (t?.trim() ? [t.trim()] : [])) } : {}),
    ...(i.heureDebut ? { heureDebut: i.heureDebut } : {}),
    ...(i.heureFin ? { heureFin: i.heureFin } : {}),
    ...(i.astreinte ? { astreinte: true } : {}),
    ...(ids.length === 0 ? { horsRobot: true } : {}),
  };
}

function facturationDuRapport(i: Intervention): Pick<DonneesRapport, "facturation"> {
  const b = bilanFacturation(i);
  if (!b.aFacturer) return {};
  const h = b.horsRobot;
  return { facturation: { toutFacturer: b.toutFacturer, horsRobot: h ? { libelle: libelleHorsRobot(h), description: h.description, minutes: h.minutes > 0 ? formatMinutes(h.minutes) : "" } : null, total: formatMinutes(b.minutes) } };
}

/** Mention de garantie d'une pièce, en clair : « PIÈCE < 1 AN - GARANTIE (déjà posée le …) », sinon « GARANTIE - À CONSERVER ». */
function mentionGarantiePiece(p: Pick<Piece, "sousGarantie" | "garantieAuto" | "posePrecedente">): string {
  if (p.garantieAuto) return ` [PIÈCE < 1 AN - GARANTIE${p.posePrecedente ? ` - déjà posée le ${formatDateCourte(p.posePrecedente)}` : ""}]`;
  return p.sousGarantie ? " [GARANTIE - À CONSERVER]" : "";
}

/** Liste des pièces à coller dans un mail ou un bon de commande : une pièce par ligne. */
export function textePieces(i: Pick<Intervention, "pieces"> & Partial<Pick<Intervention, "dureeMinutes" | "toutFacturer" | "horsRobotFacture">>): string {
  const liste = i.pieces
    .map((p) => `${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${p.aRecommander ? " [À RECOMMANDER]" : ""}${mentionGarantiePiece(p)}${p.aFacturer ? " [À FACTURER]" : ""}`)
    .join("\n");
  const facturation = texteFacturation({ ...i, dureeMinutes: i.dureeMinutes ?? null });
  return [liste, facturation].filter(Boolean).join("\n\n");
}

export type FiltresSecretariat = {
  q: string;
  ferme: string; // identifiant de ferme, "" = toutes
  tech: string; // nom du technicien, "" = tous
  nonSaisis: boolean;
  aCommander: boolean;
  /** "Sous garantie uniquement". */
  garantie?: boolean;
};

export type LigneSecretariat = { i: Intervention; equipement: string; ferme: string; fermeId: string; /** Robot sous garantie à la date de l'intervention, ou pièce sous garantie. */ garantie?: boolean };

/** Secrétariat : les rapports encore à saisir dans Codial restent en haut, les rapports déjà saisis tout en bas (ordre conservé dans chaque groupe). */
export function trierSaisisEnBas<T extends { i: Pick<Intervention, "saisiCodial"> }>(lignes: T[]): T[] {
  return [...lignes.filter((l) => !l.i.saisiCodial), ...lignes.filter((l) => l.i.saisiCodial)];
}

export function filtrerLignes(lignes: LigneSecretariat[], f: FiltresSecretariat): LigneSecretariat[] {
  const q = sansAccents(f.q.trim());
  return lignes.filter(({ i, equipement, ferme, fermeId, garantie }) => {
    if (f.garantie && !garantie) return false;
    if (f.ferme && fermeId !== f.ferme) return false;
    if (f.tech && i.technicien !== f.tech) return false;
    if (f.nonSaisis && i.saisiCodial) return false;
    if (f.aCommander && !aRecommander(i)) return false;
    if (!q) return true;
    const texte = [ferme, equipement, i.technicien, formatDate(i.date), LIBELLE_TYPE[i.type], i.probleme, i.travaux, i.remarques,
      ...i.pieces.flatMap((p) => [p.reference, p.designation])].join(" ");
    return sansAccents(texte).includes(q);
  });
}

/** Longueurs maximales des textes d'une intervention : saisie, contrôles serveur et e-mail au client. */
export const LONGUEUR_MAX_COMPTE_RENDU = 20_000;
export const LONGUEUR_MAX_REMARQUES = 10_000;
/** « Travaux effectués » saisis dans « Marquer fait ». */
export const LONGUEUR_MAX_TRAVAUX = 10_000;

/**
 * Noms proposés dans « Technicien » : les comptes actifs qui vont sur le terrain (techniciens et admins, plus un
 * conseiller pour sa propre fiche), de A à Z. La valeur déjà portée par la fiche (ancien employé, ancienne
 * graphie) reste proposée : elle n'est jamais effacée sans le dire.
 */
export function techniciensProposes(equipe: readonly Pick<Membre, "id" | "nomComplet" | "role" | "actif">[], moiId: string, valeur: string): string[] {
  const noms = new Set(
    equipe
      .filter((m) => m.actif !== false && (m.role === "tech" || m.role === "admin" || (m.id === moiId && m.role === "conseiller_performance")))
      .map((m) => m.nomComplet)
      .filter((n) => n.trim()),
  );
  if (valeur.trim()) noms.add(valeur);
  return [...noms].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
}

/**
 * Nom pré-sélectionné sur une nouvelle fiche : celui du compte connecté, retrouvé dans l'équipe par son identifiant.
 * Le nom de l'équipe fait foi si un ancien nom est encore présent dans le profil ; le secrétariat choisit son collègue.
 */
export function technicienParDefaut(
  p: { id?: string; role: Role; nomComplet: string },
  equipe: readonly Pick<Membre, "id" | "nomComplet">[] = [],
): string {
  if (p.role === "secretaire") return "";
  const moi = p.id ? equipe.find((m) => m.id === p.id)?.nomComplet.trim() : "";
  return moi || p.nomComplet;
}

/** Champs du formulaire d'intervention remplis par la dictée vocale. */
export type ChampsDictes = {
  type: TypeIntervention;
  heures: string;
  minutes: string;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  /** Rien de ce qui est dicté ne dit s'il s'agit d'un dépannage ou d'un préventif : le type du formulaire est gardé. */
  sansType?: true;
  /** Créneau dit à l'oral (« de 9 h à 11 h 15 »), "HH:MM". */
  heureDebut?: string;
  heureFin?: string;
};

const texteDicte = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * Convertit la réponse de l'IA (type, duration_minutes, problem_description,
 * work_done, maintenance_remarks, parts) en champs du formulaire.
 * Renvoie null si la réponse n'est pas exploitable.
 */
export function champsDepuisDictee(brut: unknown): ChampsDictes | null {
  if (typeof brut !== "object" || brut === null) return null;
  const r = brut as Record<string, unknown>;
  if (r["type"] !== "depannage" && r["type"] !== "preventif" && r["type"] !== "inconnu") return null;
  const sansType = r["type"] === "inconnu";
  const type: TypeIntervention = r["type"] === "preventif" ? "preventif" : "depannage";

  // Créneau dit à l'oral : gardé seulement s'il est complet et possible.
  const debut = reconnaitreHeure(texteDicte(r["start_time"]));
  const fin = reconnaitreHeure(texteDicte(r["end_time"]));
  const creneau = debut && fin && debut !== fin ? { heureDebut: debut, heureFin: fin } : null;

  // Sans durée dite, celle du créneau ; sinon rien (jamais devinée). Tout ce qui est dit est rendu : c'est le type
  // choisi dans le formulaire, et non celui supposé par l'IA, qui décide ensuite de ce qui s'y place.
  const dite = r["duration_minutes"] !== null && r["duration_minutes"] !== undefined ? Number(r["duration_minutes"]) : NaN;
  const duree = Number.isFinite(dite) && dite > 0 ? dite : creneau ? (dureeHoraire(creneau.heureDebut, creneau.heureFin) ?? NaN) : NaN;
  const dureeValide = Number.isFinite(duree) && duree > 0 && duree <= 24 * 60;
  const total = dureeValide ? Math.round(duree) : 0;

  const lignes: unknown[] = Array.isArray(r["parts"]) ? r["parts"] : [];
  const pieces: Piece[] = [];
  for (const ligne of lignes) {
    if (typeof ligne !== "object" || ligne === null) continue;
    const p = ligne as Record<string, unknown>;
    const reference = texteDicte(p["part_ref"]).replace(/\s+/g, "");
    const designation = texteDicte(p["part_name"]);
    if (!reference && !designation) continue;
    pieces.push({
      reference,
      designation,
      quantite: Math.max(1, Math.round(Number(p["quantity"]) || 1)),
      aRecommander: p["to_reorder"] === true,
    });
  }

  return {
    type,
    heures: dureeValide ? String(Math.floor(total / 60)) : "",
    minutes: dureeValide ? String(total % 60) : "",
    // Un seul compte-rendu : le problème dicté puis les travaux, dans le même champ.
    probleme: [texteDicte(r["problem_description"]), texteDicte(r["work_done"])].filter(Boolean).join("\n"),
    travaux: "",
    remarques: texteDicte(r["maintenance_remarks"]),
    pieces,
    ...(sansType ? { sansType: true as const } : {}),
    ...(creneau ?? {}),
  };
}

/** Ce que le formulaire a déjà, et que la dictée ne doit jamais effacer. */
export type AvantDictee = Pick<ChampsDictes, "type" | "heures" | "minutes" | "probleme" | "remarques" | "pieces"> & { heureDebut: string; heureFin: string };

export type RempliParDictee = "temps" | "horaires" | "compteRendu" | "remarques" | "pieces";

/** La dictée contient-elle au moins une information exploitable (un temps seul suffit) ? */
export function dicteeExploitable(c: ChampsDictes): boolean {
  return Boolean(c.probleme || c.travaux || c.remarques || c.pieces.length > 0 || c.heures || c.minutes || c.heureDebut);
}

/** Le texte dicté se place à la suite de ce qui est déjà saisi. */
const aLaSuite = (avant: string, ajout: string): string => (avant.trim() ? `${avant.trimEnd()}\n${ajout}` : ajout);

/** Une pièce dictée déjà présente dans le formulaire : même référence, ou même nom quand aucune référence n'a été dite. */
function dejaSaisie(presentes: readonly Piece[], p: Piece): boolean {
  const ref = normaliserReference(p.reference);
  if (ref) return presentes.some((x) => normaliserReference(x.reference) === ref);
  const nom = sansAccents(p.designation).trim();
  return presentes.some((x) => sansAccents(x.designation).trim() === nom);
}

/**
 * Report de la dictée dans le formulaire, champ par champ et sans rien détruire. Le type reste TOUJOURS celui du
 * formulaire. Le temps et les horaires ne remplissent que des champs vides ; le texte dicté s'ajoute à la suite du
 * texte saisi et les nouvelles pièces à la liste. Hors préventif, qui seul a des « Remarques », les remarques dictées
 * rejoignent le compte-rendu.
 * `pieces` : pièces dictées, déjà complétées d'après le catalogue.
 */
export function fusionDictee(avant: AvantDictee, c: ChampsDictes, pieces: Piece[] = c.pieces): { champs: Partial<AvantDictee>; remplis: RempliParDictee[] } {
  const champs: Partial<AvantDictee> = {};
  const remplis: RempliParDictee[] = [];
  const preventif = avant.type === "preventif";
  // Jamais de temps passé sur un préventif.
  const tempsSaisi = (Number(avant.heures) || 0) * 60 + (Number(avant.minutes) || 0) > 0;
  if (!preventif && !tempsSaisi && (c.heures || c.minutes)) {
    champs.heures = c.heures;
    champs.minutes = c.minutes;
    remplis.push("temps");
  }
  if (c.heureDebut && !avant.heureDebut.trim()) champs.heureDebut = c.heureDebut;
  if (c.heureFin && !avant.heureFin.trim()) champs.heureFin = c.heureFin;
  if (champs.heureDebut || champs.heureFin) remplis.push("horaires");
  const texte = preventif ? c.probleme : [c.probleme, c.remarques].filter(Boolean).join("\n");
  if (texte) {
    champs.probleme = aLaSuite(avant.probleme, texte);
    remplis.push("compteRendu");
  }
  if (preventif && c.remarques) {
    champs.remarques = aLaSuite(avant.remarques, c.remarques);
    remplis.push("remarques");
  }
  const nouvelles = pieces.filter((p) => !dejaSaisie(avant.pieces, p));
  if (nouvelles.length > 0) {
    champs.pieces = [...avant.pieces, ...nouvelles];
    remplis.push("pieces");
  }
  return { champs, remplis };
}

/** Message affiché après la dictée : dit ce qui a été rempli, et rien d'autre. */
export function messageDictee(remplis: readonly RempliParDictee[]): string {
  if (remplis.length === 0) return "Rien à ajouter : votre saisie est conservée telle quelle.";
  const temps = remplis.includes("temps") || remplis.includes("horaires");
  const texte = remplis.includes("compteRendu") || remplis.includes("remarques") || remplis.includes("pieces");
  if (temps && !texte) return "Temps passé pré-rempli. Le compte-rendu n'a pas été modifié.";
  if (texte && !temps) return "Rapport pré-rempli (le temps passé n'a pas été modifié). Relisez puis enregistrez.";
  return "Rapport pré-rempli. Relisez, corrigez si besoin, puis enregistrez.";
}

// ---------------------------------------------------------------------------
// Mail au secrétariat
// ---------------------------------------------------------------------------

const lignePiece = (p: Piece & { robot?: string }) => `- ${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${p.robot ? ` (${p.robot})` : ""}${p.garantieAuto ? mentionGarantiePiece(p) : p.sousGarantie ? " [GARANTIE - à conserver]" : ""}`;

/** Lien mailto: pré-rempli avec le récapitulatif de l'intervention (jamais les notes entre techs). */
export function lienMailSecretariat(email: string, d: DonneesRapport): string {
  const depannage = d.type === "depannage";
  const aCommander = d.pieces.filter((p) => p.aRecommander);
  const objet = `Rapport Lait's Track - ${d.ferme || "Ferme"} - ${d.equipement || "Équipement"} - ${formatDate(d.date)}`;
  const corps = [
    `Rapport d'intervention - ${depannage ? "DÉPANNAGE" : "MAINTENANCE PRÉVENTIVE"}`,
    `Date : ${formatDate(d.date)}`,
    `Technicien : ${d.technicien}`,
    `Ferme : ${d.ferme}${d.ville ? ` (${d.ville})` : ""}`,
    `Équipement : ${d.equipement}${d.numeroSerie ? ` (n° de série ${d.numeroSerie})` : ""}`,
    ...(depannage ? [`Temps passé : ${formatTemps(d)}`] : []),
    "",
    "Compte-rendu / Travaux effectués :",
    d.probleme || "-",
    ...(d.travaux ? ["", "Travaux effectués :", d.travaux] : []),
    ...(depannage ? [] : ["", "Remarques spéciales maintenance :", d.remarques || "Aucune"]),
    ...(mentionPresenceClient(d.clientPresent) ? ["", mentionPresenceClient(d.clientPresent)] : []),
    "",
    "Pièces changées :",
    ...(d.pieces.length > 0 ? d.pieces.map(lignePiece) : ["Aucune"]),
    "",
    "PIÈCES À RECOMMANDER :",
    ...(aCommander.length > 0 ? aCommander.map(lignePiece) : ["Aucune"]),
  ].join("\n");
  const destinataire = /^[^\s@?&]+@[^\s@?&]+$/.test(email.trim()) ? email.trim() : "";
  return `mailto:${destinataire}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps)}`;
}

// ---------------------------------------------------------------------------
// Duplication d'une intervention vers un autre robot
// ---------------------------------------------------------------------------

export type CopieIntervention = {
  type: TypeIntervention;
  probleme: string;
  travaux: string;
  remarques: string;
  pieces: Piece[];
  /** Numéro de visite repris pour un préventif, null pour un dépannage. */
  visite: number | null;
};

/** Ce qui est repris sur l'autre robot : type, visite, textes et pièces. Ni la date, ni le temps passé, ni les photos. */
export function copieIntervention(i: Pick<Intervention, "type" | "probleme" | "travaux" | "remarques" | "pieces" | "numeroVisite">): CopieIntervention {
  const depannage = i.type === "depannage";
  return {
    type: i.type,
    probleme: texteCompteRendu(i),
    travaux: "",
    remarques: depannage ? "" : i.remarques,
    pieces: i.pieces.map((p) => ({ reference: p.reference, designation: p.designation, quantite: p.quantite, aRecommander: p.aRecommander })),
    visite: depannage ? null : i.numeroVisite,
  };
}

// ---------------------------------------------------------------------------
// Badge « Modifié après saisie »
// ---------------------------------------------------------------------------

export const BADGE_MODIFIE_APRES_SAISIE = "Modifié après saisie";

/** Badge du secrétariat : rapport déjà saisi dans Codial, modifié depuis et pas encore ressaisi. */
export function aResaisir(i: Pick<Intervention, "saisiCodial" | "modifieApresSaisie">): boolean {
  return i.modifieApresSaisie === true && !i.saisiCodial;
}

// ---------------------------------------------------------------------------
// Brouillons en attente et validation Codial groupée
// ---------------------------------------------------------------------------

export type BrouillonEnAttente = { /** Équipement, ou cible « ferme:… » d'un brouillon hors robot. */ equipementId: string; date: string; type: TypeIntervention; /** Un envoi a déjà échoué (pas de réseau). */ nonEnvoye: boolean };

/**
 * Un brouillon gardé sur l'appareil compte comme « rapport en attente » dès qu'il contient une vraie saisie
 * (texte ou pièce) ou qu'un envoi a échoué : un formulaire simplement ouvert puis quitté ne compte pas.
 */
export function brouillonEnAttente(equipementId: string, brut: unknown): BrouillonEnAttente | null {
  if (typeof brut !== "object" || brut === null) return null;
  const b = brut as Record<string, unknown>;
  const rempli = (v: unknown) => typeof v === "string" && v.trim() !== "";
  const pieces = Array.isArray(b["pieces"]) ? b["pieces"] : [];
  const avecPiece = pieces.some((p) => typeof p === "object" && p !== null && (rempli((p as Record<string, unknown>)["reference"]) || rempli((p as Record<string, unknown>)["designation"])));
  const nonEnvoye = b["nonEnvoye"] === true;
  const avecPhotos = typeof b["nombrePhotos"] === "number" && b["nombrePhotos"] > 0;
  // Une dictée pas encore transcrite est une vraie saisie, même si le formulaire est vide.
  const avecAudio = typeof b["nombreAudios"] === "number" && b["nombreAudios"] > 0;
  const facture = typeof b["facture"] === "object" && b["facture"] !== null ? (b["facture"] as Record<string, unknown>) : {};
  const avecFacture = facture["horsRobot"] === true && (rempli(facture["description"]) || rempli(facture["minutes"]));
  const avecTempsTrajet = typeof b["trajetMinutes"] === "number" && b["trajetMinutes"] > 0;
  if (!nonEnvoye && !avecPiece && !avecPhotos && !avecAudio && !avecFacture && !avecTempsTrajet && !["probleme", "travaux", "remarques", "aPrevoir", "heures", "minutes", "heureDebut", "heureFin"].some((c) => rempli(b[c]))) return null;
  return { equipementId, date: rempli(b["date"]) ? String(b["date"]) : "", type: b["type"] === "depannage" || b["type"] === "conseil_performance" ? b["type"] : "preventif", nonEnvoye };
}

/**
 * Brouillon « Nouvelle intervention » ouvert depuis la Liste dépannage : dépannage du jour, au nom du technicien connecté,
 * compte-rendu = texte de la ligne. Un ancien brouillon rempli sur la même cible n'est jamais perdu : ses pièces et ses
 * horaires restent, et son texte passe sous celui du dépannage. L'identifiant d'envoi repart de zéro (nouveau rapport).
 */
export function brouillonDepuisDepannage(ancien: unknown, texte: string, jour: string, technicien: string): Record<string, unknown> {
  const garde = brouillonEnAttente("", ancien) ? { ...(ancien as Record<string, unknown>) } : {};
  const chaine = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const avant = [chaine(garde["probleme"]), chaine(garde["travaux"]), chaine(garde["remarques"])].filter(Boolean).join("\n\n");
  const ligne = texte.trim();
  delete garde["nonEnvoye"];
  return { ...garde, type: "depannage", date: jour, technicien, probleme: avant.includes(ligne) ? avant : [ligne, avant].filter(Boolean).join("\n\n"), travaux: "", remarques: "", visite: null, clientPresent: null, demande: "", depuisListe: true };
}

/**
 * Brouillon « Nouvelle intervention » ouvert depuis une réponse de l'assistant IA : dépannage du jour, résumé du
 * diagnostic et références citées, marqué « à vérifier ». Un brouillon déjà commencé sur la cible est complété : son
 * texte passe dessous, ses pièces restent, sans doublon.
 */
export function brouillonDepuisIa(ancien: unknown, resume: string, pieces: readonly { reference: string; designation: string }[], jour: string, technicien: string): Record<string, unknown> {
  const base = brouillonDepuisDepannage(ancien, resume, jour, technicien);
  const deja: unknown[] = Array.isArray(base["pieces"]) ? base["pieces"] : [];
  const refs = new Set(deja.flatMap((p) => (typeof p === "object" && p !== null && "reference" in p && typeof p.reference === "string" ? [normaliserReference(p.reference)] : [])));
  const ajout = pieces.filter((p) => !refs.has(normaliserReference(p.reference))).map((p) => ({ reference: p.reference, designation: p.designation, quantite: 1, aRecommander: false }));
  delete base["depuisListe"];
  return { ...base, pieces: [...deja, ...ajout], depuisIa: true };
}

/** Validation Codial groupée : parmi les rapports cochés, ceux encore affichés et pas encore saisis, dans l'ordre de la liste. */
export function aValiderCodial<L extends { i: Pick<Intervention, "id" | "saisiCodial"> }>(coches: readonly string[], lignes: readonly L[]): L[] {
  const choisis = new Set(coches);
  return lignes.filter((l) => choisis.has(l.i.id) && !l.i.saisiCodial);
}

/** Garde-fou de la validation groupée : il faut retaper exactement le nombre de rapports sélectionnés. */
export function confirmationGroupee(saisie: string, nombre: number): boolean {
  return nombre > 0 && saisie.trim() === String(nombre);
}

// ---------------------------------------------------------------------------------------------
// Compte-rendu unique, modification par l'auteur, pièces à commander
// ---------------------------------------------------------------------------------------------

/** Mention portée par les interventions importées des anciennes fiches Excel : jamais affichée comme travaux. */
export const MENTION_ARCHIVE_EXCEL = "Historique Excel (déjà saisi dans Codial)";

/**
 * Compte-rendu d'une intervention : le texte principal (`probleme`), et en complément les « travaux » des anciennes
 * interventions saisies en deux champs, seulement s'ils disent autre chose (ni vides, ni identiques, ni la mention d'archive).
 * Un ancien rapport qui n'a que des travaux les montre comme compte-rendu principal.
 */
export function compteRendu(i: Pick<Intervention, "probleme" | "travaux">): { principal: string; complement: string } {
  const principal = i.probleme.trim();
  const travaux = i.travaux.trim();
  const utile = travaux !== "" && travaux !== principal && travaux !== MENTION_ARCHIVE_EXCEL ? travaux : "";
  return principal ? { principal, complement: utile } : { principal: utile, complement: "" };
}

/** Le compte-rendu en un seul texte (formulaire de modification, duplication). */
export function texteCompteRendu(i: Pick<Intervention, "probleme" | "travaux">): string {
  const c = compteRendu(i);
  return [c.principal, c.complement].filter(Boolean).join("\n\n");
}

/** Pièces « À commander » d'une intervention, prêtes à coller dans Codial ou un mail ; "" s'il n'y en a pas. */
export function textePiecesACommander(i: Pick<Intervention, "pieces">): string {
  return i.pieces
    .filter((p) => p.aRecommander)
    .map((p) => `${p.reference} x ${p.quantite}${p.designation ? ` - ${p.designation}` : ""}${mentionGarantiePiece(p)}`)
    .join("\n");
}

/** Durée en heures et minutes (« 1 h 35 », « 45 min »), "" si elle n'est pas renseignée. */
export function formatDureeLisible(minutes: number | null | undefined): string {
  return minutes && minutes > 0 ? formatTemps({ type: "depannage", dureeMinutes: minutes }) : "";
}

// ---------------------------------------------------------------------------
// Enregistrement d'une intervention : ce que la création en base reçoit
// ---------------------------------------------------------------------------

/** `aPrevoir` : texte "À prévoir à la prochaine visite", "" s'il n'y en a pas. */
export type SaisieIntervention = Omit<Intervention, "id" | "saisiCodial"> & {
  aPrevoir: string;
  /** Motif court porté sur la feuille d'astreinte (intervention en astreinte uniquement). */
  motifAstreinte: string;
  /** Identifiant d'envoi du brouillon : rejouer le même envoi ne crée jamais de doublon. */
  demande: string;
  /** Pièces empruntées à un collègue (voir `empruntsDe`) : notées dans « Pièces à redonner » après l'enregistrement. */
  emprunts?: Emprunt[];
};


/** Champs suffisants pour repérer une seconde saisie de la même fiche dans l'heure. */
export type SaisieDoublon = {
  demande: string;
  fermeId: string;
  equipementIds: string[];
  autre: boolean;
  date: string;
  type: TypeIntervention;
  compteRendu: string;
};

/** Intervention relue côté serveur pour la comparaison ; les anciennes lignes peuvent n'avoir ni ferme ni liste de robots. */
export type FichePourDoublon = {
  id: string;
  requestId?: string | null;
  fermeId?: string | null;
  equipementId?: string | null;
  equipementIds?: string[] | null;
  autreLibelle?: string | null;
  date: string;
  type: string;
  probleme: string;
  travaux: string;
};

/**
 * Même ferme, mêmes robots, même type et même compte-rendu : une fiche déjà enregistrée dans l'heure est signalée,
 * sans bloquer sa confirmation. Le même identifiant d'envoi est exclu : une reprise après coupure n'est pas un doublon.
 */
export function ficheIdentique(i: FichePourDoublon, s: SaisieDoublon): boolean {
  if (i.requestId === s.demande || i.date !== s.date || i.type !== s.type) return false;
  const robots = [...new Set([...(i.equipementId ? [i.equipementId] : []), ...(i.equipementIds ?? [])])].sort();
  const attendus = [...new Set(s.equipementIds)].sort();
  if (robots.join("|") !== attendus.join("|")) return false;
  const autre = robots.length === 0 || Boolean(i.autreLibelle?.trim());
  if (autre !== s.autre) return false;
  // Les anciennes fiches rattachées seulement à leur robot restent comparables ; une fiche hors robot doit porter sa ferme.
  if (i.fermeId ? i.fermeId !== s.fermeId : robots.length === 0) return false;
  const texte = texteCompteRendu({ probleme: separerTrajet(separerPresenceClient(i.probleme).texte).texte, travaux: separerTrajet(separerPresenceClient(i.travaux).texte).texte });
  return texte.trim() === s.compteRendu.trim();
}

/**
 * Arguments de la création en base (`creer_intervention_astreinte`) : l'intervention, ses pièces, ses photos, son
 * éventuel rappel et ses lignes d'astreinte y sont enregistrés ensemble, tout ou rien.
 */
export function argumentsCreation(i: SaisieIntervention) {
  // Astreinte : seule la partie hors 8h–17h d'un jour de semaine est portée sur la feuille (une ligne par portion).
  const lignes = i.astreinte
    ? lignesFeuilleAstreinte(i.date, i.heureDebut, i.heureFin, i.dureeMinutes, i.trajetMinutes)
    : [];
  // La réponse « client présent » voyage en dernière ligne du compte-rendu (aucun champ pour elle en base).
  const compteRendu = avecPresenceClient(avecTrajet(i.probleme, i.astreinte ? i.trajetMinutes ?? 0 : 0), i.clientPresent);
  return {
    p_request_id: i.demande,
    p_equipement_id: i.equipementId,
    p_date: i.date,
    p_type: i.type,
    p_tech_name: i.technicien,
    p_duration_minutes: i.dureeMinutes ?? 0,
    p_problem_description: compteRendu,
    // La base vide le compte-rendu d'un préventif à la création : il voyage dans les travaux, puis est rangé à sa place juste après.
    p_work_done: i.travaux || (i.type === "preventif" ? compteRendu : ""),
    p_maintenance_remarks: i.remarques,
    p_parts: i.pieces.map((p) => ({ part_ref: p.reference, part_name: p.designation, quantity: p.quantite, to_reorder: p.aRecommander })),
    // Ignoré par la base pour un dépannage ; un préventif hors robot n'entre dans aucun cycle de visites.
    p_visit_number: i.numeroVisite ?? (i.equipementId ? 1 : null),
    p_photo_urls: i.photos,
    // Un rappel « à prévoir » s'épingle sur un équipement : aucun pour une intervention hors robot.
    p_followup: i.equipementId ? i.aPrevoir.trim() : "",
    p_is_on_call: i.astreinte,
    p_start_time: i.heureDebut ?? "",
    p_end_time: i.heureFin ?? "",
    p_on_call_entries: lignes,
    p_on_call_reason: motifAvecTrajet(i.motifAstreinte.trim(), i.astreinte ? i.trajetMinutes ?? 0 : 0),
  };
}

// ---------------------------------------------------------------------------
// Rapport déjà saisi dans Codial : changements d'identité à signaler au secrétariat
// ---------------------------------------------------------------------------

export type IdentiteRapport = { date: string; type: string; equipementIds: readonly string[]; /** Précision « Autre (hors robot) » enregistrée ; null : non coché. */ autre: string | null; astreinte: boolean };

/** La date, les robots, le type ou le statut astreinte ont-ils changé ? (le texte, les pièces et les heures sont comparés à part). */
export function identiteRapportChangee(avant: IdentiteRapport, apres: IdentiteRapport): boolean {
  const robots = (r: IdentiteRapport) => [...r.equipementIds].sort().join();
  return avant.date !== apres.date || avant.type !== apres.type || avant.astreinte !== apres.astreinte || robots(avant) !== robots(apres) || (avant.autre ?? "").trim() !== (apres.autre ?? "").trim();
}

// ---------------------------------------------------------------------------
// Messages d'erreur à la modification
// ---------------------------------------------------------------------------

/** Ne jamais afficher les erreurs de transport/SQL brutes au technicien. */
export function messageErreurModification(erreur: unknown): string {
  const texte = erreur instanceof Error ? erreur.message.trim() : "";
  if (estPanneReseau(erreur)) return "La modification n’a pas pu être envoyée. Vérifiez le réseau puis réessayez ; votre saisie est conservée.";
  if (/unauthorized|jwt|session.*expired|invalid.*token/i.test(texte)) return "Votre session a expiré. Reconnectez-vous avant de réessayer.";
  if (/forbidden|permission denied|row.level security|not authorized/i.test(texte)) return "Vous n’avez pas l’autorisation de modifier cette intervention.";
  if (/invalid input|invalid_type|too_big|too_small|expected|validation error/i.test(texte)) return "Une valeur saisie est invalide. Vérifiez les dates, les horaires et les quantités.";
  if (/constraint|duplicate key|violates|column|relation|internal server|server function|undefined|not found|error/i.test(texte) || /^[\[{]/.test(texte)) return "La modification n’a pas pu être enregistrée. Réessayez ; votre saisie est conservée.";
  return /(?:\b(?:la|le|les|une|un|ce|cette|votre|vos|vous|impossible|modification|intervention|rapport|ferme|robot|renseignez|rechargez)\b|[àâçéèêëîïôùûüœ])/i.test(texte) ? texte : "La modification n’a pas pu être enregistrée. Réessayez ; votre saisie est conservée.";
}
