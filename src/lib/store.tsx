import { useServerFn } from "@tanstack/react-start";
import { AGENDA_EXTERNE_BRANCHE } from "./agenda-tant-quon-y-est";
import { synchroniserAgendaTantQuOnYEst } from "./agenda-tant-quon-y-est.functions";
import { importerLotArticles } from "./catalogue.functions";
import { appliquerFermes } from "./fermes-import.functions";
import { ImportFermesInterrompu, LOT_FERMES, type BilanFermes, type OperationFerme } from "./fermes-import-regles";
import { ImportInterrompu, LOT_IMPORT, preparerArticles, type BilanArticles, type ChampFacultatif, type ColonnesArticles } from "./catalogue-regles";
import { enregistrerConseil } from "./conseil.functions";
import { chargerPiecesSousSeuil, chargerPrixAFacturer } from "./facturation.functions";
import { epinglerRappelSecondaire } from "./rappels-source.functions";
import { corrigerHoraires, marquerFeuilleEnvoyee } from "./astreinte.functions";
import { supprimerEquipement as supprimerEquipementServeur, restaurerEquipement as restaurerEquipementServeur } from "./equipements.functions";
import { supprimerFerme as supprimerFermeServeur, supprimerIntervention as supprimerInterventionServeur } from "./suppressions.functions";
import { modifierIntervention as modifierInterventionServeur, enregistrerIntervention, verifierDoublonIntervention as verifierDoublonServeur, type DoublonIntervention, type SaisieModification } from "./interventions.functions";
import { listerOptitraite, supprimerControleOptitraite as supprimerControleServeur, validerOptitraite as validerOptitraiteServeur } from "./optitraite.functions";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { enregistrerSuiviFerme as enregistrerSuiviServeur } from "./preventifs.functions";
import { toast } from "sonner";
import * as donnees from "./donnees";
import type { SaisieAstreinte, SaisieConcession, SaisieDoc, SaisieEquipement, SaisieFerme, SaisieIntervention, SaisiePieceCatalogue } from "./donnees";
import { bornerAttente } from "./reseau-borne";
import { useSocleHorsLigne } from "./socle-hors-ligne";
import { cleEnvoiPreventif, demandeEnvoiPreventif, visiteEnvoiPreventif, oublierEnvoisPreventif } from "./envois-preventif";
import { AUTRE_EQUIPEMENT, argumentsCreation, NoteModifiee, fusionnerRecherche, classerPieces, motsRecherche, RECHERCHE_PIECES_MIN, aujourdhui, debutHistoriqueRecent, concerneRobot, estDeLaFerme, fusionnerInterventions, robotsDe, estSupprime, pieceEnDoublon, SUFFIXE_SUPPRIME, suiviNouveauPreventif, prochaineVisite, robotsDuRapportPreventif, sousGarantie, suiviApresEntretien, travauxPreventif, RapportDejaEnregistre, type DetailsRapportPreventif, type SaisieSuivi, type SaisieDoublon } from "./traite";
import type { Concession, ControleOptitraite, DocTechnique, Equipement, Ferme, Intervention, LigneAstreinte, LigneCatalogue, Membre, PieceCatalogue, Profil, Rappel } from "./traite";

/** Une fois les colonnes de facturation vues sur cet appareil, elles restent connues hors réseau (elles ne disparaissent pas). */
const CLE_FACTURATION = "laits-track:facturation";
const facturationConnue = () => {
  try {
    return window.localStorage.getItem(CLE_FACTURATION) === "1";
  } catch {
    return false;
  }
};

const ECHEANCE_NON_RECALCULEE = "Enregistré, mais l'échéance préventive de la ferme n'a pas pu être recalculée. Vérifiez-la dans « Préventifs ».";

type Store = {
  profil: Profil;
  /** La base porte la facturation (script `facturation.sql` lancé) : « À facturer / Pas à facturer » est proposé, avec garantie réelle séparée. */
  facturationDisponible: boolean;
  /** Références dont le prix du catalogue est sous le seuil de franchise ; aucun prix n'arrive sur l'appareil. */
  piecesSousSeuil: (references: string[]) => Promise<string[]>;
  /** Prix HT des pièces « À facturer » d'un rapport ; vide pour un compte sans le droit. */
  prixAFacturer: (interventionId: string) => Promise<[string, number][]>;
  /** Une relecture a échoué : l'écran garde les dernières données connues (bandeau « Données non à jour »). */
  nonAJour: boolean;
  /** Les rappels n'ont pas pu être chargés : afficher « Non chargé », jamais « aucun rappel ». */
  rappelsNonCharges: boolean;
  fermes: Ferme[];
  /** Équipements en service : ceux proposés à la saisie et aux suivis. */
  equipements: Equipement[];
  /** Équipements supprimés compris : pour nommer et situer l'historique, les pièces et les garanties. */
  tousEquipements: Equipement[];
  /** Interventions chargées : les 12 derniers mois à l'ouverture (plus les rapports non saisis), tout l'historique après `chargerHistoriqueComplet`. */
  interventions: Intervention[];
  interventionsEnChargement: boolean;
  interventionsEnErreur: boolean;
  reessayerInterventions: () => void;
  /** Première date chargée (AAAA-MM-JJ) ; null quand tout l'historique est chargé. */
  debutHistorique: string | null;
  chargementHistorique: boolean;
  /** Récupère les archives plus anciennes, à la demande (Chronologie, Secrétariat). */
  chargerHistoriqueComplet: () => Promise<void>;
  enregistrerFerme: (f: SaisieFerme) => Promise<string>;
  enregistrerEquipement: (e: SaisieEquipement) => Promise<string>;
  /** Admin / Super-Admin : retire un équipement du service en gardant son historique ; l'erreur porte le motif du refus. */
  supprimerEquipement: (id: string, confirmation: string) => Promise<void>;
  /** Admin / Super-Admin : remet en service un équipement supprimé ; rend le nom sous lequel il revient. */
  restaurerEquipement: (id: string) => Promise<{ nom: string; renomme: boolean }>;
  /** Admin / Super-Admin : supprime une intervention. */
  supprimerIntervention: (id: string) => Promise<void>;
  /** Super-Admin seul : supprime une ferme, ses équipements et leur historique (`nom` = nom exact retapé). */
  supprimerFerme: (id: string, nom: string) => Promise<void>;
  /** Auteur de l'intervention uniquement (revérifié par le serveur) : corrige le rapport, ses pièces et ses photos. */
  modifierIntervention: (m: SaisieModification) => Promise<void>;
  /** Renvoie l'identifiant de l'intervention enregistrée. */
  ajouterIntervention: (i: SaisieIntervention) => Promise<string>;
  /** Signale une fiche identique créée dans les 60 dernières minutes, sans la bloquer. */
  verifierDoublonIntervention: (s: SaisieDoublon) => Promise<DoublonIntervention | null>;
  /** Suites d'un rapport retrouvé après une coupure, une fois l'ajout enregistré. */
  suitesReprise: (m: SaisieModification, aPrevoir: string) => Promise<void>;
  /** `base` : la version lue avant la saisie ; lève `NoteModifiee` si un collègue l'a changée entre-temps. */
  enregistrerNote: (equipementId: string, texte: string, base: string) => Promise<void>;
  basculerCodial: (interventionId: string, ouverte?: Intervention) => Promise<void>;
  /** Validation groupée : marque les rapports donnés « saisis dans Codial » ; lève une erreur si l'enregistrement échoue. */
  validerCodialGroupe: (interventionIds: string[], revisions?: Readonly<Record<string, number | undefined>>) => Promise<void>;
  /** Réglages de la concession (nom, coordonnées, logo, seuils d'alerte). */
  concession: Concession;
  /** Logo prêt à afficher et à mettre dans le PDF (data URL), null s'il n'y en a pas ou s'il n'a pas pu être lu. */
  logoUrl: string | null;
  /** Catalogue de pièces de la concession ; vide tant qu'il n'est pas chargé. */
  catalogue: PieceCatalogue[];
  catalogueCharge: boolean;
  demanderCatalogue: () => void;
  chercherPieceScannee: (code: string) => Promise<PieceCatalogue | null>;
  enregistrerPieceCatalogue: (p: SaisiePieceCatalogue) => Promise<PieceCatalogue>;
  /** Avant un ajout : la fiche qui porte déjà cette référence ou ce code-barres, sinon null. */
  chercherDoublonPiece: (reference: string, codeBarres: string) => Promise<PieceCatalogue | null>;
  supprimerPieceCatalogue: (id: string) => Promise<void>;
  importerCatalogue: (lignes: LigneCatalogue[]) => Promise<number>;
  /** Import d'un catalogue d'articles (lignes sans les titres) : comparé au catalogue à jour, écrit par le serveur par lots de 200. */
  importerArticles: (lignes: string[][], colonnes: ColonnesArticles, champs: ChampFacultatif[], progres: (faites: number, total: number) => void) => Promise<BilanArticles>;
  /** Mise à jour / import des fermes : opérations préparées par l'aperçu, écrites par le serveur par petits lots. */
  importerFermes: (operations: OperationFerme[], progres: (faites: number, total: number) => void) => Promise<Pick<BilanFermes, "misesAJour" | "creees" | "refusees">>;
  enregistrerConcession: (c: SaisieConcession) => Promise<void>;
  envoyerLogo: (image: Blob) => Promise<void>;
  supprimerLogo: () => Promise<void>;
  /** Rappels "À prévoir à la prochaine visite" encore à faire ; vide tant qu'ils ne sont pas chargés. */
  rappels: Rappel[];
  ajouterRappel: (equipementId: string, description: string) => Promise<void>;
  marquerRappelFait: (id: string) => Promise<void>;
  /** Dépose une photo d'intervention déjà compressée et renvoie son emplacement. */
  envoyerPhoto: (photo: Blob) => Promise<string>;
  /** Bibliothèque de documents PDF de la concession ; vide tant qu'elle n'est pas chargée. */
  docs: DocTechnique[];
  docsCharges: boolean;
  /** Lien d'ouverture de chaque PDF, par emplacement ; absent tant qu'il n'est pas prêt. */
  liensDocs: Record<string, string>;
  ajouterDoc: (d: SaisieDoc, pdf: Blob) => Promise<void>;
  modifierDoc: (id: string, d: SaisieDoc) => Promise<void>;
  supprimerDoc: (doc: DocTechnique) => Promise<void>;
  /** Lignes d'astreinte visibles par ce compte (les siennes ; toute la concession pour l'admin et le secrétariat). */
  astreintes: LigneAstreinte[];
  astreintesChargees: boolean;
  /** `suite` : les autres portions d'une même saisie manuelle. */
  enregistrerAstreinte: (l: SaisieAstreinte, suite?: SaisieAstreinte[]) => Promise<void>;
  supprimerAstreinte: (id: string) => Promise<void>;
  marquerAstreintesEnvoyees: (ids: string[]) => Promise<void>;
  /** Membres de la concession ; vide tant qu'ils ne sont pas chargés. */
  equipe: Membre[];
  modifierHorairesIntervention: (i: Intervention, astreinte: boolean, debut: string, fin: string, motif: string) => Promise<void>;
  /** Historique des contrôles Optitraite de la concession ; vide tant qu'il n'est pas chargé. */
  optitraite: ControleOptitraite[];
  optitraiteCharge: boolean;
  demanderOptitraite: () => void;
  /** Enregistre le même contrôle pour un ou plusieurs robots ; l'erreur porte le motif du refus. */
  validerOptitraite: (v: { equipementIds: string[]; date: string; technicien: string; notes: string }) => Promise<void>;
  /** Corrige à la main la date ("" : aucune) et la note du dernier Optitraite d'un robot. */
  corrigerOptitraite: (equipementId: string, date: string, notes: string) => Promise<void>;
  supprimerControleOptitraite: (id: string) => Promise<void>;
  /** Enregistre le suivi préventif d'une ferme (dates, kits, notes) sur la ferme et ses stations ; l'erreur porte le motif du refus. */
  enregistrerSuiviFerme: (fermeId: string, suivi: SaisieSuivi) => Promise<void>;
  /** "Marquer fait" : entretien réalisé à `date` avec le kit `kit` (null : non précisé), avec ou sans rapport d'intervention par robot. */
  validerPreventifFerme: (v: { fermeId: string; date: string; kit: number | null; creerRapport: boolean; equipementIds?: string[]; details?: DetailsRapportPreventif; /** Les rapports créés portent la facturation. */ facturation?: boolean }) => Promise<void>;
};

const StoreContext = createContext<Store | null>(null);

const OPTITRAITE_EN_VISITE = "Mode Super-Admin : les contrôles Optitraite se modifient depuis un compte de la concession.";
const PREVENTIF_EN_VISITE = "Mode Super-Admin : les préventifs se valident depuis un compte de la concession.";
const SAISIE_EN_VISITE = "Mode Super-Admin : la saisie d'intervention et d'astreinte se fait depuis un compte de la concession.";

// Les clés portent l'utilisateur : le cache d'un compte n'est jamais relu par un autre.
const cles = (userId: string) => ({
  profil: ["profil", userId] as const,
  fermes: ["fermes", userId] as const,
  equipements: ["equipements", userId] as const,
  interventions: ["interventions", userId] as const,
  catalogue: ["catalogue", userId] as const,
  logo: ["logo", userId] as const,
  rappels: ["rappels", userId] as const,
  docs: ["docs", userId] as const,
  liensDocs: ["liens-docs", userId] as const,
  astreintes: ["astreintes", userId] as const,
  equipe: ["equipe", userId] as const,
  optitraite: ["optitraite", userId] as const,
});

function Etat({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center text-lg">
      {children}
    </main>
  );
}

const CACHE_LENT = 5 * 60_000;
const EMPRUNT_NON_NOTE = "Intervention enregistrée, mais la pièce empruntée n'a pas pu être notée : ajoutez-la à la main dans « Pièces à redonner ».";

// Toutes les données viennent de Supabase ; les écrans passent par useStore().
export function StoreProvider({ children, userId, onDeconnexion }: { children: ReactNode; userId: string; onDeconnexion: () => void }) {
  const qc = useQueryClient();
  const marquerSecretaire = useServerFn(marquerFeuilleEnvoyee);
  const epinglerRappel = useServerFn(epinglerRappelSecondaire);
  const envoyerLotArticles = useServerFn(importerLotArticles);
  const envoyerLotFermes = useServerFn(appliquerFermes);
  const corriger = useServerFn(corrigerHoraires);
  const supprimerEq = useServerFn(supprimerEquipementServeur);
  const restaurerEq = useServerFn(restaurerEquipementServeur);
  const supprimerInter = useServerFn(supprimerInterventionServeur);
  const supprimerFe = useServerFn(supprimerFermeServeur);
  const modifierInter = useServerFn(modifierInterventionServeur);
  const enregistrerServeur = useServerFn(enregistrerIntervention);
  const verifierDoublon = useServerFn(verifierDoublonServeur);
  const enregistrerConseilServeur = useServerFn(enregistrerConseil);
  const verifierDoublonIntervention = useCallback((s: SaisieDoublon) => verifierDoublon({ data: s }), [verifierDoublon]);
  /**
   * Création d'une intervention et sa suite (ferme, robots, compte-rendu rangé, détail des pièces) en UN SEUL envoi :
   * une coupure réseau ne peut plus tomber entre les deux. Partagé par le formulaire et « Marquer fait ».
   */
  const creerEtCompleter = useCallback(
    async (i: SaisieIntervention, suite: { fermeId: string | null; autreLibelle: string; dureeMinutes: number | null; equipementIds: string[]; autre: boolean }) => {
      const pieces = i.pieces
        .filter((p) => p.reference.trim() && (p.sousGarantie || p.equipementId || p.aFacturer !== undefined))
        .map((p) => ({ reference: p.reference, quantite: p.quantite, sousGarantie: p.sousGarantie === true, equipementId: p.equipementId ?? null, garantieAuto: p.garantieAuto === true, posePrecedente: p.posePrecedente ?? null, ...(p.aFacturer === undefined ? {} : { aFacturer: p.aFacturer, tempsFacturableMinutes: p.tempsFacturableMinutes ?? 0 }) }));
      const facture = i.type !== "conseil_performance" && typeof i.toutFacturer === "boolean" ? { facturation: { toutFacturer: i.toutFacturer, horsRobot: i.horsRobotFacture ?? null } } : {};
      // Pas de durée totale imposée ici : l'envoi n'est coupé que par le silence du réseau (en-tête « x-laits-rapport »).
      const resultat = await enregistrerServeur({ headers: { "x-laits-rapport": "1" }, data: { creation: argumentsCreation(i), suite: { ...suite, ...facture }, pieces, emprunts: i.emprunts ?? [] } });
      if (!resultat.ok) {
        if (!resultat.dejaEnregistre) throw new Error(resultat.erreur);
        void qc.invalidateQueries({ queryKey: ["interventions"] });
        throw new RapportDejaEnregistre(resultat.erreur, resultat.dejaEnregistre);
      }
      // Info interne à l'équipe : son échec ne remet jamais en cause le rapport, mais il est signalé.
      if (!resultat.emprunts) toast.warning(EMPRUNT_NON_NOTE, { duration: 12000 });
      else if (i.emprunts?.length) void qc.invalidateQueries({ queryKey: ["a-redonner"] });
      if (i.pieces.length > 0) void qc.invalidateQueries({ queryKey: ["stock-camion"] });
      return resultat;
    },
    [enregistrerServeur, qc],
  );
  const lireOptitraite = useServerFn(listerOptitraite);
  const validerOpti = useServerFn(validerOptitraiteServeur);
  const supprimerOpti = useServerFn(supprimerControleServeur);
  const suiviServeur = useServerFn(enregistrerSuiviServeur);
  const CLES = useMemo(() => cles(userId), [userId]);
  const profil = useQuery({ queryKey: CLES.profil, queryFn: () => donnees.chargerProfil(userId) });
  const lireSousSeuil = useServerFn(chargerPiecesSousSeuil);
  const piecesSousSeuil = useCallback((references: string[]) => lireSousSeuil({ data: { references } }), [lireSousSeuil]);
  const lirePrix = useServerFn(chargerPrixAFacturer);
  const prixAFacturer = useCallback((interventionId: string) => lirePrix({ data: { interventionId } }), [lirePrix]);
  const [catalogueDemande, setCatalogueDemande] = useState(false);
  const [optitraiteDemande, setOptitraiteDemande] = useState(false);
  const demanderCatalogue = useCallback(() => setCatalogueDemande(true), []);
  const demanderOptitraite = useCallback(() => setOptitraiteDemande(true), []);
  const pret = profil.data?.id === userId && !profil.data.suspendue && !profil.data.enAttente;
  const concessionVue = profil.data?.concessionId ?? "";
  const enInspection = Boolean(profil.data?.inspection);
  // Fermes et catalogue changent peu : gardés quelques minutes, ils ne sont pas relus à chaque retour sur l'application
  // (chaque écriture les relit d'elle-même).
  const fermes = useQuery({ queryKey: CLES.fermes, queryFn: donnees.chargerFermes, enabled: pret, staleTime: CACHE_LENT });
  const equipements = useQuery({ queryKey: CLES.equipements, queryFn: donnees.chargerEquipements, enabled: pret, staleTime: CACHE_LENT });
  // À l'ouverture : les 12 derniers mois seulement (léger sur téléphone) ; tout l'historique une fois demandé, relectures comprises.
  const debutRecent = useMemo(() => debutHistoriqueRecent(aujourdhui()), []);
  const toutDemande = useRef(false);
  const [historiqueComplet, setHistoriqueComplet] = useState(false);
  const [chargementHistorique, setChargementHistorique] = useState(false);
  useEffect(() => {
    toutDemande.current = false;
    setHistoriqueComplet(false);
  }, [userId]);
  const interventions = useQuery({ queryKey: CLES.interventions, queryFn: () => donnees.chargerInterventions(toutDemande.current ? null : debutRecent), enabled: pret, staleTime: CACHE_LENT });
  const reessayerInterventions = useCallback(() => { void interventions.refetch(); }, [interventions.refetch]);
  const chargerHistoriqueComplet = useCallback(async () => {
    if (toutDemande.current) return;
    toutDemande.current = true;
    setChargementHistorique(true);
    try {
      // Une relecture « 12 mois » déjà en route ne doit pas écraser l'historique complet à son arrivée.
      await qc.cancelQueries({ queryKey: CLES.interventions, exact: true });
      qc.setQueryData<Intervention[]>(CLES.interventions, await donnees.chargerInterventions(null));
      setHistoriqueComplet(true);
    } catch {
      toutDemande.current = false;
      toast.error("L'historique complet n'a pas pu être chargé. Vérifiez le réseau et réessayez.");
    } finally {
      setChargementHistorique(false);
    }
  }, [qc, CLES]);

  // Le catalogue et le logo ne bloquent jamais l'application : sans eux, tout le reste fonctionne.
  const catalogue = useQuery({ queryKey: CLES.catalogue, queryFn: donnees.chargerCatalogue, enabled: pret && catalogueDemande, staleTime: CACHE_LENT });
  const chercherPieceScannee = useCallback((code: string) => donnees.chercherPieceParCode(code), []);
  const logoChemin = profil.data?.concession.logoChemin ?? "";
  const logo = useQuery({
    queryKey: [...CLES.logo, logoChemin],
    queryFn: () => donnees.lireLogo(logoChemin),
    enabled: pret && logoChemin !== "",
    staleTime: Infinity,
  });
  const concession = profil.data?.concession;

  // Les documents non plus ne bloquent rien. Leurs liens d'ouverture sont temporaires : ils sont
  // préparés d'avance (un vrai lien s'ouvre partout, même sur iPhone) et renouvelés avant d'expirer.
  const docs = useQuery({ queryKey: CLES.docs, queryFn: donnees.chargerDocs, enabled: pret, staleTime: CACHE_LENT });
  const chemins = useMemo(() => (docs.data ?? []).map((d) => d.chemin).sort(), [docs.data]);
  const liens = useQuery({
    queryKey: [...CLES.liensDocs, chemins.join("|")],
    queryFn: () => donnees.lierDocs(chemins),
    enabled: pret && chemins.length > 0,
    staleTime: 20 * 60_000,
    refetchInterval: 20 * 60_000,
    placeholderData: keepPreviousData,
  });

  // Les rappels ne bloquent rien non plus : sans eux, les fiches s'affichent sans encart.
  const rappels = useQuery({ queryKey: CLES.rappels, queryFn: donnees.chargerRappels, enabled: pret, staleTime: CACHE_LENT });
  // Un point ajouté ou terminé se répercute sur les rendez-vous préventifs de l'agenda externe, s'il est branché.
  const synchroAgenda = useServerFn(synchroniserAgendaTantQuOnYEst);
  const rafraichirAgenda = useCallback(() => {
    if (AGENDA_EXTERNE_BRANCHE) void synchroAgenda().then(() => qc.invalidateQueries({ queryKey: ["agenda-tant-quon-y-est"] })).catch(() => {});
  }, [qc, synchroAgenda]);
  const ajouterRappel = useCallback(
    async (equipementId: string, description: string) => {
      const rappel = await donnees.ajouterRappel(equipementId, description);
      qc.setQueryData<Rappel[]>(CLES.rappels, (prev) => (prev ? [...prev, rappel] : prev));
      void qc.invalidateQueries({ queryKey: CLES.rappels });
      rafraichirAgenda();
    },
    [qc, CLES, rafraichirAgenda],
  );
  const marquerRappelFait = useCallback(
    async (id: string) => {
      await donnees.marquerRappelFait(id);
      qc.setQueryData<Rappel[]>(CLES.rappels, (prev) => prev?.filter((r) => r.id !== id));
      rafraichirAgenda();
    },
    [qc, CLES, rafraichirAgenda],
  );
  const envoyerPhoto = useCallback(
    async (photo: Blob) => {
      if (!concession) throw new Error("Concession inconnue");
      return donnees.envoyerPhoto(concession.id, photo);
    },
    [concession],
  );
  // La feuille d'astreinte et la liste de l'équipe ne bloquent rien non plus.
  const astreintes = useQuery({ queryKey: CLES.astreintes, queryFn: donnees.chargerAstreintes, enabled: pret, staleTime: CACHE_LENT });
  const equipe = useQuery({ queryKey: CLES.equipe, queryFn: () => donnees.chargerEquipe(concessionVue), enabled: pret, staleTime: CACHE_LENT });
  // L'historique Optitraite ne bloque rien : sans lui, les dates des fiches restent affichées.
  const optitraite = useQuery({ queryKey: CLES.optitraite, queryFn: () => lireOptitraite(), enabled: pret && optitraiteDemande, staleTime: CACHE_LENT });
  const rechargerOptitraite = useCallback(
    () => Promise.all([qc.invalidateQueries({ queryKey: CLES.equipements }), qc.invalidateQueries({ queryKey: CLES.optitraite })]),
    [qc, CLES],
  );
  const refuserEnVisite = useCallback(() => {
    if (!enInspection) return;
    toast.error(OPTITRAITE_EN_VISITE);
    throw new Error(OPTITRAITE_EN_VISITE);
  }, [enInspection]);
  const validerOptitraite = useCallback(
    async (v: { equipementIds: string[]; date: string; technicien: string; notes: string }) => {
      refuserEnVisite();
      const resultat = await validerOpti({ data: v });
      if (!resultat.ok) throw new Error(resultat.erreur);
      await rechargerOptitraite();
    },
    [refuserEnVisite, validerOpti, rechargerOptitraite],
  );
  const corrigerOptitraite = useCallback(
    async (equipementId: string, date: string, notes: string) => {
      refuserEnVisite();
      await donnees.corrigerOptitraite(equipementId, date, notes);
      qc.setQueryData<Equipement[]>(CLES.equipements, (prev) => prev?.map((e) => (e.id === equipementId ? { ...e, dernierOptitraite: date || null, notesOptitraite: notes.trim() } : e)));
    },
    [qc, CLES, refuserEnVisite],
  );
  const supprimerControleOptitraite = useCallback(
    async (id: string) => {
      refuserEnVisite();
      const resultat = await supprimerOpti({ data: { id } });
      // Même en cas d'échec partiel, l'écran relit la base.
      await rechargerOptitraite();
      if (!resultat.ok) throw new Error(resultat.erreur);
    },
    [refuserEnVisite, supprimerOpti, rechargerOptitraite],
  );
  const enregistrerAstreinte = useCallback(
    async (l: SaisieAstreinte, suite: SaisieAstreinte[] = []) => {
      if (enInspection) {
        toast.error(SAISIE_EN_VISITE);
        throw new Error(SAISIE_EN_VISITE);
      }
      const lignes = await donnees.enregistrerAstreinte(l, suite);
      qc.setQueryData<LigneAstreinte[]>(CLES.astreintes, (prev) => (prev ? [...prev.filter((x) => !lignes.some((n) => n.id === x.id)), ...lignes] : prev));
      void qc.invalidateQueries({ queryKey: CLES.astreintes });
    },
    [qc, CLES, enInspection],
  );
  const supprimerAstreinte = useCallback(
    async (id: string) => {
      await donnees.supprimerAstreinte(id);
      qc.setQueryData<LigneAstreinte[]>(CLES.astreintes, (prev) => prev?.filter((x) => x.id !== id));
    },
    [qc, CLES],
  );
  const marquerAstreintesEnvoyees = useCallback(
    async (ids: string[]) => {
      if (profil.data?.role === "secretaire") await marquerSecretaire({ data: { ids } });
      else await donnees.marquerAstreintesEnvoyees(ids);
      qc.setQueryData<LigneAstreinte[]>(CLES.astreintes, (prev) => prev?.map((x) => (ids.includes(x.id) ? { ...x, envoyee: true } : x)));
    },
    [qc, CLES, profil.data?.role, marquerSecretaire],
  );
  const modifierHorairesIntervention = useCallback(async (i: Intervention, astreinte: boolean, debut: string, fin: string, motif: string) => {
    const corrige = await corriger({ headers: { "x-laits-rapport": "1" }, data: { id: i.id, astreinte, debut, fin, motif } });
    if (corrige?.aResaisir) toast.info("Ce rapport était déjà saisi dans Codial : il repasse « À saisir » et le secrétariat est prévenu.", { duration: 10000 });
    void Promise.all([qc.invalidateQueries({ queryKey: CLES.interventions }), qc.invalidateQueries({ queryKey: CLES.astreintes })]);
  }, [qc, CLES, corriger]);
  const ajouterDoc = useCallback(
    async (d: SaisieDoc, pdf: Blob) => {
      if (!concession) return;
      await donnees.ajouterDoc(concession.id, d, pdf);
      await qc.invalidateQueries({ queryKey: CLES.docs });
    },
    [qc, CLES, concession],
  );
  const modifierDoc = useCallback(
    async (id: string, d: SaisieDoc) => {
      await donnees.modifierDoc(id, d);
      await qc.invalidateQueries({ queryKey: CLES.docs });
    },
    [qc, CLES],
  );
  const supprimerDoc = useCallback(
    async (doc: DocTechnique) => {
      await donnees.supprimerDoc(doc);
      qc.setQueryData<DocTechnique[]>(CLES.docs, (prev) => prev?.filter((x) => x.id !== doc.id));
    },
    [qc, CLES],
  );

  const chercherDoublonPiece = useCallback(
    async (reference: string, codeBarres: string) => pieceEnDoublon(qc.getQueryData<PieceCatalogue[]>(CLES.catalogue) ?? [], { reference, codeBarres }) ?? donnees.chercherDoublonPiece(reference, codeBarres),
    [qc, CLES],
  );
  const enregistrerPieceCatalogue = useCallback(
    async (p: SaisiePieceCatalogue) => {
      const piece = await donnees.enregistrerPieceCatalogue(p);
      qc.setQueryData<PieceCatalogue[]>(CLES.catalogue, (prev) => (prev ? [...prev.filter((x) => x.id !== piece.id), piece] : prev));
      void qc.invalidateQueries({ queryKey: CLES.catalogue });
      return piece;
    },
    [qc, CLES],
  );
  const supprimerPieceCatalogue = useCallback(
    async (id: string) => {
      await donnees.supprimerPieceCatalogue(id);
      qc.setQueryData<PieceCatalogue[]>(CLES.catalogue, (prev) => prev?.filter((x) => x.id !== id));
    },
    [qc, CLES],
  );
  const importerArticles = useCallback(
    async (lignes: string[][], colonnes: ColonnesArticles, champs: ChampFacultatif[], progres: (faites: number, total: number) => void): Promise<BilanArticles> => {
      // Catalogue relu juste avant : une pièce ajoutée entre-temps par un collègue est mise à jour, pas doublée.
      const actuel = await donnees.chargerCatalogue();
      const plan = preparerArticles(lignes, colonnes, champs, actuel);
      const bilan: BilanArticles = { crees: 0, misAJour: 0, dejaAJour: plan.dejaAJour, ignorees: [...plan.ignorees] };
      const total = plan.aEcrire.length;
      progres(0, total);
      try {
        for (let debut = 0; debut < total; debut += LOT_IMPORT) {
          const lot = await envoyerLotArticles({ data: { articles: plan.aEcrire.slice(debut, debut + LOT_IMPORT), champs } });
          if (!lot.ok) throw new ImportInterrompu(lot.erreur, bilan);
          bilan.crees += lot.crees;
          bilan.misAJour += lot.misAJour;
          bilan.ignorees.push(...lot.erreurs);
          progres(Math.min(total, debut + LOT_IMPORT), total);
        }
      } catch (e) {
        throw e instanceof ImportInterrompu ? e : new ImportInterrompu("L'import s'est arrêté en cours de route. Vérifiez le réseau puis relancez-le : les articles déjà importés ne seront pas doublés.", bilan);
      } finally {
        await qc.invalidateQueries({ queryKey: CLES.catalogue });
      }
      bilan.ignorees.sort((x, y) => x.ligne - y.ligne);
      return bilan;
    },
    [qc, CLES, envoyerLotArticles],
  );
  const importerFermes = useCallback(
    async (operations: OperationFerme[], progres: (faites: number, total: number) => void) => {
      const bilan: BilanFermes = { misesAJour: 0, creees: 0, ignorees: 0, dejaAJour: 0, refusees: [] };
      const total = operations.length;
      progres(0, total);
      try {
        for (let debut = 0; debut < total; debut += LOT_FERMES) {
          const lot = await envoyerLotFermes({ data: { operations: operations.slice(debut, debut + LOT_FERMES) } });
          if (!lot.ok) throw new ImportFermesInterrompu(lot.erreur, bilan);
          bilan.misesAJour += lot.misesAJour;
          bilan.creees += lot.creees;
          bilan.refusees.push(...lot.refusees);
          progres(Math.min(total, debut + LOT_FERMES), total);
        }
      } catch (e) {
        throw e instanceof ImportFermesInterrompu ? e : new ImportFermesInterrompu("La mise à jour s'est arrêtée en cours de route. Vérifiez le réseau puis relancez-la : aucune ferme ne sera doublée.", bilan);
      } finally {
        await qc.invalidateQueries({ queryKey: CLES.fermes });
      }
      return bilan;
    },
    [qc, CLES, envoyerLotFermes],
  );
  const importerCatalogue = useCallback(
    async (lignes: LigneCatalogue[]) => {
      try {
        return await donnees.importerCatalogue(lignes);
      } finally {
        await qc.invalidateQueries({ queryKey: CLES.catalogue });
      }
    },
    [qc, CLES],
  );
  const enregistrerConcession = useCallback(
    async (c: SaisieConcession) => {
      if (!concession) return;
      await donnees.enregistrerConcession(concession.id, c);
      await qc.invalidateQueries({ queryKey: CLES.profil });
    },
    [qc, CLES, concession],
  );
  const envoyerLogo = useCallback(
    async (image: Blob) => {
      if (!concession) return;
      await donnees.envoyerLogo(concession, image);
      await qc.invalidateQueries({ queryKey: CLES.profil });
    },
    [qc, CLES, concession],
  );
  const supprimerLogo = useCallback(async () => {
    if (!concession) return;
    await donnees.supprimerLogo(concession);
    await qc.invalidateQueries({ queryKey: CLES.profil });
  }, [qc, CLES, concession]);

  const enregistrerFerme = useCallback(
    async (f: SaisieFerme) => {
      const id = await donnees.enregistrerFerme(f);
      if (!f.id && f.robots?.some((r) => r.miseEnRoute)) {
        // La ferme et ses robots sont créés : une date qui n'a pas pu être posée se ressaisit sur la fiche du robot.
        await donnees.enregistrerMisesEnRoute(id, f.robots).catch(() => toast.error("Les dates de mise en route n'ont pas pu être enregistrées. Saisissez-les sur la fiche de chaque robot."));
      }
      // Une ferme créée arrive avec son parc de robots.
      await Promise.all([qc.invalidateQueries({ queryKey: CLES.fermes }), ...(f.id ? [] : [qc.invalidateQueries({ queryKey: CLES.equipements })])]);
      return id;
    },
    [qc, CLES],
  );
  const enregistrerEquipement = useCallback(
    async (e: SaisieEquipement) => {
      const id = await donnees.enregistrerEquipement(e);
      await qc.invalidateQueries({ queryKey: CLES.equipements });
      return id;
    },
    [qc, CLES],
  );
  const supprimerEquipement = useCallback(
    async (id: string, confirmation: string) => {
      const resultat = await supprimerEq({ data: { id, confirmation } });
      if (!resultat.ok) throw new Error(resultat.erreur);
      // Retrait immédiat des listes (son historique reste), puis relecture de la base.
      qc.setQueryData<Equipement[]>(CLES.equipements, (prev) => prev?.map((e) => (e.id === id && !estSupprime(e) ? { ...e, nom: `${e.nom}${SUFFIXE_SUPPRIME}` } : e)));
      await qc.invalidateQueries();
    },
    [qc, CLES, supprimerEq],
  );
  const restaurerEquipement = useCallback(
    async (id: string) => {
      const r = await restaurerEq({ data: { id } });
      if (!r.ok) throw new Error(r.erreur);
      qc.setQueryData<Equipement[]>(CLES.equipements, (prev) => prev?.map((e) => (e.id === id ? { ...e, nom: r.nom } : e)));
      await qc.invalidateQueries({ queryKey: CLES.equipements });
      return { nom: r.nom, renomme: r.renomme };
    },
    [qc, CLES, restaurerEq],
  );
  const supprimerIntervention = useCallback(
    async (id: string) => {
      const resultat = await supprimerInter({ data: { id } });
      if (!resultat.ok) throw new Error(resultat.erreur);
      qc.setQueryData<Intervention[]>(CLES.interventions, (prev) => prev?.filter((i) => i.id !== id));
      if (resultat.echeanceNonRecalculee) toast.warning(ECHEANCE_NON_RECALCULEE, { duration: 12000 });
      await Promise.all([CLES.interventions, CLES.astreintes, CLES.rappels, CLES.fermes, CLES.equipements].map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
    [qc, CLES, supprimerInter],
  );
  const supprimerFerme = useCallback(
    async (id: string, nom: string) => {
      const resultat = await supprimerFe({ data: { id, nom } });
      if (!resultat.ok) throw new Error(resultat.erreur);
      const retires = new Set((qc.getQueryData<Equipement[]>(CLES.equipements) ?? []).filter((e) => e.fermeId === id).map((e) => e.id));
      qc.setQueryData<Ferme[]>(CLES.fermes, (prev) => prev?.filter((f) => f.id !== id));
      qc.setQueryData<Equipement[]>(CLES.equipements, (prev) => prev?.filter((e) => e.fermeId !== id));
      qc.setQueryData<Intervention[]>(CLES.interventions, (prev) => prev?.filter((i) => !estDeLaFerme(i, id, retires) && i.fermeId !== id));
      await qc.invalidateQueries();
    },
    [qc, CLES, supprimerFe],
  );
  /** Écrit le suivi (ferme + stations), l'applique tout de suite à l'écran, puis relit la base. */
  const ecrireSuivi = useCallback(
    async (fermeId: string, suivi: SaisieSuivi) => {
      const resultat = await suiviServeur({ data: { fermeId, ...suivi } });
      if (resultat.ok) {
        qc.setQueryData<Ferme[]>(CLES.fermes, (prev) => prev?.map((f) => (f.id === fermeId ? { ...f, ...suivi } : f)));
      }
      void Promise.all([qc.invalidateQueries({ queryKey: CLES.fermes }), qc.invalidateQueries({ queryKey: CLES.equipements })]);
      if (!resultat.ok) throw new Error(resultat.erreur);
    },
    [qc, CLES, suiviServeur],
  );
  const enregistrerSuiviFerme = useCallback(
    async (fermeId: string, suivi: SaisieSuivi) => {
      if (enInspection) {
        toast.error(PREVENTIF_EN_VISITE);
        throw new Error(PREVENTIF_EN_VISITE);
      }
      await ecrireSuivi(fermeId, suivi);
    },
    [enInspection, ecrireSuivi],
  );
  const validerPreventifFerme = useCallback(
    async (v: { fermeId: string; date: string; kit: number | null; creerRapport: boolean; equipementIds?: string[]; details?: DetailsRapportPreventif; facturation?: boolean }) => {
      if (enInspection) {
        toast.error(PREVENTIF_EN_VISITE);
        throw new Error(PREVENTIF_EN_VISITE);
      }
      // Le démarrage ne bloque plus sur les rapports : attendre leur lecture seulement si le kit doit en être déduit.
      if (v.creerRapport && v.kit === null && qc.getQueryData(CLES.interventions) === undefined) {
        await qc.ensureQueryData({ queryKey: CLES.interventions, queryFn: () => donnees.chargerInterventions(toutDemande.current ? null : debutRecent) });
      }
      await bornerAttente(ecrireSuivi(v.fermeId, suiviApresEntretien(v.date, v.kit)), 15_000);
      if (!v.creerRapport) return;
      // Un rapport par robot coché dans « Marquer fait » : c'est par robot que le secrétariat saisit dans Codial.
      const toutesLesStations = (qc.getQueryData<Equipement[]>(CLES.equipements) ?? []).filter((e) => e.fermeId === v.fermeId && e.categorie === "Station de traite" && !estSupprime(e));
      const stations = v.equipementIds?.length ? robotsDuRapportPreventif(toutesLesStations, v.equipementIds) : toutesLesStations;
      const recentes = qc.getQueryData<Intervention[]>(CLES.interventions) ?? [];
      // Kit non précisé : le numéro de visite se déduit de tout l'historique des robots, archives de plus de 12 mois comprises.
      const archives = v.kit === null && !toutDemande.current ? await donnees.chargerInterventionsAnciennes(stations.map((e) => e.id), debutRecent).catch(() => []) : [];
      const toutes = fusionnerInterventions(recentes, archives);
      // Travaux, pièces hors kit et durée saisis dans « Marquer fait » : portés par le rapport du robot choisi (le premier à défaut).
      const cible = stations.find((e) => e.id === v.details?.equipementId) ?? stations[0];
      // Un identifiant d'envoi par robot, le même d'une tentative à l'autre : après un échec partiel, rejouer
      // « Marquer fait » retrouve les rapports déjà créés au lieu d'en ajouter.
      const envois = stations.map((e) => cleEnvoiPreventif(userId, v.fermeId, v.date, v.kit, e.id));
      try {
        for (const e of stations) {
          const plus = e.id === cible?.id ? v.details : undefined;
          const pieces = (plus?.pieces ?? [])
            .filter((p) => p.reference.trim())
            .map((p) => ({ ...p, reference: p.reference.trim(), designation: p.designation.trim(), quantite: Math.max(1, p.quantite || 1), sousGarantie: p.sousGarantie ?? sousGarantie(e.miseEnRoute, v.date) }));
          // Chaque pièce est rattachée au robot du rapport ; "Garantie (à conserver)" est posée dans le même envoi.
          const resultat = await creerEtCompleter(
            {
              equipementId: e.id,
              date: v.date,
              type: "preventif",
              technicien: profil.data?.nomComplet ?? "",
              dureeMinutes: plus?.dureeMinutes ?? null,
              probleme: travauxPreventif(v.kit, plus?.travaux ?? ""),
              travaux: "",
              remarques: "",
              pieces: pieces.map((p) => ({ ...p, equipementId: e.id })),
              ...(v.facturation ? { toutFacturer: false, horsRobotFacture: null } : {}),
              numeroVisite: v.kit ?? visiteEnvoiPreventif(cleEnvoiPreventif(userId, v.fermeId, v.date, v.kit, e.id), () => prochaineVisite(toutes.filter((i) => concerneRobot(i, e.id)))),
              photos: [],
              aPrevoir: "",
              astreinte: false,
              heureDebut: null,
              heureFin: null,
              motifAstreinte: "",
              demande: demandeEnvoiPreventif(cleEnvoiPreventif(userId, v.fermeId, v.date, v.kit, e.id), () => crypto.randomUUID()),
            },
            // Compte-rendu rangé à sa place, ferme et durée enregistrées ; en cas d'échec le rapport reste lisible tel quel.
            { fermeId: v.fermeId, autreLibelle: "", dureeMinutes: plus?.dureeMinutes ?? null, equipementIds: [], autre: false },
          );
          if (!resultat.complete) throw new Error("Finalisation du rapport non confirmée");
          if (!resultat.pieces.ok) throw new Error(resultat.pieces.erreur);
        }
        oublierEnvoisPreventif(envois);
      } catch (erreur) {
        if (erreur instanceof Error && /RAPPORT_MODIFIE/.test(erreur.message)) throw erreur;
        throw new Error("Le préventif est validé, mais le rapport d'intervention n'a pas pu être créé pour tous les robots. Réessayez ici : le même identifiant sera réutilisé, sans doublon.");
      } finally {
        void qc.cancelQueries({ queryKey: CLES.interventions }).then(() => qc.invalidateQueries({ queryKey: CLES.interventions }));
      }
    },
    [qc, CLES, userId, enInspection, ecrireSuivi, profil.data?.nomComplet, debutRecent, creerEtCompleter],
  );
  // Préventif sur une station de traite : l'échéance et le kit de la ferme suivent, sauf si l'intervention est plus ancienne que son dernier entretien.
  const suivrePreventif = useCallback(
    (equipementId: string | null, date: string, numeroVisite: number | null) => {
      const robot = qc.getQueryData<Equipement[]>(CLES.equipements)?.find((e) => e.id === equipementId);
      const ferme = qc.getQueryData<Ferme[]>(CLES.fermes)?.find((f) => f.id === robot?.fermeId);
      // Autre robot de la même campagne (le jour même ou les jours suivants) : même kit, le cycle n'avance pas deux fois.
      const suivi = robot?.categorie === "Station de traite" && ferme ? suiviNouveauPreventif(ferme, date, numeroVisite) : null;
      if (!ferme || !suivi) return;
      // L'intervention est enregistrée : un échec ici ne doit pas la faire croire perdue.
      void ecrireSuivi(ferme.id, suivi).catch(() =>
        toast.warning("Intervention enregistrée, mais l'échéance préventive de la ferme n'a pas pu être mise à jour. Corrigez-la dans « Préventifs »."),
      );
    },
    [qc, CLES, ecrireSuivi],
  );
  /**
   * Rapport arrivé avant une coupure puis complété : la réponse perdue n'avait pas déclenché les suites de l'appareil
   * (échéance préventive, « À prévoir »). Elles sont jouées d'après ce qui vient d'être enregistré.
   */
  const suitesReprise = useCallback(
    async (m: SaisieModification, aPrevoir: string) => {
      if (m.type === "preventif") suivrePreventif(m.equipementIds[0] ?? null, m.date, m.numeroVisite);
      const texte = aPrevoir.trim();
      if (texte && m.type !== "conseil_performance") {
        try {
          await qc.refetchQueries({ queryKey: CLES.rappels }, { throwOnError: true });
          const ouverts = qc.getQueryData<Rappel[]>(CLES.rappels) ?? [];
          for (const robot of m.equipementIds) if (!ouverts.some((r) => r.equipementId === robot && r.description.trim() === texte)) await ajouterRappel(robot, texte);
        } catch {
          toast.warning("Intervention enregistrée, mais le rappel « À prévoir » n'a pas pu être épinglé : ajoutez-le sur la fiche du robot.", { duration: 12000 });
        }
      }
      void qc.invalidateQueries({ queryKey: CLES.astreintes });
    },
    [qc, CLES, suivrePreventif, ajouterRappel],
  );
  const ajouterIntervention = useCallback(
    async (i: SaisieIntervention) => {
      // Une intervention porte le nom d'un technicien de la concession : le Super-Admin en visite n'en saisit pas.
      if (enInspection) {
        toast.error(SAISIE_EN_VISITE);
        throw new Error(SAISIE_EN_VISITE);
      }
      if (!i.equipementId && !i.fermeId) throw new Error("Ferme manquante");
      // Conseil de performance : un enregistrement à part, sans pièces, astreinte, stock camion ni échéance préventive.
      if (i.type === "conseil_performance") {
        const r = await enregistrerConseilServeur({ headers: { "x-laits-rapport": "1" }, data: { demande: i.demande, fermeId: i.fermeId ?? "", equipementIds: robotsDe(i), autre: Boolean(i.autreLibelle?.trim()) || robotsDe(i).length === 0, autreLibelle: robotsDe(i).length === 0 && i.autreLibelle === AUTRE_EQUIPEMENT ? "" : (i.autreLibelle?.trim() ?? ""), date: i.date, dureeMinutes: i.dureeMinutes, conseils: i.probleme, technicien: i.technicien, photos: i.photos } });
        if (!r.ok) {
          if (!r.dejaEnregistre) throw new Error(r.erreur);
          void qc.invalidateQueries({ queryKey: CLES.interventions });
          throw new RapportDejaEnregistre(r.erreur, r.dejaEnregistre);
        }
        void qc.cancelQueries({ queryKey: CLES.interventions }).then(() => qc.invalidateQueries({ queryKey: CLES.interventions }));
        return r.id;
      }
      // Création et suite en un seul envoi : ferme toujours enregistrée, précision « hors robot », robots cochés,
      // compte-rendu et durée d'un préventif rangés à leur place, robot et garantie de chaque pièce.
      const robots = robotsDe(i);
      const autreEnPlus = robots.length > 0 && Boolean(i.autreLibelle?.trim());
      const resultat = await creerEtCompleter(i, { fermeId: i.fermeId ?? null, autreLibelle: i.autreLibelle?.trim() ?? "", dureeMinutes: i.dureeMinutes, equipementIds: robots, autre: autreEnPlus });
      const id = resultat.id;
      // Hors robot, la ferme est le seul rattachement : sans elle le rapport serait introuvable. Sur plusieurs robots, les
      // robots suivants ne sont enregistrés que par la suite. L'envoi est alors signalé en échec ; le rejouer retrouve la même
      // intervention et la complète. Sur un seul robot, la ferme se retrouve par lui.
      if (!resultat.complete && (!i.equipementId || robots.length > 1 || autreEnPlus)) throw new Error(i.equipementId ? "Les robots de l'intervention n'ont pas pu être enregistrés" : "Rattachement à la ferme impossible");
      // Robot de chaque pièce, "Garantie (à conserver)" et « pièce de moins d'un an » : rejouer l'envoi les repose.
      if (!resultat.pieces.ok) throw /RAPPORT_MODIFIE/.test(resultat.pieces.erreur) ? new RapportDejaEnregistre(resultat.pieces.erreur, id) : new Error(resultat.pieces.erreur);
      // Le rappel « à prévoir » est épinglé par la base sur le premier robot : il est recopié sur les autres robots cochés.
      if (i.aPrevoir.trim()) {
        void Promise.allSettled(robots.slice(1).map(async robot => { const r = await epinglerRappel({ data: { interventionId: id, equipementId: robot } }); if (!r.ok) throw new Error("Rappel non épinglé"); })).then(copies => {
          if (copies.some(c => c.status === "rejected")) toast.warning("Intervention enregistrée, mais le rappel « À prévoir » n'a pas pu être épinglé sur tous les robots.");
        });
      }
      if (i.type === "preventif") suivrePreventif(i.equipementId, i.date, i.numeroVisite);
      if (i.aPrevoir.trim()) {
        void qc.invalidateQueries({ queryKey: CLES.rappels });
        rafraichirAgenda();
      }
      if (i.astreinte) void qc.invalidateQueries({ queryKey: CLES.astreintes });
      // Un premier chargement démarré avant la création ne doit pas livrer une liste sans le nouveau rapport.
      void qc.cancelQueries({ queryKey: CLES.interventions }).then(() => qc.invalidateQueries({ queryKey: CLES.interventions }));
      return id;
    },
    [qc, CLES, userId, enInspection, suivrePreventif, creerEtCompleter, enregistrerConseilServeur, rafraichirAgenda, epinglerRappel],
  );
  const modifierIntervention = useCallback(
    async (m: SaisieModification) => {
      const resultat = await modifierInter({ headers: { "x-laits-rapport": "1" }, data: m });
      // L'échéance préventive d'une ferme peut avoir été recalculée.
      void Promise.all([CLES.interventions, CLES.astreintes, CLES.fermes, CLES.equipements].map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (!resultat.ok) throw new Error(resultat.erreur);
      if (resultat.echeanceNonRecalculee) toast.warning(ECHEANCE_NON_RECALCULEE, { duration: 12000 });
      if (resultat.aResaisir) toast.info("Ce rapport était déjà saisi dans Codial : il repasse « À saisir » et le secrétariat est prévenu.", { duration: 10000 });
      if (!resultat.emprunts) toast.warning(EMPRUNT_NON_NOTE, { duration: 12000 });
      else if (m.emprunts) void qc.invalidateQueries({ queryKey: ["a-redonner"] });
      void qc.invalidateQueries({ queryKey: ["stock-camion"] });
    },
    [qc, CLES, modifierInter],
  );
  const enregistrerNote = useCallback(
    async (equipementId: string, texte: string, base: string) => {
      const garder = (notes: string) => qc.setQueryData<Equipement[]>(CLES.equipements, (prev) => prev?.map((e) => (e.id === equipementId ? { ...e, notes } : e)));
      try {
        await donnees.enregistrerNote(equipementId, texte, base);
      } catch (e) {
        // Version du collègue : la fiche est rechargée avec elle.
        if (e instanceof NoteModifiee) garder(e.version);
        throw e;
      }
      garder(texte);
    },
    [qc, CLES],
  );
  const basculerCodial = useCallback(
    async (interventionId: string, ouverte?: Intervention) => {
      const actuelle = ouverte ?? qc.getQueryData<Intervention[]>(CLES.interventions)?.find((i) => i.id === interventionId);
      if (!actuelle) return;
      try {
        await donnees.marquerCodial(interventionId, !actuelle.saisiCodial, actuelle.revision);
        qc.setQueryData<Intervention[]>(CLES.interventions, (prev) => prev?.map((i) => i.id === interventionId ? { ...i, saisiCodial: !actuelle.saisiCodial, ...(!actuelle.saisiCodial ? { modifieApresSaisie: false } : {}) } : i));
      } catch (e) {
        await qc.invalidateQueries({ queryKey: CLES.interventions });
        throw e;
      }
    }, [qc, CLES],
  );

  const validerCodialGroupe = useCallback(
    async (interventionIds: string[], revisions?: Readonly<Record<string, number | undefined>>) => {
      if (interventionIds.length === 0) return;
      const ids = new Set(interventionIds);
      const versions = revisions ?? Object.fromEntries((qc.getQueryData<Intervention[]>(CLES.interventions) ?? []).map(i => [i.id, i.revision]));
      try {
        await donnees.marquerCodialGroupe(interventionIds, versions);
        qc.setQueryData<Intervention[]>(CLES.interventions, (prev) => prev?.map((i) => ids.has(i.id) ? { ...i, saisiCodial: true, modifieApresSaisie: false } : i));
      } catch (e) {
        await qc.invalidateQueries({ queryKey: CLES.interventions });
        throw e;
      }
    }, [qc, CLES],
  );

  const facturation = useQuery({ queryKey: ["facturation", userId], queryFn: () => donnees.chargerFacturationDisponible(), enabled: pret && !facturationConnue(), staleTime: CACHE_LENT, retry: 1 });
  const facturationDisponible = facturation.data === true || facturationConnue();
  useEffect(() => {
    if (facturation.data !== true) return;
    try {
      window.localStorage.setItem(CLE_FACTURATION, "1");
    } catch {
      // Stockage indisponible : relu à la prochaine ouverture.
    }
  }, [facturation.data]);

  const enService = useMemo(() => (equipements.data ?? []).filter((e) => !estSupprime(e)), [equipements.data]);
  // Ouverture sans réseau : le socle terrain est repris sur l'appareil, et gardé après chaque lecture réussie.
  const depuisCache = useSocleHorsLigne(userId, CLES, { profil, fermes, equipements, interventions, rappels, equipe }, debutRecent);
  const nonAJour = depuisCache || profil.isRefetchError || fermes.isRefetchError || equipements.isRefetchError || interventions.isError;
  const value = useMemo<Store | null>(
    () =>
      profil.data?.id === userId && fermes.data && equipements.data
        ? {
            profil: profil.data,
            facturationDisponible,
            piecesSousSeuil,
            prixAFacturer,
            fermes: fermes.data,
            equipements: enService,
            tousEquipements: equipements.data,
            interventions: interventions.data ?? [],
            interventionsEnChargement: interventions.data === undefined && !interventions.isError,
            interventionsEnErreur: interventions.data === undefined && interventions.isError,
            reessayerInterventions,
            debutHistorique: historiqueComplet ? null : debutRecent,
            chargementHistorique,
            chargerHistoriqueComplet,
            enregistrerFerme,
            enregistrerEquipement,
            supprimerEquipement,
            restaurerEquipement,
            supprimerIntervention,
            supprimerFerme,
            ajouterIntervention,
            verifierDoublonIntervention,
            suitesReprise,
            enregistrerNote,
            basculerCodial,
            validerCodialGroupe,
            concession: profil.data.concession,
            logoUrl: logoChemin ? (logo.data ?? null) : null,
            catalogue: catalogue.data ?? [],
            catalogueCharge: catalogue.isSuccess,
            demanderCatalogue,
            chercherPieceScannee,
            enregistrerPieceCatalogue,
            chercherDoublonPiece,
            supprimerPieceCatalogue,
            importerCatalogue,
            importerFermes,
            importerArticles,
            enregistrerConcession,
            envoyerLogo,
            supprimerLogo,
            rappels: rappels.data ?? [],
            rappelsNonCharges: rappels.data === undefined && rappels.isError,
            nonAJour,
            ajouterRappel,
            marquerRappelFait,
            envoyerPhoto,
            docs: docs.data ?? [],
            docsCharges: docs.isSuccess,
            liensDocs: liens.data ?? {},
            ajouterDoc,
            modifierDoc,
            supprimerDoc,
            astreintes: astreintes.data ?? [],
            astreintesChargees: astreintes.isSuccess,
            enregistrerAstreinte,
            supprimerAstreinte,
            marquerAstreintesEnvoyees,
            equipe: equipe.data ?? [],
            modifierHorairesIntervention,
            modifierIntervention,
            optitraite: optitraite.data ?? [],
            optitraiteCharge: optitraite.isSuccess,
            demanderOptitraite,
            validerOptitraite,
            corrigerOptitraite,
            supprimerControleOptitraite,
            enregistrerSuiviFerme,
            validerPreventifFerme,
          }
        : null,
    [facturationDisponible, piecesSousSeuil, prixAFacturer, userId, enService, chercherDoublonPiece, demanderCatalogue, demanderOptitraite, chercherPieceScannee, interventions.isError, reessayerInterventions, profil.data, fermes.data, equipements.data, interventions.data, historiqueComplet, debutRecent, chargementHistorique, chargerHistoriqueComplet, enregistrerFerme, importerFermes, enregistrerEquipement, supprimerEquipement, restaurerEquipement, supprimerIntervention, supprimerFerme, ajouterIntervention, verifierDoublonIntervention, suitesReprise, enregistrerNote, basculerCodial, validerCodialGroupe, logoChemin, logo.data, catalogue.data, catalogue.isSuccess, enregistrerPieceCatalogue, supprimerPieceCatalogue, importerCatalogue, importerArticles, enregistrerConcession, envoyerLogo, supprimerLogo, rappels.data, rappels.isError, nonAJour, ajouterRappel, marquerRappelFait, envoyerPhoto, docs.data, docs.isSuccess, liens.data, ajouterDoc, modifierDoc, supprimerDoc, astreintes.data, astreintes.isSuccess, enregistrerAstreinte, supprimerAstreinte, marquerAstreintesEnvoyees, equipe.data, modifierHorairesIntervention, modifierIntervention, optitraite.data, optitraite.isSuccess, validerOptitraite, corrigerOptitraite, supprimerControleOptitraite, enregistrerSuiviFerme, validerPreventifFerme],
  );

  // Écran bloquant seulement au tout premier chargement, quand il n'y a rien à montrer. Une relecture qui échoue
  // (réseau faible) laisse les données déjà affichées, avec le bandeau « Données non à jour ».
  if (profil.isLoadingError || fermes.isLoadingError || equipements.isLoadingError) {
    return (
      <Etat>
        <p role="alert" className="font-semibold">
          Les données n'ont pas pu être chargées. Vérifiez le réseau.
        </p>
        <button type="button" className="tap tap-action w-full" onClick={() => void qc.invalidateQueries()}>
          Réessayer
        </button>
      </Etat>
    );
  }
  if (profil.isSuccess && !profil.data) {
    return (
      <Etat>
        <p role="alert" className="font-semibold">
          Ce compte n'est rattaché à aucune concession.
        </p>
        <button type="button" className="tap tap-outline w-full" onClick={onDeconnexion}>
          Se déconnecter
        </button>
      </Etat>
    );
  }
  // Nouvelle concession : rien n'est ouvert (ni dictée, ni IA, ni e-mail) tant que le Super-Admin ne l'a pas acceptée.
  if (profil.data?.enAttente) {
    return (
      <Etat>
        <h1 className="text-2xl font-bold">Votre demande d'accès est en cours de validation</h1>
        <p role="status" className="text-muted-foreground">
          L'administrateur Lait's Track doit accepter votre concession avant son ouverture.
        </p>
        <button type="button" className="tap tap-primary w-full" onClick={() => void profil.refetch()}>
          Vérifier à nouveau
        </button>
        <button type="button" className="tap tap-outline w-full" onClick={onDeconnexion}>
          Déconnexion
        </button>
      </Etat>
    );
  }
  if (profil.data?.suspendue) {
    return (
      <Etat>
        <h1 className="text-3xl font-bold">Accès suspendu</h1>
        <p role="alert" className="font-semibold">
          L'accès de votre concession est temporairement suspendu. Contactez l'administrateur Lait's Track.
        </p>
        <button type="button" className="tap tap-outline w-full" onClick={onDeconnexion}>
          Déconnexion
        </button>
      </Etat>
    );
  }
  if (!value) {
    return (
      <Etat>
        <p role="status" className="text-muted-foreground">
          Chargement…
        </p>
      </Etat>
    );
  }
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(besoin?: { catalogue?: boolean; optitraite?: boolean }): Store {
  const ctx = useContext(StoreContext);
  const catalogue = besoin?.catalogue === true;
  const optitraite = besoin?.optitraite === true;
  const demanderCatalogue = ctx?.demanderCatalogue;
  const demanderOptitraite = ctx?.demanderOptitraite;
  useEffect(() => { if (catalogue) demanderCatalogue?.(); }, [catalogue, demanderCatalogue]);
  useEffect(() => { if (optitraite) demanderOptitraite?.(); }, [optitraite, demanderOptitraite]);
  if (!ctx) throw new Error("useStore doit être utilisé dans StoreProvider");
  return ctx;
}

/** Liens d'affichage des photos d'une intervention (dossier privé) ; demandés seulement quand `actif`. */
export function useLiensPhotos(chemins: string[], actif = true): { liens: Record<string, string>; erreur: boolean } {
  const q = useQuery({
    queryKey: ["liens-photos", ...chemins],
    queryFn: () => donnees.lierPhotos(chemins),
    enabled: actif && chemins.length > 0,
    staleTime: 30 * 60_000,
    gcTime: 40 * 60_000,
  });
  return { liens: q.data ?? {}, erreur: q.isError };
}

const photosEnMemoire = new Map<string, Promise<string>>();

async function imageEnDonnees(url: string): Promise<string> {
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error("photo illisible");
  const image = await reponse.blob();
  return new Promise<string>((ok, echec) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(String(lecteur.result));
    lecteur.onerror = () => echec(lecteur.error ?? new Error("photo illisible"));
    lecteur.readAsDataURL(image);
  });
}

/** Photos d'une intervention prêtes pour le PDF (data URL), dans l'ordre ; une photo illisible est simplement laissée de côté. */
export async function photosDuRapport(chemins: readonly string[]): Promise<string[]> {
  if (photosEnMemoire.size > 30) photosEnMemoire.clear();
  const manquants = chemins.filter((c) => !photosEnMemoire.has(c));
  if (manquants.length > 0) {
    const liens = donnees.lierPhotos(manquants);
    for (const chemin of manquants) {
      const photo = liens.then((l) => {
        const url = l[chemin];
        if (!url) throw new Error("photo introuvable");
        return imageEnDonnees(url);
      });
      // Un échec n'est pas gardé : la photo sera redemandée au prochain PDF.
      photo.catch(() => photosEnMemoire.delete(chemin));
      photosEnMemoire.set(chemin, photo);
    }
  }
  const lues = await Promise.allSettled(chemins.map((c) => photosEnMemoire.get(c) ?? Promise.reject(new Error("photo"))));
  return lues.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
}

/**
 * Historique COMPLET de ces équipements (fiches ferme et équipement) : les interventions récentes du cache principal,
 * complétées par les plus anciennes lues à la demande pour ces équipements seulement. `actif: false` : rien n'est lu.
 */
export function useHistoriqueDe(equipementIds: string[], actif = true, /** Fiche ferme : ajoute les interventions « Autre (hors robot) » de cette ferme. */ fermeId?: string): { interventions: Intervention[]; chargement: boolean; erreur: boolean } {
  const { interventions, interventionsEnChargement, interventionsEnErreur, debutHistorique, profil } = useStore();
  const ids = useMemo(() => [...equipementIds].sort(), [equipementIds.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const aLire = actif && debutHistorique !== null && (ids.length > 0 || Boolean(fermeId));
  // Sous la clé des interventions : toute relecture des interventions (ajout, suppression) relit aussi ces archives.
  const q = useQuery({
    queryKey: ["interventions", profil.id, "anciennes", debutHistorique, fermeId ?? "", ...ids],
    queryFn: () => donnees.chargerInterventionsAnciennes(ids, debutHistorique ?? "", fermeId),
    enabled: aLire,
    staleTime: 5 * 60_000,
  });
  const anciennes = aLire ? q.data : undefined;
  const toutes = useMemo(() => {
    const voulus = new Set(ids);
    return fusionnerInterventions(
      interventions.filter((i) => {
        const robots = robotsDe(i);
        return robots.length > 0 ? robots.some((id) => voulus.has(id)) : Boolean(fermeId) && i.fermeId === fermeId;
      }),
      anciennes ?? [],
    );
  }, [interventions, anciennes, ids, fermeId]);
  // Sans réseau, la lecture des archives est suspendue : ne pas l'attendre, et dire qu'elles manquent.
  const suspendue = aLire && q.isPending && q.fetchStatus === "paused";
  return { interventions: toutes, chargement: actif && (interventionsEnChargement || (aLire && q.isPending && !suspendue)), erreur: actif && (interventionsEnErreur || suspendue || (aLire && q.isError)) };
}

/**
 * Prix, stock concession et total exact du catalogue : réservé à l'onglet Pièces des Paramètres, jamais aux interventions
 * ni au stock camion. Sous la clé du catalogue : un import ou un ajout le relit.
 */
export function useInfosCatalogue(): donnees.InfosCatalogue & { charge: boolean } {
  const { profil } = useStore();
  const q = useQuery({ queryKey: ["catalogue", profil.id, "infos"], queryFn: donnees.chargerInfosCatalogue, staleTime: 60_000, retry: false });
  return { total: q.data?.total ?? null, infos: q.data?.infos ?? null, charge: q.isSuccess };
}

/**
 * Recherche de pièces pour une intervention : la base est interrogée 200 ms après la dernière frappe, dès 2 caractères.
 * En attendant sa réponse (ou sans réseau), le catalogue déjà chargé sur l'appareil répond tout de suite.
 */
export function useRecherchePieces(texte: string): { resultats: PieceCatalogue[]; actif: boolean; chargement: boolean } {
  const { catalogue, profil } = useStore();
  const [retarde, setRetarde] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setRetarde(texte), 200);
    return () => clearTimeout(t);
  }, [texte]);
  const cle = motsRecherche(retarde).join(" ");
  const actif = texte.trim().length >= RECHERCHE_PIECES_MIN && motsRecherche(texte).length > 0;
  const aLire = actif && retarde.trim().length >= RECHERCHE_PIECES_MIN && cle !== "";
  // Sous la clé du catalogue : un ajout ou un import relance la recherche en cours.
  const q = useQuery({
    queryKey: ["catalogue", profil.id, "recherche", cle],
    queryFn: () => donnees.rechercherPieces(cle),
    enabled: aLire,
    staleTime: 60_000,
    retry: false,
  });
  const local = useMemo(() => (actif ? classerPieces(catalogue, texte) : []), [catalogue, texte, actif]);
  const aJour = aLire && q.isSuccess && cle === motsRecherche(texte).join(" ");
  // La réponse de la base complète les résultats de l'appareil sans jamais en retirer : même règle, même classement.
  const resultats = useMemo(() => (aJour && q.data ? fusionnerRecherche(local, q.data, texte) : local), [aJour, local, q.data, texte]);
  return { resultats, actif, chargement: actif && !aJour && !q.isError };
}

/** Rapport déjà enregistré avant une coupure, relu en base pour y reporter l'ajout ; `id` null : rien n'est lu. */
export function useRapportEnregistre(id: string | null) {
  const { profil } = useStore();
  return useQuery({ queryKey: ["interventions", profil.id, "enregistree", id], queryFn: () => donnees.chargerIntervention(id ?? ""), enabled: id !== null, staleTime: 0, gcTime: 0, retry: false });
}

/** Onglet « Conseil de performance » : tous les conseils de la concession, relus avec les interventions. */
export function useConseils() {
  const { profil } = useStore();
  return useQuery({ queryKey: ["interventions", profil.id, "conseils", profil.concessionId], queryFn: donnees.chargerConseils, staleTime: 60_000 });
}

/** Comptes-rendus de conseil envoyés, pour toute l'équipe (vide tant que la table n'existe pas). */
export function useEnvoisMail() {
  const { profil } = useStore();
  return useQuery({ queryKey: ["interventions-mail", profil.id, profil.concessionId], queryFn: donnees.chargerEnvoisMail, staleTime: 60_000 });
}
