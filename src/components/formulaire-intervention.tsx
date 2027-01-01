import { BadgeGeneration } from "@/components/identite-technique";
import { ContenuKitV300 } from "@/components/contenu-kit";
import { ChoixTechnicien } from "@/components/choix-technicien";
import { kitPourEquipement } from "@/lib/kits-v300";
import { TempsTrajetAstreinte } from "@/components/astreinte";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { Check, CloudOff, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { audiosGardes, DicteeVocale, oublierDictee, type EtatDictee } from "@/components/dictee-vocale";
import { QuestionClientPresent } from "@/components/client-present";
import { DepannageHorsRobot, useSousSeuil } from "@/components/facturation";
import { demanderEnvoiRapport } from "@/lib/envoi-rapport";
import { ChoixRobots } from "@/components/choix-robots";
import { Introuvable, Page, Retour } from "@/components/page";
import { SelecteurPhotos, type PhotoChoisie } from "@/components/photos";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { BoutonModifierIntervention } from "@/components/modifier-intervention";
import { BandeauTantQueTuYEs } from "@/components/tant-que-tu-y-es";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChampHeure } from "@/components/champ-heure";
import { useARedonner } from "@/lib/a-redonner";
import type { SaisieModification } from "@/lib/interventions.functions";
import { cibleFerme, cleBrouillon as cle } from "@/lib/brouillon";
import { surveillerRechargement, type MiseALAbri } from "@/lib/nouvelle-version";
import { garderPhotosBrouillon, lirePhotosBrouillon } from "@/lib/photos-brouillon";
import { useHistoriqueDe, useRapportEnregistre, useStore } from "@/lib/store";
import {
  kitDeCampagne,
  robotsAProposer,
  estPanneReseau,
  AUTRE_EQUIPEMENT,
  AUTRE_LIBELLE_MAX,
  champsManquants,
  LIBELLE_CHAMP,
  sousGarantie,
  piecesDesCibles,
  reconnaitreHeure,
  astreinteDetectee,
  brouillonEnAttente,
  aujourdhui,
  dureeHoraire,
  explicationAstreinte,
  formatDateCourte,
  finGarantie,
  piecesAEnregistrer,
  empruntsDe,
  tableRemplacements,
  tantQueTuYEs,
  ligneRappelFait,
  avecLigne,
  sansLigne,
  rappelsAClore,
  minutesDeHeure,
  segmentsAstreinte,
  completerDesignations,
  fusionDictee,
  messageDictee,
  dicteePourConseil,
  technicienParDefaut,
  LONGUEUR_MAX_COMPTE_RENDU,
  LONGUEUR_MAX_REMARQUES,
  texteCompteRendu,
  LIBELLE_TYPE,
  prochaineVisite,
  VISITES_CYCLE,
  DEJA_ENREGISTRE,
  FACTURE_VIDE,
  factureAEnregistrer,
  toutEffectif,
  type SaisieFacture,
  RapportDejaEnregistre,
  type AjoutEnAttente,
  type ChampObligatoire,
  type ContextePieces,
  type Piece,
  type RappelRobot,
  type TypeIntervention,
} from "@/lib/traite";

type Brouillon = {
  type: TypeIntervention;
  date: string;
  technicien: string;
  heures: string;
  minutes: string;
  /** Compte-rendu unique : problème constaté et travaux effectués dans le même texte. */
  probleme: string;
  /** Ancien champ séparé : toujours vide, fondu dans le compte-rendu à la reprise d'un vieux brouillon. */
  travaux: string;
  remarques: string;
  pieces: Piece[];
  /** Numéro de visite choisi à la main ; null = proposé d'après le dernier préventif. */
  visite: number | null;
  aPrevoir: string;
  /** Heures de début et de fin "HH:MM", "" si elles ne sont pas renseignées. */
  heureDebut: string;
  heureFin: string;
  /** Interrupteur "Passer en astreinte" réglé à la main ; null = suit la détection automatique. */
  astreinte: boolean | null;
  trajetMinutes?: number;
  /** Précision facultative d'une intervention « Autre (hors robot) ». */
  autreLibelle: string;
  /** Robots cochés : une seule fiche les porte tous. */
  equipementIds: string[];
  /** « Autre (hors robot) » coché, seul ou en plus des robots. */
  autre: boolean;
  /** Client présent durant l'intervention ? null tant que la question n'a pas de réponse. */
  clientPresent: boolean | null;
  /** Identifiant d'envoi : le même tant que le brouillon n'est pas enregistré, pour ne jamais doubler. */
  demande: string;
  /** Un envoi a échoué (pas de réseau) : le rapport est signalé « en attente » sur l'accueil. */
  nonEnvoye?: boolean;
  /** Rappels « À prévoir » cochés « Fait lors de cette visite » : clôturés sur leur robot une fois la fiche enregistrée. */
  rappelsFaits: string[];
  /** Formulaire ouvert depuis la Liste dépannage : le compte-rendu vient du texte de la ligne. */
  depuisListe?: boolean;
  /** « Astreinte » cochée d'office à l'ouverture (week-end ou hors 8h–17h) ; faux dès que le technicien touche la case. */
  astreintePrecochee?: boolean;
  /** Pré-rempli depuis une réponse de l'assistant IA : un bandeau demande de vérifier avant envoi. */
  depuisIa?: boolean;
  /** Rapport retrouvé déjà enregistré avant une coupure : l'ajout s'y reporte, le brouillon n'est plus renvoyé. */
  dejaEnregistre?: string | undefined;
  /** Facturation d'un dépannage : mode 100 % et dépannage hors robot. */
  facture?: SaisieFacture;
};

/** Nouvelle intervention : la case « Astreinte » suit le jour et l'heure d'ouverture, et reste modifiable à la main. */
const precochage = (): Pick<Brouillon, "astreinte" | "astreintePrecochee"> => ({ astreinte: null, astreintePrecochee: false });

const VIDE: Brouillon = {
  type: "depannage",
  date: "",
  technicien: "",
  heures: "",
  minutes: "",
  probleme: "",
  travaux: "",
  remarques: "",
  pieces: [],
  visite: null,
  aPrevoir: "",
  heureDebut: "",
  heureFin: "",
  astreinte: null,
  autreLibelle: "",
  equipementIds: [],
  autre: false,
  clientPresent: null,
  demande: "",
  rappelsFaits: [],
};

const ID_CHAMP: Record<ChampObligatoire, string> = { clientPresent: "champ-client-present", ferme: "champ-equipement", equipement: "champ-equipement", date: "champ-date", technicien: "champ-technicien", temps: "champ-heures", heuresAstreinte: "champ-heure-debut", compteRendu: "champ-compte-rendu" };

const LIBELLE = "flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-muted-foreground";
const SECTION = "text-xs font-bold uppercase tracking-wide text-muted-foreground";

/** Les éléments relus sur l'appareil sont exactement ceux attendus. */
const memesElements = (gardes: readonly { id: string }[], attendus: readonly string[]) => gardes.length === attendus.length && attendus.every((id) => gardes.some((g) => g.id === id));

/**
 * Formulaire « Nouvelle intervention », compact et rangé du plus important au moins important : ferme, robots
 * (un ou plusieurs, et / ou « Autre (hors robot) »), type / date / temps, « Tant que tu y es », compte-rendu, puis pièces,
 * photos, compléments et astreinte (les heures de début et de fin n'existent que pour l'astreinte).
 * Une seule fiche est enregistrée pour tous les robots cochés ; chaque pièce est rattachée à l'un d'eux.
 * Le brouillon reste rattaché à la cible d'ouverture (robot ou ferme) et conserve toute la sélection sur l'appareil.
 */
export function FormulaireIntervention({ fermeId, equipementId }: { fermeId: string; equipementId: string | null }) {
  const { equipements, tousEquipements, fermes, equipe, ajouterIntervention, verifierDoublonIntervention, envoyerPhoto, profil, catalogue, rappels, rappelsNonCharges, marquerRappelFait, suitesReprise, facturationDisponible } = useStore({ catalogue: true });
  /** Cible du brouillon : l'équipement d'ouverture, ou la ferme pour « Autre (hors robot) ». */
  const cible = equipementId ?? cibleFerme(fermeId);
  // Champs obligatoires signalés en rouge après une tentative de validation.
  const [manquants, setManquants] = useState<ChampObligatoire[]>([]);
  // Conseil de performance : case visible seulement pour les comptes autorisés ; pré-choisie pour un conseiller.
  const peutConseiller = profil.conseil?.creer === true;
  const typeParDefaut: TypeIntervention = peutConseiller && profil.role === "conseiller_performance" ? "conseil_performance" : "depannage";
  const navigate = useNavigate();
  const [b, setB] = useState<Brouillon>(VIDE);
  // Le cycle préventif consulte tout l'historique des robots cochés, pas seulement les 12 derniers mois.
  const { interventions } = useHistoriqueDe(b.equipementIds);
  const [charge, setCharge] = useState(false);
  const [repris, setRepris] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [question, setQuestion] = useState(false);
  const [doublon, setDoublon] = useState<{ clientPresent: boolean | null; technicien: string } | null>(null);
  // Les photos du brouillon sont gardées à part sur l'appareil et partent à l'enregistrement.
  const [photos, setPhotos] = useState<PhotoChoisie[]>([]);
  const [photosChargees, setPhotosChargees] = useState(false);
  const [preparation, setPreparation] = useState(false);
  const departInitial = useRef("");
  const sortieConfirmee = useRef(false);
  const sauvegardePhotos = useRef(Promise.resolve());
  const [sortieEnCours, setSortieEnCours] = useState(false);
  // Dictée en cours, ou audio gardé qui attend sa transcription ; la version repart de zéro après « Vider le brouillon ».
  const [dictee, setDictee] = useState<EtatDictee>({ occupee: false, enAttente: 0, audios: [] });
  const [versionDictee, setVersionDictee] = useState(0);
  const [ouvrirRapport, setOuvrirRapport] = useState(false);
  const rapport = useRapportEnregistre(ouvrirRapport ? (b.dejaEnregistre ?? null) : null);
  const prets = useARedonner();
  /** Ce qui est rangé sur l'appareil, avec le nombre de photos et de dictées en attente. */
  const aRanger = { ...b, nombrePhotos: photos.length, nombreAudios: dictee.enAttente };
  const aGarder = charge && (photos.length > 0 || dictee.occupee || brouillonEnAttente(cible, aRanger) !== null);
  const blocage = useBlocker({
    shouldBlockFn: () => !sortieConfirmee.current && (envoi || preparation || aGarder),
    enableBeforeUnload: () => !sortieConfirmee.current && (envoi || preparation || aGarder),
    withResolver: true,
  });
  const remplacements = useMemo(() => tableRemplacements(catalogue), [catalogue]);
  // Facturation : dépannages et préventifs, une fois la base prête.
  const facturer = facturationDisponible === true && b.type !== "conseil_performance";
  const { sousSeuil, verifier: verifierSousSeuil } = useSousSeuil(b.pieces, facturer);

  useEffect(() => {
    if (!ouvrirRapport) return;
    if (rapport.isError) {
      setOuvrirRapport(false);
      toast.error("Le rapport enregistré n'a pas pu être chargé. Vérifiez le réseau puis réessayez ; votre brouillon est conservé.");
    } else if (rapport.isSuccess && rapport.data === null) {
      setOuvrirRapport(false);
      setB((p) => ({ ...p, dejaEnregistre: undefined }));
      toast.error("Ce rapport n'est plus enregistré : vous pouvez renvoyer votre saisie.", { duration: 12000 });
    }
  }, [ouvrirRapport, rapport.isError, rapport.isSuccess, rapport.data]);

  useEffect(() => {
    let actif = true;
    setPhotosChargees(false);
    void lirePhotosBrouillon(cle(cible)).then((gardees) => {
      if (!actif) return;
      setPhotos(gardees.map((p) => ({ ...p, apercu: URL.createObjectURL(p.image) })));
      setPhotosChargees(true);
    });
    return () => {
      actif = false;
    };
  }, [cible]);

  useEffect(() => {
    if (!photosChargees || !charge || sortieConfirmee.current) return;
    sauvegardePhotos.current = sauvegardePhotos.current.then(() => garderPhotosBrouillon(cle(cible), photos));
  }, [photos, photosChargees, charge, cible]);
  // Reprise du brouillon enregistré sur l'appareil.
  useEffect(() => {
    let depart: Brouillon = { ...VIDE, ...precochage(), type: typeParDefaut, date: aujourdhui(), technicien: technicienParDefaut(profil, equipe), equipementIds: equipementId ? [equipementId] : [], autre: !equipementId };
    try {
      const brut = window.localStorage.getItem(cle(cible));
      if (brut && brouillonEnAttente(cible, JSON.parse(brut)) !== null) {
        const garde = JSON.parse(brut) as Partial<Brouillon>;
        // Un brouillon déjà commencé garde son réglage ; seule une fiche tout juste pré-remplie depuis la Liste dépannage
        // (jamais ouverte) suit encore le jour et l'heure d'ouverture.
        const jamaisOuvert = garde.depuisListe === true && garde.astreintePrecochee === undefined && garde.astreinte == null && !garde.heureDebut && !garde.heureFin;
        depart = { ...depart, astreinte: null, astreintePrecochee: false, ...garde, ...(jamaisOuvert || garde.astreintePrecochee ? precochage() : {}) };
        // Les brouillons d'avant la base utilisaient un autre libellé interne.
        if (depart.type === "conseil_performance") depart.type = peutConseiller ? "conseil_performance" : "depannage";
        else if (depart.type !== "depannage") depart.type = "preventif";
        // Secrétariat : son propre nom n'a pu être posé qu'automatiquement (Liste dépannage, assistant) ; il faut choisir.
        if (profil.role === "secretaire" && depart.technicien === profil.nomComplet) depart.technicien = "";
        if (!depart.technicien) depart.technicien = technicienParDefaut(profil, equipe);
        if (typeof depart.demande !== "string") depart.demande = "";
        if (typeof depart.autreLibelle !== "string") depart.autreLibelle = "";
        const ids = Array.isArray(depart.equipementIds) ? depart.equipementIds.filter((id): id is string => typeof id === "string") : equipementId ? [equipementId] : [];
        depart.equipementIds = [...new Set(ids)];
        depart.autre = typeof depart.autre === "boolean" ? depart.autre : !equipementId;
        if (!Array.isArray(depart.pieces)) depart.pieces = [];
        if (typeof depart.clientPresent !== "boolean") depart.clientPresent = null;
        depart.rappelsFaits = Array.isArray(depart.rappelsFaits) ? depart.rappelsFaits.filter((id): id is string => typeof id === "string") : [];
        // Brouillons, copies et dictées d'avant le champ unique : problème et travaux sont réunis dans le compte-rendu.
        depart.probleme = texteCompteRendu({ probleme: String(depart.probleme ?? ""), travaux: String(depart.travaux ?? "") });
        depart.travaux = "";
        setRepris(true);
      }
    } catch {
      // Brouillon illisible : on repart d'un formulaire vide.
    }
    if (!depart.demande) depart.demande = crypto.randomUUID();
    departInitial.current = JSON.stringify(depart);
    sortieConfirmee.current = false;
    setB(depart);
    setCharge(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cible]);

  // Sauvegarde automatique à chaque modification.
  useEffect(() => {
    if (!charge || sortieConfirmee.current) return;
    try {
      if (brouillonEnAttente(cible, aRanger)) window.localStorage.setItem(cle(cible), JSON.stringify(aRanger));
      else window.localStorage.removeItem(cle(cible));
    } catch {
      // Stockage indisponible : la saisie reste à l'écran.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, charge, cible, photos.length, dictee.enAttente]);

  async function quitter(garder: boolean) {
    if (blocage.status !== "blocked" || envoi || preparation || sortieEnCours) return;
    setSortieEnCours(true);
    sortieConfirmee.current = true;
    try {
      await sauvegardePhotos.current;
      if (garder && brouillonEnAttente(cible, aRanger)) {
        window.localStorage.setItem(cle(cible), JSON.stringify({ ...aRanger, conserve: true }));
        await garderPhotosBrouillon(cle(cible), photos);
      } else {
        window.localStorage.removeItem(cle(cible));
        await garderPhotosBrouillon(cle(cible), []);
        await oublierDictee(cle(cible));
      }
      toast.success(garder ? "Brouillon conservé : retrouvez-le sur l’accueil, dans les rapports en attente." : "Brouillon supprimé de cet appareil.");
      blocage.proceed();
    } catch {
      sortieConfirmee.current = false;
      toast.error("Impossible de mettre à jour le brouillon sur cet appareil. Vous restez dans l’intervention.");
    } finally {
      setSortieEnCours(false);
    }
  }

  // « Mettre à jour » (nouvelle version) : la page n'est rechargée qu'une fois ce brouillon relu sur l'appareil.
  const mettreALAbri = useRef<() => Promise<MiseALAbri>>(async () => ({ ok: true }));
  mettreALAbri.current = async () => {
    if (envoi || sortieEnCours) return { ok: false, motif: "Un envoi est en cours : mettez à jour après sa confirmation." };
    if (preparation) return { ok: false, motif: "Des photos sont en préparation : réessayez dans quelques secondes." };
    if (dictee.occupee) return { ok: false, motif: "La dictée n'est pas terminée : attendez son texte, ou annulez-la, avant de mettre à jour." };
    if (!aGarder) return { ok: true };
    const echec: MiseALAbri = { ok: false, motif: "Le brouillon n'a pas pu être enregistré sur cet appareil. Terminez l'intervention avant de mettre à jour." };
    try {
      if (brouillonEnAttente(cible, aRanger)) {
        const texte = JSON.stringify(aRanger);
        window.localStorage.setItem(cle(cible), texte);
        if (window.localStorage.getItem(cle(cible)) !== texte) return echec;
      }
      // Le stockage des photos et de l'audio échoue sans bruit : on relit ce qui est réellement gardé.
      // Le même nombre ne suffit pas : une écriture refusée laisse l'ancienne liste en place.
      if (photosChargees) {
        await sauvegardePhotos.current;
        await garderPhotosBrouillon(cle(cible), photos);
        if (!memesElements(await lirePhotosBrouillon(cle(cible)), photos.map((p) => p.id))) return echec;
      }
      if (dictee.enAttente > 0 && !memesElements(await audiosGardes(cle(cible)), dictee.audios)) return echec;
    } catch {
      return echec;
    }
    // Le brouillon est en sécurité : le navigateur n'a pas à redemander confirmation.
    return { ok: true, avantRechargement: () => { sortieConfirmee.current = true; } };
  };
  useEffect(() => surveillerRechargement(() => mettreALAbri.current()), []);

  const eq = equipementId ? tousEquipements.find((e) => e.id === equipementId) : undefined;
  const ferme = fermes.find((f) => f.id === fermeId);
  if (!ferme || (equipementId && !eq)) return <Introuvable quoi={equipementId ? "Équipement" : "Ferme"} />;
  // Un robot supprimé n'apparaît que s'il est déjà dans ce brouillon.
  const eqsFerme = robotsAProposer(tousEquipements.filter((e) => e.fermeId === fermeId), b.equipementIds);
  // Toujours dans l'ordre de la ferme : le premier robot coché est le robot principal de la fiche.
  const robotsSelectionnes = eqsFerme.filter((e) => b.equipementIds.includes(e.id));
  const premier = robotsSelectionnes[0] ?? null;
  const cochee = robotsSelectionnes.length > 0 || b.autre;
  const jour = b.date || aujourdhui();
  const conseil = b.type === "conseil_performance";
  const depannage = b.type === "depannage";
  // Cycle préventif : le prochain kit de la ferme s'il est connu, sinon dernière visite + 1 ; le technicien peut choisir un autre numéro.
  // Campagne en cours (autre robot de la ferme fait ce jour-là ou les jours voisins) : même kit, le cycle n'avance pas deux fois.
  const memeEntretien = kitDeCampagne(ferme, jour);
  const visiteProposee = memeEntretien ?? ferme.prochainKit ?? prochaineVisite(interventions);
  const visite = b.visite && b.visite >= 1 && b.visite <= VISITES_CYCLE ? b.visite : visiteProposee;

  // Astreinte : détectée d'après le jour (et les heures déjà saisies), mais le technicien garde la main sur l'interrupteur.
  // Les heures sont tapées au clavier : « 1830 » ou « 8h30 » valent 18:30 et 08:30, même avant d'avoir quitté le champ.
  const debutSaisi = reconnaitreHeure(b.heureDebut);
  const finSaisie = reconnaitreHeure(b.heureFin);
  const astreinteAuto = astreinteDetectee(jour, debutSaisi, finSaisie);
  const astreinte = !conseil && (b.astreinte ?? astreinteAuto);
  // Les heures de début et de fin ne servent qu'à l'astreinte : hors astreinte, elles ne sont ni affichées ni enregistrées.
  const heureDebut = astreinte ? debutSaisi : null;
  const heureFin = astreinte ? finSaisie : null;
  const dureeSaisie = (Number(b.heures) || 0) * 60 + (Number(b.minutes) || 0);
  // Dépannage : la durée saisie, sinon celle que donnent les heures de début et de fin. Préventif : jamais de temps passé (on y reste la journée).
  const dureeRetenue = depannage ? dureeSaisie || (dureeHoraire(heureDebut, heureFin) ?? 0) : conseil ? dureeSaisie || null : null;
  const portions = astreinte ? segmentsAstreinte(jour, heureDebut, heureFin, dureeRetenue) : [];

  // Pièces : rattachées à un robot coché ; la garantie (constructeur, ou pièce de moins d'un an sur ce robot) suit le robot et la date.
  const facture = b.facture ?? FACTURE_VIDE;
  const toutFacturer = toutEffectif(facture);
  const contexte: ContextePieces = { robots: robotsSelectionnes, autre: b.autre, date: jour, historique: interventions, remplacements, ...(facturer ? { facturation: { toutFacturer, dureeComptee: toutFacturer && b.type === "depannage", sousSeuil } } : {}) };
  const sousGarantieConstructeur = robotsSelectionnes.filter((e) => sousGarantie(e.miseEnRoute, jour));

  // « Tant que tu y es » : rappels ouverts sur les robots de la ferme, lus en direct.
  const aPenser = tantQueTuYEs(ferme, equipements, rappels, jour).rappels;
  function basculerRappel(r: RappelRobot, fait: boolean) {
    const ligne = ligneRappelFait(r);
    setB((p) => ({
      ...p,
      rappelsFaits: fait ? [...new Set([...p.rappelsFaits, r.id])] : p.rappelsFaits.filter((id) => id !== r.id),
      probleme: fait ? avecLigne(p.probleme, ligne) : sansLigne(p.probleme, ligne),
      // Le robot du rappel fait partie de l'intervention.
      equipementIds: fait && !p.equipementIds.includes(r.equipementId) ? [...p.equipementIds, r.equipementId] : p.equipementIds,
    }));
  }

  const maj = <K extends keyof Brouillon>(champ: K, valeur: Brouillon[K]) => setB((p) => ({ ...p, [champ]: valeur }));
  function effacer() {
    try {
      window.localStorage.removeItem(cle(cible));
    } catch {
      // rien à effacer
    }
  }

  const saisieObligatoire = { type: b.type, technicien: b.technicien, date: b.date, ferme: true, equipement: cochee, dureeMinutes: dureeRetenue ?? 0, heureDebut, heureFin, compteRendu: b.probleme, clientPresent: true, astreinte };
  const libelleChamp = (c: ChampObligatoire) => (conseil && c === "compteRendu" ? "Conseils effectués" : LIBELLE_CHAMP[c]);
  // « Client présent » n'est pas un champ du formulaire : la question est posée après l'appui sur « Valider l'intervention ».
  // Le rouge disparaît dès que le champ est rempli, sans attendre une nouvelle validation.
  const invalide = (champ: ChampObligatoire) => manquants.includes(champ) && champsManquants(saisieObligatoire).includes(champ);

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (envoi) return;
    if (b.dejaEnregistre) {
      setOuvrirRapport(true);
      return;
    }
    // La réponse arriverait pendant l'envoi : son texte serait perdu.
    if (dictee.occupee) {
      toast.error("La dictée n'est pas terminée : attendez son texte, ou annulez l'analyse, avant de valider.");
      return;
    }
    if (!conseil && b.pieces.some((p) => !p.reference.trim())) {
      toast.error("Renseignez la référence de chaque pièce ou supprimez la ligne avant de valider.");
      return;
    }
    // Les pièces restent facultatives, mais toute ligne saisie doit être complète.
    const absents = champsManquants(saisieObligatoire);
    setManquants(absents);
    const premierAbsent = absents[0];
    if (premierAbsent) {
      toast.error(`Il manque : ${absents.map(libelleChamp).join(", ")}.`, { id: "champs-manquants" });
      const champ = document.getElementById(ID_CHAMP[premierAbsent]);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      return;
    }
    const alertes = [dureeRetenue !== null && dureeRetenue > 12 * 60 ? "La durée dépasse 12 heures. Confirmez-vous cette durée ?" : "", jour > aujourdhui() ? "La date est dans le futur. Confirmez-vous cette date ?" : ""].filter(Boolean);
    for (const alerte of alertes) if (!window.confirm(alerte)) return;
    // Pas de question « Client présent » pour un conseil.
    if (conseil) void envoyer(null);
    else setQuestion(true);
  }

  /** Dernière étape : la réponse « Client présent » vient d'être donnée, une seule fiche part pour tous les robots cochés. */
  async function envoyer(clientPresent: boolean | null, confirmerDoublon = false) {
    if (envoi || !cochee) return;
    setQuestion(false);
    setEnvoi(true);
    // L'identifiant d'envoi reste celui du brouillon : après une coupure, réessayer retrouve la même fiche au lieu d'en créer une seconde.
    const brouillonEnvoi: Brouillon = { ...b, clientPresent, nonEnvoye: false };
    setB(brouillonEnvoi);
    let id = "";
    try {
      if (!confirmerDoublon) {
        const existant = await verifierDoublonIntervention({
          demande: b.demande,
          fermeId,
          equipementIds: robotsSelectionnes.map((e) => e.id),
          autre: b.autre,
          date: jour,
          type: b.type,
          compteRendu: b.probleme.trim(),
        });
        if (existant) {
          setDoublon({ clientPresent, technicien: existant.technicien });
          setEnvoi(false);
          return;
        }
      }
      const chemins: string[] = [];
      let envoyees = photos;
      for (const p of photos) {
        const chemin = p.chemin ?? (await envoyerPhoto(p.image));
        chemins.push(chemin);
        envoyees = envoyees.map((x) => (x.id === p.id ? { ...x, chemin } : x));
        setPhotos(envoyees);
      }
      const precision = b.autreLibelle.trim().slice(0, AUTRE_LIBELLE_MAX);
      // La règle des 50 € est vérifiée juste avant l'envoi, même pour une pièce ajoutée sans réseau.
      const contexteEnvoi: ContextePieces = facturer ? { ...contexte, facturation: { toutFacturer, dureeComptee: toutFacturer && b.type === "depannage", sousSeuil: await verifierSousSeuil() } } : contexte;
      const bloc = facturer ? factureAEnregistrer(facture, toutFacturer) : null;
      id = await ajouterIntervention({
        equipementId: premier?.id ?? null,
        equipementIds: robotsSelectionnes.map((e) => e.id),
        // La ferme est toujours enregistrée ; hors robot, c'est le seul rattachement.
        fermeId,
        // « Autre » coché en plus des robots : sans précision, le libellé par défaut en garde la trace.
        autreLibelle: b.autre ? precision || (premier ? AUTRE_EQUIPEMENT : "") : "",
        clientPresent,
        date: jour,
        type: b.type,
        technicien: b.technicien.trim(),
        // Sans temps passé saisi, les heures de début et de fin donnent la durée.
        dureeMinutes: dureeRetenue,
        probleme: b.probleme.trim(),
        travaux: "",
        remarques: depannage || conseil ? "" : b.remarques.trim(),
        // Un conseil ne porte ni pièces, ni emprunts, ni visite préventive, ni rappel.
        pieces: conseil ? [] : piecesAEnregistrer(b.pieces, contexteEnvoi),
        ...(bloc ? { toutFacturer: bloc.toutFacturer, horsRobotFacture: bloc.horsRobot } : {}),
        emprunts: conseil ? [] : empruntsDe(b.pieces),
        // Hors robot seul, un préventif n'entre dans aucun cycle de visites.
        numeroVisite: depannage || conseil || !premier ? null : visite,
        photos: chemins,
        aPrevoir: premier && !conseil ? b.aPrevoir.trim() : "",
        astreinte,
        trajetMinutes: astreinte ? b.trajetMinutes ?? 0 : 0,
        heureDebut,
        heureFin,
        // Le motif de la feuille d'astreinte est le compte-rendu : rien à ressaisir.
        motifAstreinte: b.probleme.trim().slice(0, 200),
        demande: b.demande,
      });
    } catch (err) {
      // Déjà arrivé avant la coupure : pas de « Réessayer » en boucle, le rapport enregistré est proposé.
      if (err instanceof RapportDejaEnregistre) {
        setB({ ...brouillonEnvoi, nonEnvoye: true, dejaEnregistre: err.id });
        setEnvoi(false);
        return;
      }
      setB({ ...brouillonEnvoi, nonEnvoye: true });
      // Le vrai motif : une panne de réseau, ou ce que le serveur a répondu (intervention créée mais pièces ou robots non enregistrés, refus…).
      const motif = err instanceof Error ? err.message.trim() : "";
      toast.error(
        estPanneReseau(err, navigator.onLine) || !motif
          ? "Pas de réseau ? L'intervention n'a pas été envoyée. Votre brouillon est conservé, réessayez plus tard."
          : `L'envoi n'a pas abouti : ${motif}${/[.!?]$/.test(motif) ? "" : "."} Votre brouillon est conservé : réessayez, rien ne sera créé en double.`,
        { duration: 12000 },
      );
      setEnvoi(false);
      return;
    }
    await terminer(id);

    // Plusieurs robots, ou « Autre » : retour à la ferme. Un seul robot : sa fiche, avec la duplication proposée comme avant.
    if (!premier || robotsSelectionnes.length > 1 || b.autre) {
      toast.success("Intervention enregistrée");
      void navigate({ to: "/fermes/$fermeId", params: { fermeId } });
      return;
    }
    if (!conseil && eqsFerme.some((x) => x.id !== premier.id) && id) {
      toast.success("Intervention enregistrée", {
        duration: 15000,
        action: { label: "Dupliquer sur un autre robot", onClick: () => void navigate({ to: "/equipements/$equipementId", params: { equipementId: premier.id }, search: { dupliquer: id } }) },
      });
    } else toast.success("Intervention enregistrée");
    void navigate({ to: "/equipements/$equipementId", params: { equipementId: premier.id } });
  }

  /** L'intervention est en base : rappels clos, brouillon effacé, rapport au client. */
  async function terminer(id: string) {
    // Les rappels cochés « Fait lors de cette visite » et encore ouverts sont clôturés sur leur robot.
    const aClore = profil.inspection || conseil ? [] : rappelsAClore(b.rappelsFaits, aPenser);
    if (aClore.length > 0) {
      const clotures = await Promise.allSettled(aClore.map((rappel) => marquerRappelFait(rappel)));
      if (clotures.some((c) => c.status === "rejected")) toast.warning("Intervention enregistrée, mais un rappel « À prévoir » n'a pas pu être retiré : marquez-le fait sur la fiche du robot.", { duration: 12000 });
    }
    sortieConfirmee.current = true;
    effacer();
    await sauvegardePhotos.current;
    await garderPhotosBrouillon(cle(cible), []);
    await oublierDictee(cle(cible));
    for (const p of photos) URL.revokeObjectURL(p.apercu);
    setCharge(false);
    // Le rapport part au client (ou son adresse est demandée) hors du formulaire.
    if (id) demanderEnvoiRapport(id);
  }

  /** Ce que le brouillon apporte au rapport déjà enregistré. */
  const ajoutEnAttente: AjoutEnAttente = {
    technicien: b.technicien,
    equipementIds: robotsSelectionnes.map((e) => e.id),
    autre: b.autre,
    autreLibelle: b.autre ? b.autreLibelle.trim() : "",
    date: b.date,
    heures: conseil || depannage ? b.heures : "",
    minutes: conseil || depannage ? b.minutes : "",
    compteRendu: b.probleme,
    remarques: depannage || conseil ? "" : b.remarques,
    visite: depannage || conseil ? null : b.visite,
    heureDebut: heureDebut ?? "",
    heureFin: heureFin ?? "",
    astreinte: conseil ? null : astreinte,
    trajetMinutes: astreinte ? b.trajetMinutes ?? 0 : 0,
    pieces: conseil ? [] : b.pieces,
    clientPresent: conseil ? null : b.clientPresent,
    ...(facturer ? { facture } : {}),
  };

  /** L'ajout est enregistré sur le rapport retrouvé : le brouillon est nettoyé, comme après un envoi. */
  async function repriseEnregistree(m: SaisieModification) {
    setOuvrirRapport(false);
    await suitesReprise(m, b.aPrevoir);
    await terminer(m.id);
    if (!m.equipementIds[0] || m.equipementIds.length > 1 || m.autre) void navigate({ to: "/fermes/$fermeId", params: { fermeId } });
    else void navigate({ to: "/equipements/$equipementId", params: { equipementId: m.equipementIds[0] } });
  }

  return (
    <Page>
      {equipementId && eq ? <Retour to="/equipements/$equipementId" params={{ equipementId }} label={eq.nom} /> : <Retour to="/fermes/$fermeId" params={{ fermeId }} label={ferme.nom} />}
      <h1 className="text-2xl font-bold leading-tight">Nouvelle intervention</h1>
      <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        <CloudOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          {b.nonEnvoye ? "Ce brouillon n'a pas encore été envoyé : relisez-le puis appuyez sur « Valider l'intervention ». " : b.depuisListe ? "Pré-rempli depuis la Liste dépannage : complétez puis validez. " : repris ? "Brouillon repris. " : ""}
          Brouillon enregistré sur cet appareil, même sans réseau.
        </span>
      </p>

      {b.depuisIa && (
        <p role="alert" className="mt-2 flex items-start gap-2 rounded-xl border-2 border-warning bg-warning-soft p-3 font-bold leading-snug text-warning-soft-foreground">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          Pré-rempli depuis l'IA — vérifiez les références et le diagnostic avant envoi
        </p>
      )}

      <form onSubmit={enregistrer} noValidate className="mt-2 pb-8">
        {/* Pendant l'envoi, tout est verrouillé : une saisie faite à ce moment-là ne partirait pas. */}
        <fieldset disabled={envoi} className="flex min-w-0 flex-col gap-3">
        {/* Dictée : tout en haut, en petit ; elle pré-remplit le reste du formulaire. */}
        <DicteeVocale
          key={`${cible}-${versionDictee}`}
          cleAudio={cle(cible)}
          onEtat={setDictee}
          onChamps={(champs) => {
            // Pré-remplissage seulement : rien n'est enregistré tant que le technicien ne valide pas.
            // Seuls les champs réellement dictés changent : un temps seul ne touche pas au compte-rendu, et inversement.
            if (conseil) {
              const retenu = dicteePourConseil(champs);
              const dicte = fusionDictee({ ...b, type: "depannage" }, retenu);
              setB((p) => ({ ...p, ...fusionDictee({ ...p, type: "depannage" }, retenu).champs }));
              toast.success(messageDictee(dicte.remplis));
              return;
            }
            const dicte = fusionDictee(b, champs, completerDesignations(champs.pieces, catalogue));
            setB((p) => ({ ...p, ...fusionDictee(p, champs, completerDesignations(champs.pieces, catalogue)).champs }));
            toast.success(messageDictee(dicte.remplis));
          }}
        />

        {/* 1. Où, quoi, quand. */}
        <section className="panel flex flex-col gap-2.5 p-3" aria-label="Ferme, robots, type et date">
          <p className="text-sm leading-snug">
            <span className={SECTION}>Ferme </span>
            <span className="font-display text-lg font-bold">{ferme.nom}</span>
            {ferme.commune && <span className="text-muted-foreground"> · {ferme.commune}</span>}
          </p>

          <ChoixRobots
            id="champ-equipement"
            robots={eqsFerme}
            coches={b.equipementIds}
            autre={b.autre}
            autreLibelle={b.autreLibelle}
            onChange={({ coches, autre }) => setB((p) => ({ ...p, equipementIds: coches, autre, pieces: piecesDesCibles(p.pieces, coches, autre) }))}
            onLibelle={(libelle) => maj("autreLibelle", libelle)}
            invalide={invalide("equipement")}
            disabled={envoi}
          />

          {/* Génération des robots cochés : la tranche de schémas à ouvrir. */}
          {robotsSelectionnes.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {robotsSelectionnes.filter((e) => e.categorie === "Station de traite").map((e) => (
                <BadgeGeneration key={e.id} equipement={e} nom={robotsSelectionnes.length > 1 ? e.nom : undefined} />
              ))}
            </div>
          )}

          <div role="radiogroup" aria-label="Type d'intervention" className={"grid gap-1 rounded-lg border-2 border-primary bg-card p-1 " + (peutConseiller ? "grid-cols-3" : "grid-cols-2")}>
            {(peutConseiller ? (["depannage", "preventif", "conseil_performance"] as const) : (["depannage", "preventif"] as const)).map((t) => (
              <button key={t} type="button" role="radio" aria-checked={b.type === t} onClick={() => maj("type", t)} className={"tap-sm min-h-9 " + (b.type === t ? (t === "depannage" ? "tap-action" : t === "conseil_performance" ? "bg-success text-success-foreground" : "tap-primary") : "text-primary hover:bg-secondary")}>
                {LIBELLE_TYPE[t]}
              </button>
            ))}
          </div>


          <div className="grid grid-cols-2 gap-2">
            <label className={LIBELLE}>
              Date
              <input id="champ-date" type="date" className="field-sm text-foreground" value={b.date} onChange={(e) => maj("date", e.target.value)} aria-invalid={invalide("date")} aria-required />
            </label>
            {depannage || conseil ? (
              <fieldset className={LIBELLE}>
                <legend className="contents">Temps passé</legend>
                <div className="grid grid-cols-2 gap-1">
                  <span className="relative">
                    <input type="number" inputMode="numeric" min={0} max={24} className="field-sm pr-6 text-foreground" value={b.heures} onChange={(e) => maj("heures", e.target.value)} placeholder="0" aria-label="Heures" id="champ-heures" aria-invalid={invalide("temps")} />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden>
                      h
                    </span>
                  </span>
                  <span className="relative">
                    <input type="number" inputMode="numeric" min={0} max={59} step={5} className="field-sm pr-8 text-foreground" value={b.minutes} onChange={(e) => maj("minutes", e.target.value)} placeholder="0" aria-label="Minutes" aria-invalid={invalide("temps")} />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden>
                      min
                    </span>
                  </span>
                </div>
              </fieldset>
            ) : (
              premier && (
                <label className={LIBELLE}>
                  Visite (1 à {VISITES_CYCLE})
                  <select className="field-sm text-foreground" value={visite} onChange={(e) => maj("visite", Number(e.target.value))}>
                    {Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1).map((n) => (
                      <option key={n} value={n}>
                        Visite {n}
                        {n === visiteProposee ? " (suite)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )
            )}
          </div>
        </section>

        {!depannage && !conseil && premier && (() => {
          const kit = kitPourEquipement(premier.modele, visite);
          return kit ? <ContenuKitV300 kit={kit} options={[...(premier.options ?? []), ...(ferme.options ?? [])]} apercu /> : null;
        })()}

        {/* 2. Ce qui était déjà à prévoir sur les robots de cette ferme. */}
        {!conseil && rappelsNonCharges && (
          <p role="status" className="rounded-xl border-2 border-dashed border-warning p-3 text-sm font-semibold">
            Rappels « À prévoir » : non chargés (réseau). Vérifiez la fiche du robot dès que la connexion revient.
          </p>
        )}
        {!conseil && <BandeauTantQueTuYEs rappels={aPenser} faits={b.rappelsFaits} onBasculer={basculerRappel} disabled={envoi || Boolean(profil.inspection)} />}

        {/* 3. Le rapport. */}
        <section className="panel flex flex-col gap-2 p-3" aria-label="Compte-rendu">
          <label className={LIBELLE}>
            {conseil ? "Conseils effectués" : "Compte-rendu / Travaux effectués"}
            <textarea
              className="field-sm min-h-28 text-foreground"
              value={b.probleme}
              onChange={(e) => maj("probleme", e.target.value)}
              placeholder={conseil ? "Réglages vérifiés, conseils donnés à l'éleveur…" : "Problème constaté et travaux effectués…"}
              maxLength={LONGUEUR_MAX_COMPTE_RENDU}
              id="champ-compte-rendu"
              aria-invalid={invalide("compteRendu")}
              aria-required
            />
          </label>
          {!depannage && !conseil && (
            <label className={LIBELLE}>
              Remarques complémentaires (optionnel)
              <textarea className="field-sm min-h-16 text-foreground" value={b.remarques} onChange={(e) => maj("remarques", e.target.value)} maxLength={LONGUEUR_MAX_REMARQUES} />
            </label>
          )}
        </section>


        {/* 4. Les pièces, chacune rattachée à son robot. */}
        {!conseil && <section className="panel p-3" aria-labelledby="titre-pieces">
          <h2 id="titre-pieces" className={SECTION}>
            Pièces remplacées{b.pieces.length > 0 ? ` (${b.pieces.length})` : ""}
          </h2>
          {sousGarantieConstructeur.length > 0 && (
            <p role="status" className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-warranty bg-warranty-soft px-2 py-1.5 text-xs font-semibold leading-snug text-warranty-soft-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Sous garantie constructeur : {sousGarantieConstructeur.map((e) => `${e.nom} (jusqu'au ${formatDateCourte(finGarantie(e.miseEnRoute ?? jour))})`).join(", ")}. Gardez les pièces démontées.
              </span>
            </p>
          )}
          <SelecteurPieces pieces={b.pieces} onChange={(pieces) => setB((p) => ({ ...p, pieces }))} garantie={false} contexte={contexte} />
        </section>}

        {facturer && !toutFacturer && <DepannageHorsRobot saisie={facture} onChange={(f) => maj("facture", f)} />}

        {/* 5. Les photos. */}
        <SelecteurPhotos photos={photos} onChange={setPhotos} onPreparation={setPreparation} disabled={envoi || !photosChargees} />

        {/* 6. Pour la suite : ce qu'il restera à faire sur le robot. */}
        {premier && !conseil && (
          <section className="panel p-3" aria-label="À prévoir à la prochaine visite">
            <label className={LIBELLE}>
              À prévoir à la prochaine visite (optionnel)
              <textarea
                className="field-sm min-h-16 text-foreground"
                value={b.aPrevoir}
                onChange={(e) => maj("aPrevoir", e.target.value)}
                placeholder="Ex : flexible hydraulique qui suinte…"
                maxLength={1000}
              />
              <span className="font-normal">Épinglé sur la fiche {robotsSelectionnes.length > 1 ? "de chaque robot coché" : "du robot"} jusqu'à ce qu'il soit marqué fait.</span>
            </label>
          </section>
        )}

        {/* 7. Astreinte : le seul cas où les heures de début et de fin comptent. */}
        {!conseil && <section className="panel flex flex-col gap-2 p-3" aria-label="Astreinte">
          <label className={"flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border-2 px-2.5 py-1 text-sm font-bold " + (astreinte ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")}>
            Intervention en astreinte
            <input type="checkbox" role="switch" className="size-6 shrink-0 cursor-pointer accent-primary" checked={astreinte} onChange={(e) => setB((p) => ({ ...p, astreinte: e.target.checked, astreintePrecochee: false }))} />
          </label>
          {astreinte && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className={LIBELLE}>
                  Heure début
                  <ChampHeure id="champ-heure-debut" className="field-sm text-foreground" value={b.heureDebut} onChange={(h) => maj("heureDebut", h)} invalide={invalide("heuresAstreinte") && !debutSaisi} />
                </label>
                <label className={LIBELLE}>
                  Heure fin
                  <ChampHeure className="field-sm text-foreground" value={b.heureFin} onChange={(h) => maj("heureFin", h)} invalide={invalide("heuresAstreinte") && !finSaisie} />
                </label>
              </div>
              {invalide("heuresAstreinte") && (
                <p role="alert" className="text-sm font-semibold text-destructive-text">
                  Renseignez l'heure de début et l'heure de fin de l'astreinte (ex. 1830), ou décochez « Intervention en astreinte ».
                </p>
              )}
              <TempsTrajetAstreinte minutes={b.trajetMinutes ?? 0} onChange={(m) => maj("trajetMinutes", m)} />
              <p className="text-xs leading-snug text-muted-foreground" role="status">
                {b.astreintePrecochee || (b.astreinte === null && astreinteAuto) ? "Coché automatiquement (week-end ou hors 8h–17h). " : ""}
                {explicationAstreinte(portions, heureDebut, heureFin, b.trajetMinutes ?? 0)}
              </p>
            </>
          )}
        </section>}

        <section className="panel p-3" aria-label="Technicien">
          <label className={LIBELLE}>
            Technicien
            <ChoixTechnicien id="champ-technicien" valeur={b.technicien} onChange={(nom) => maj("technicien", nom)} invalide={invalide("technicien")} />
          </label>
        </section>

        {/* Toujours à portée de pouce, au-dessus de la barre basse : inutile de descendre en bas du formulaire. */}
        {!profil.inspection && (
          <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 lg:bottom-4 print:hidden">
            <div className="mx-auto w-full max-w-3xl px-4">
              {b.dejaEnregistre ? (
                <div role="alert" className="pointer-events-auto rounded-xl border-2 border-warning bg-warning-soft p-3 text-warning-soft-foreground shadow-[0_8px_24px_rgb(0_49_102/0.5)]">
                  <p className="font-bold leading-snug">{DEJA_ENREGISTRE}.</p>
                  <p className="text-sm leading-snug">Ouvrez-le pour y reporter votre ajout ; votre brouillon est conservé.</p>
                  <button type="submit" className="tap tap-primary mt-2 w-full disabled:opacity-80" disabled={ouvrirRapport || preparation || !photosChargees} aria-busy={ouvrirRapport}>
                    {ouvrirRapport && !rapport.data && <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden />}
                    Ouvrir le rapport enregistré
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  className="tap tap-primary pointer-events-auto w-full shadow-[0_8px_24px_rgb(0_49_102/0.5)] ring-2 ring-primary-foreground/70 disabled:opacity-80"
                  disabled={envoi || preparation || !photosChargees}
                  aria-busy={envoi}
                >
                  {envoi ? <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden /> : <Check className="size-6 shrink-0" aria-hidden />}
                  {envoi ? "Envoi…" : preparation ? "Préparation des photos…" : "Valider l'intervention"}
                </button>
              )}
            </div>
          </div>
        )}
        <button
          type="button"
          className={(b.dejaEnregistre ? "mb-48" : "mb-16") + " min-h-10 w-full text-sm text-muted-foreground underline underline-offset-4"}
          onClick={() => {
            const vide = { ...VIDE, ...precochage(), type: typeParDefaut, date: aujourdhui(), technicien: technicienParDefaut(profil, equipe), equipementIds: equipementId ? [equipementId] : [], autre: !equipementId, demande: crypto.randomUUID() };
            departInitial.current = JSON.stringify(vide);
            setB(vide);
            for (const p of photos) URL.revokeObjectURL(p.apercu);
            setPhotos([]);
            setRepris(false);
            void oublierDictee(cle(cible)).then(() => setVersionDictee((v) => v + 1));
          }}
        >
          Vider le brouillon
        </button>
        </fieldset>
      </form>
      {ouvrirRapport && rapport.data && prets.charge && (
        <BoutonModifierIntervention intervention={rapport.data} reprise={{ ajout: ajoutEnAttente, photos, onEnregistre: (m) => void repriseEnregistree(m), onFermer: () => setOuvrirRapport(false) }} />
      )}
      <QuestionClientPresent open={question} onOpenChange={setQuestion} onReponse={(present) => void envoyer(present)} />
      <Dialog open={doublon !== null} onOpenChange={(ouvert) => { if (!ouvert) setDoublon(null); }}>
        <DialogContent className="max-w-md border-2 border-warning">
          <DialogHeader>
            <DialogTitle>Une fiche identique existe déjà</DialogTitle>
            <DialogDescription className="text-base text-foreground">
              Une fiche avec la même ferme, les mêmes robots et le même compte-rendu a été enregistrée dans la dernière heure{doublon?.technicien ? ` par ${doublon.technicien}` : ""}. Êtes-vous sûr de vouloir enregistrer celle-ci aussi ?
            </DialogDescription>
          </DialogHeader>
          <button type="button" className="tap tap-primary" onClick={() => { const enCours = doublon; setDoublon(null); if (enCours) void envoyer(enCours.clientPresent, true); }}>
            Oui, enregistrer quand même
          </button>
          <button type="button" className="tap tap-outline" onClick={() => setDoublon(null)}>
            Non, revenir à la fiche
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={blocage.status === "blocked"} onOpenChange={(ouverte) => { if (!ouverte && !sortieEnCours) blocage.reset?.(); }}>
        <DialogContent className="max-w-md" onEscapeKeyDown={(e) => { if (sortieEnCours) e.preventDefault(); }} onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Conserver le brouillon ?</DialogTitle>
            <DialogDescription>Oui : retrouvez cette intervention sur l’accueil, dans les rapports en attente sur cet appareil. Non : le texte et les photos du brouillon seront supprimés, sans enregistrer d’intervention.</DialogDescription>
          </DialogHeader>
          {(envoi || preparation) && <p role="status" className="text-sm text-muted-foreground">Patientez jusqu’à la fin de l’envoi ou de la préparation des photos.</p>}
          <button type="button" className="tap tap-primary" disabled={envoi || preparation || sortieEnCours} onClick={() => void quitter(true)}>Oui, conserver le brouillon</button>
          <button type="button" className="tap border-2 border-destructive text-destructive-text" disabled={envoi || preparation || sortieEnCours} onClick={() => void quitter(false)}>Non, supprimer le brouillon</button>
          <button type="button" className="tap tap-outline" disabled={sortieEnCours} onClick={() => blocage.reset?.()}>Continuer l’intervention</button>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
