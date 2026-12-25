// Mise à jour / import des fermes depuis un fichier clients (CSV ou Excel) : règles pures, sans réseau ni écran.
// Le rapprochement se fait sur l'appareil, l'écriture par le serveur. Rien ici ne concerne les robots ni les interventions.
import { sansAccents } from "./traite";

/** Opérations envoyées au serveur par requête. */
export const LOT_FERMES = 20;

export type ChampFerme = "code_client" | "nom" | "contact" | "telephone" | "telephone_2" | "email" | "adresse" | "code_postal" | "ville" | "categorie";

/** Colonnes du fichier ; `colonne` : colonne de `public.fermes` ; `facultatif` : peut ne pas encore exister dans la table. */
export const CHAMPS_FERME: readonly { champ: ChampFerme; libelle: string; colonne: string; facultatif: boolean; alias: readonly string[] }[] = [
  { champ: "code_client", libelle: "Code client", colonne: "code_client", facultatif: true, alias: ["codeclient", "code", "numeroclient", "numclient", "noclient", "nclient", "codetiers", "compte"] },
  { champ: "nom", libelle: "Nom", colonne: "name", facultatif: false, alias: ["nom", "raisonsociale", "nomclient", "client", "societe", "exploitation", "ferme"] },
  { champ: "contact", libelle: "Contact", colonne: "contact", facultatif: true, alias: ["contact", "nomcontact", "interlocuteur"] },
  { champ: "telephone", libelle: "Tél", colonne: "phone", facultatif: false, alias: ["telephone", "tel", "telephone1", "tel1", "telfixe"] },
  { champ: "telephone_2", libelle: "Tél 2", colonne: "phone_secondary", facultatif: false, alias: ["telephone2", "tel2", "telephonesecondaire", "portable", "mobile", "telportable"] },
  { champ: "email", libelle: "Email", colonne: "email", facultatif: true, alias: ["email", "mail", "courriel", "adressemail", "adresseemail"] },
  { champ: "adresse", libelle: "Adresse", colonne: "address", facultatif: false, alias: ["adresse", "adresse1", "rue"] },
  { champ: "code_postal", libelle: "Code postal", colonne: "code_postal", facultatif: true, alias: ["codepostal", "cp"] },
  { champ: "ville", libelle: "Ville", colonne: "city", facultatif: false, alias: ["ville", "commune", "localite"] },
  { champ: "categorie", libelle: "Catégorie", colonne: "categorie", facultatif: true, alias: ["categorie", "type", "famille"] },
];
export const LIBELLE_CHAMP_FERME = Object.fromEntries(CHAMPS_FERME.map((c) => [c.champ, c.libelle])) as Record<ChampFerme, string>;
export const CHAMPS_FERME_FACULTATIFS: readonly ChampFerme[] = CHAMPS_FERME.filter((c) => c.facultatif).map((c) => c.champ);

/** Champs qu'une mise à jour peut modifier ; le nom de la ferme n'est jamais renommé par un import. */
export const CHAMPS_MAJ: readonly ChampFerme[] = ["email", "telephone", "telephone_2", "contact", "adresse", "code_postal", "ville", "code_client"];

/** Script à lancer une fois dans Supabase pour garder le code client, l'e-mail, le contact, le code postal et la catégorie. */
export const SQL_COLONNES_FERMES = `ALTER TABLE public.fermes
  ADD COLUMN IF NOT EXISTS code_client text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS contact text,
  ADD COLUMN IF NOT EXISTS code_postal text,
  ADD COLUMN IF NOT EXISTS categorie text;
NOTIFY pgrst, 'reload schema';`;

export type ColonnesFermes = Record<ChampFerme, number>;

/** Position de chaque colonne d'après les titres, sans casse, accents ni ponctuation (« Téléphone 2 », « Code Postal ») ; -1 si absente. */
export function reconnaitreColonnesFermes(entete: string[]): ColonnesFermes {
  const cles = entete.map((c) => sansAccents(c).replace(/[^a-z0-9]/g, ""));
  const prises = new Set<number>();
  const colonnes = {} as ColonnesFermes;
  // Titre exact d'abord pour tous les champs, puis seulement un titre qui commence pareil (alias assez longs).
  for (const exact of [true, false]) {
    for (const { champ, alias } of CHAMPS_FERME) {
      if (colonnes[champ] !== undefined && colonnes[champ] >= 0) continue;
      const n = cles.findIndex((c, i) => !prises.has(i) && c !== "" && alias.some((a) => (exact ? c === a : a.length >= 5 && c.startsWith(a))));
      colonnes[champ] = n;
      if (n >= 0) prises.add(n);
    }
  }
  return colonnes;
}

export type ValeursFerme = Record<ChampFerme, string>;
/** Une ligne du fichier ; `ligne` : son numéro dans le fichier (titres = ligne 1). */
export type LigneFermes = { ligne: number; valeurs: ValeursFerme };
/** Une ferme de la concession avec ses coordonnées actuelles ("" si vide ou colonne absente). */
export type FermeConnue = { id: string } & ValeursFerme;

const propre = (v: string | undefined) => (v ?? "").trim().replace(/\s+/g, " ").slice(0, 300);

/** Lignes du fichier (sans les titres) en valeurs nettoyées. */
export function lireLignesFermes(corps: string[][], colonnes: ColonnesFermes): LigneFermes[] {
  return corps.map((l, n) => ({ ligne: n + 2, valeurs: Object.fromEntries(CHAMPS_FERME.map(({ champ }) => [champ, colonnes[champ] >= 0 ? propre(l[colonnes[champ]]) : ""])) as ValeursFerme }));
}

const MOTS_JURIDIQUES = new Set(["gaec", "earl", "scea", "sarl", "sas", "ets", "etablissements", "ferme", "mr", "m", "mme", "monsieur", "madame", "ei", "eurl", "sci", "scl"]);

/** « G.A.E.C. de la Vallée » = « VALLEE (DE LA) EARL » : sans casse, accents, ponctuation ni forme juridique, mots triés. */
export function nomFermeNormalise(nom: string): string {
  const mots = sansAccents(nom)
    // « G.A.E.C. » et « E.A.R.L. » recollés avant de couper sur la ponctuation.
    .replace(/\b((?:[a-z]\.){2,})/g, (sigle) => sigle.replace(/\./g, "") + " ")
    .split(/[^a-z0-9]+/)
    .filter((m) => m !== "" && !MOTS_JURIDIQUES.has(m));
  return mots.sort().join(" ");
}

/** Clé anti-doublon à la création : le nom normalisé, ou le nom tel quel s'il ne contient qu'une forme juridique (« GAEC », « FERME »). */
export function cleDoublonFerme(nom: string): string {
  return nomFermeNormalise(nom) || `=${sansAccents(nom).replace(/\s+/g, " ").trim()}`;
}

const codeNormalise = (c: string) => c.replace(/\s+/g, "").toUpperCase();
const chiffres = (t: string) => t.replace(/\D/g, "");

export type Rapprochement = {
  reconnues: { ligne: LigneFermes; ferme: FermeConnue; par: "code" | "nom" }[];
  /** Lignes à traiter à la main ; `raison` explique pourquoi quand ce n'est pas simplement « introuvable ». */
  inconnues: { ligne: LigneFermes; raison: string | null }[];
  /** Lignes sans nom ni code client reconnu : rien à en faire. */
  sansNom: LigneFermes[];
};

/**
 * Cherche la ferme de chaque ligne : 1. code client identique ; 2. nom normalisé identique, départagé par le code postal
 * ou la ville quand plusieurs fermes portent ce nom. Une ferme n'est jamais attribuée à deux lignes.
 */
export function rapprocherFermes(lignes: readonly LigneFermes[], fermes: readonly FermeConnue[]): Rapprochement {
  const parCode = new Map<string, FermeConnue>();
  const parNom = new Map<string, FermeConnue[]>();
  for (const f of fermes) {
    const code = codeNormalise(f.code_client);
    if (code && !parCode.has(code)) parCode.set(code, f);
    const nom = nomFermeNormalise(f.nom);
    if (nom) parNom.set(nom, [...(parNom.get(nom) ?? []), f]);
  }
  const prises = new Set<string>();
  const r: Rapprochement = { reconnues: [], inconnues: [], sansNom: [] };
  for (const ligne of lignes) {
    const v = ligne.valeurs;
    const code = codeNormalise(v.code_client);
    let ferme = code ? parCode.get(code) : undefined;
    let par: "code" | "nom" = "code";
    let raison: string | null = null;
    if (!ferme) {
      par = "nom";
      const nom = nomFermeNormalise(v.nom);
      const candidates = nom ? (parNom.get(nom) ?? []) : [];
      if (candidates.length === 1) ferme = candidates[0];
      else if (candidates.length > 1) {
        const ville = sansAccents(v.ville).replace(/[^a-z0-9]/g, "");
        const confirmees = candidates.filter((f) => (v.code_postal !== "" && (f.code_postal === v.code_postal || f.adresse.includes(v.code_postal))) || (ville !== "" && sansAccents(f.ville).replace(/[^a-z0-9]/g, "") === ville));
        if (confirmees.length === 1) ferme = confirmees[0];
        else raison = "Plusieurs fermes portent ce nom";
      }
    }
    if (ferme && prises.has(ferme.id)) {
      raison = "Ferme déjà reliée à une ligne précédente";
      ferme = undefined;
    }
    if (ferme) {
      prises.add(ferme.id);
      r.reconnues.push({ ligne, ferme, par });
    } else if (v.nom === "" && raison === null) r.sansNom.push(ligne);
    else r.inconnues.push({ ligne, raison });
  }
  return r;
}

export type ModeMaj = "recommande" | "prudent";
export type Changement = { champ: ChampFerme; avant: string; apres: string };

/**
 * Ce qui changerait sur la fiche. Une cellule vide du fichier n'efface jamais rien ; en mode prudent, seul un champ vide
 * de la fiche est rempli. Deux numéros qui ne diffèrent que par leurs espaces ou points comptent comme identiques.
 * `presentes` : colonnes facultatives qui existent dans la table (les autres sont laissées de côté).
 */
export function changementsFerme(ferme: FermeConnue, valeurs: ValeursFerme, mode: ModeMaj, presentes: readonly ChampFerme[]): Changement[] {
  const changements: Changement[] = [];
  for (const { champ, facultatif } of CHAMPS_FERME) {
    const completer = champ === "categorie";
    if (!completer && !CHAMPS_MAJ.includes(champ)) continue;
    if (facultatif && !presentes.includes(champ)) continue;
    const apres = valeurs[champ];
    const avant = ferme[champ].trim();
    if (apres === "" || apres === avant) continue;
    if ((mode === "prudent" || completer) && avant !== "") continue;
    const telephone = champ === "telephone" || champ === "telephone_2";
    if (telephone && chiffres(apres) !== "" && chiffres(apres) === chiffres(avant)) continue;
    if (!telephone && sansAccents(apres) === sansAccents(avant) && apres.toLowerCase() === avant.toLowerCase()) continue;
    changements.push({ champ, avant, apres });
  }
  return changements;
}

/** Valeurs d'une nouvelle ferme : champs renseignés seulement, colonnes absentes de la table laissées de côté. */
export function valeursCreation(valeurs: ValeursFerme, presentes: readonly ChampFerme[]): Partial<ValeursFerme> {
  return Object.fromEntries(CHAMPS_FERME.filter(({ champ, facultatif }) => valeurs[champ] !== "" && (!facultatif || presentes.includes(champ))).map(({ champ }) => [champ, valeurs[champ]]));
}

export type OperationFerme = { ligne: number; nom: string; fermeId: string | null; valeurs: Partial<ValeursFerme> };
export type LigneRefusee = { ligne: number; nom: string; raison: string };
export type BilanFermes = { misesAJour: number; creees: number; ignorees: number; dejaAJour: number; refusees: LigneRefusee[] };

/** « 52 fermes mises à jour, 3 créées, 14 ignorées ». */
export function resumeFermes(b: Pick<BilanFermes, "misesAJour" | "creees" | "ignorees" | "dejaAJour">): string {
  const s = (n: number) => (n > 1 ? "s" : "");
  const morceaux = [`${b.misesAJour} ferme${s(b.misesAJour)} mise${s(b.misesAJour)} à jour`, `${b.creees} créée${s(b.creees)}`, `${b.ignorees} ignorée${s(b.ignorees)}`];
  if (b.dejaAJour > 0) morceaux.push(`${b.dejaAJour} déjà à jour`);
  return morceaux.join(", ");
}

/** Import arrêté avant la fin : ce qui a déjà été écrit reste indiqué. */
export class ImportFermesInterrompu extends Error {
  readonly bilan: BilanFermes;
  constructor(message: string, bilan: BilanFermes) {
    super(message);
    this.bilan = bilan;
  }
}
