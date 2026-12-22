import { useNavigate } from "@tanstack/react-router";
import { CloudOff, Loader2, Check } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DicteeVocale } from "@/components/dictee-vocale";
import { QuestionClientPresent } from "@/components/client-present";
import { BandeauGarantie } from "@/components/garantie";
import { Introuvable, Page, Retour } from "@/components/page";
import { SelecteurPhotos, type PhotoChoisie } from "@/components/photos";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { cibleFerme, cleBrouillon as cle } from "@/lib/brouillon";
import { garderPhotosBrouillon, lirePhotosBrouillon } from "@/lib/photos-brouillon";
import { useHistoriqueDe, useStore } from "@/lib/store";
import {
  AUTRE_EQUIPEMENT,
  AUTRE_LIBELLE_MAX,
  champsManquants,
  LIBELLE_CHAMP,
  sousGarantie,
  astreinteDetectee,
  aujourdhui,
  dureeHoraire,
  explicationAstreinte,
  libelleModele,
  minutesDeHeure,
  segmentsAstreinte,
  completerDesignations,
  texteCompteRendu,
  LIBELLE_TYPE,
  prochaineVisite,
  robotsDuRapportPreventif,
  VISITES_CYCLE,
  type ChampObligatoire,
  type Piece,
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
  motifAstreinte: string;
  /** Précision facultative d'une intervention « Autre (hors robot) ». */
  autreLibelle: string;
  /** Robots cochés : une fiche identique est créée pour chacun. */
  equipementIds: string[];
  /** « Autre (hors robot) » est exclusif : il ne se combine pas avec les robots. */
  autre: boolean;
  /** Un identifiant d'envoi stable par cible : une reprise ne duplique jamais les fiches déjà créées. */
  demandes: Record<string, string>;
  /** Client présent durant l'intervention ? null tant que la question n'a pas de réponse. */
  clientPresent: boolean | null;
  /** Identifiant d'envoi : le même tant que le brouillon n'est pas enregistré, pour ne jamais doubler. */
  demande: string;
  /** Un envoi a échoué (pas de réseau) : le rapport est signalé « en attente » sur l'accueil. */
  nonEnvoye?: boolean;
  /** Formulaire ouvert depuis la Liste dépannage : le compte-rendu vient du texte de la ligne. */
  depuisListe?: boolean;
};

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
  motifAstreinte: "",
  autreLibelle: "",
  equipementIds: [],
  autre: false,
  demandes: {},
  clientPresent: null,
  demande: "",
};

const ID_CHAMP: Record<ChampObligatoire, string> = { clientPresent: "champ-client-present", ferme: "champ-equipement", equipement: "champ-equipement", date: "champ-date", technicien: "champ-technicien", temps: "champ-heures", compteRendu: "champ-compte-rendu" };

/**
 * Formulaire « Nouvelle intervention » : un ou plusieurs robots de la ferme, ou « Autre (hors robot) » seul.
 * Le brouillon reste rattaché à la cible d'ouverture et conserve toute la sélection sur l'appareil.
 */
export function FormulaireIntervention({ fermeId, equipementId }: { fermeId: string; equipementId: string | null }) {
  const { equipements, fermes, ajouterIntervention, envoyerPhoto, profil, catalogue } = useStore();
  /** Cible du brouillon : l'équipement d'ouverture, ou la ferme pour « Autre (hors robot) ». */
  const cible = equipementId ?? cibleFerme(fermeId);
  // Champs obligatoires signalés en rouge après une tentative de validation.
  const [manquants, setManquants] = useState<ChampObligatoire[]>([]);
  const navigate = useNavigate();
  const [b, setB] = useState<Brouillon>(VIDE);
  // Le cycle préventif consulte tout l'historique des robots cochés, pas seulement les 12 derniers mois.
  const { interventions } = useHistoriqueDe(b.equipementIds);
  const [charge, setCharge] = useState(false);
  const [repris, setRepris] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [question, setQuestion] = useState(false);
  // Les photos du brouillon sont gardées à part sur l'appareil et partent à l'enregistrement.
  const [photos, setPhotos] = useState<PhotoChoisie[]>([]);
  const [photosChargees, setPhotosChargees] = useState(false);
  const [preparation, setPreparation] = useState(false);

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
    if (!photosChargees || !charge) return;
    void garderPhotosBrouillon(cle(cible), photos);
  }, [photos, photosChargees, charge, cible]);
  // Reprise du brouillon enregistré sur l'appareil.
  useEffect(() => {
    let depart: Brouillon = { ...VIDE, date: aujourdhui(), technicien: profil.nomComplet, equipementIds: equipementId ? [equipementId] : [], autre: !equipementId };
    try {
      const brut = window.localStorage.getItem(cle(cible));
      if (brut) {
        depart = { ...depart, ...(JSON.parse(brut) as Partial<Brouillon>) };
        // Les brouillons d'avant la base utilisaient un autre libellé interne.
        if (depart.type !== "depannage") depart.type = "preventif";
        if (!depart.technicien) depart.technicien = profil.nomComplet;
        if (typeof depart.demande !== "string") depart.demande = "";
        if (typeof depart.autreLibelle !== "string") depart.autreLibelle = "";
        const ids = Array.isArray(depart.equipementIds) ? depart.equipementIds.filter((id): id is string => typeof id === "string") : equipementId ? [equipementId] : [];
        depart.equipementIds = [...new Set(ids)];
        depart.autre = typeof depart.autre === "boolean" ? depart.autre : !equipementId;
        if (depart.autre) depart.equipementIds = [];
        depart.demandes = typeof depart.demandes === "object" && depart.demandes !== null ? depart.demandes : {};
        if (typeof depart.clientPresent !== "boolean") depart.clientPresent = null;
        // Brouillons, copies et dictées d'avant le champ unique : problème et travaux sont réunis dans le compte-rendu.
        depart.probleme = texteCompteRendu({ probleme: String(depart.probleme ?? ""), travaux: String(depart.travaux ?? "") });
        depart.travaux = "";
        setRepris(true);
      }
    } catch {
      // Brouillon illisible : on repart d'un formulaire vide.
    }
    if (!depart.demande) depart.demande = crypto.randomUUID();
    setB(depart);
    setCharge(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cible]);

  // Sauvegarde automatique à chaque modification.
  useEffect(() => {
    if (!charge) return;
    try {
      window.localStorage.setItem(cle(cible), JSON.stringify(b));
    } catch {
      // Stockage indisponible : la saisie reste à l'écran.
    }
  }, [b, charge, cible]);

  const eq = equipementId ? equipements.find((e) => e.id === equipementId) : undefined;
  const ferme = fermes.find((f) => f.id === fermeId);
  if (!ferme || (equipementId && !eq)) return <Introuvable quoi={equipementId ? "Équipement" : "Ferme"} />;
  const eqsFerme = equipements.filter((e) => e.fermeId === fermeId);
  const robotsSelectionnes = robotsDuRapportPreventif(eqsFerme, b.equipementIds);
  const horsRobot = b.autre;
  const cibles: (string | null)[] = horsRobot ? [null] : robotsSelectionnes.map((e) => e.id);
  const depannage = b.type === "depannage";
  // Cycle préventif : le prochain kit de la ferme s'il est connu, sinon dernière visite + 1 ; le technicien peut choisir un autre numéro.
  // Entretien de la ferme déjà enregistré ce jour-là (autre robot de la même ferme) : même kit, le cycle n'avance pas deux fois.
  const memeEntretien = ferme.dernierKit && ferme.dernierEntretien === (b.date || aujourdhui()) ? ferme.dernierKit : null;
  const visiteProposee = memeEntretien ?? ferme.prochainKit ?? prochaineVisite(interventions);
  const visite = b.visite && b.visite >= 1 && b.visite <= VISITES_CYCLE ? b.visite : visiteProposee;

  // Astreinte : détectée d'après le jour et les heures, mais le technicien garde la main sur l'interrupteur.
  const heureDebut = minutesDeHeure(b.heureDebut) !== null ? b.heureDebut : null;
  const heureFin = minutesDeHeure(b.heureFin) !== null ? b.heureFin : null;
  const dureeSaisie = (Number(b.heures) || 0) * 60 + (Number(b.minutes) || 0);
  // Dépannage : la durée saisie, sinon celle que donnent les heures de début et de fin. Préventif : jamais de temps passé (on y reste la journée).
  const dureeRetenue = depannage ? dureeSaisie || (dureeHoraire(heureDebut, heureFin) ?? 0) : null;
  const astreinteAuto = astreinteDetectee(b.date || aujourdhui(), heureDebut, heureFin);
  const astreinte = b.astreinte ?? astreinteAuto;
  const portions = astreinte ? segmentsAstreinte(b.date || aujourdhui(), heureDebut, heureFin, dureeRetenue) : [];

  // Garantie constructeur : jugée robot par robot à la date de l'intervention ; une case touchée à la main l'emporte.
  const garantie = robotsSelectionnes.length > 0 && robotsSelectionnes.every((e) => sousGarantie(e.miseEnRoute, b.date || aujourdhui()));
  const garantiesDifferentes = !garantie && robotsSelectionnes.some((e) => sousGarantie(e.miseEnRoute, b.date || aujourdhui()));

  const maj = <K extends keyof Brouillon>(champ: K, valeur: Brouillon[K]) => setB((p) => ({ ...p, [champ]: valeur }));
  function effacer() {
    try {
      window.localStorage.removeItem(cle(cible));
    } catch {
      // rien à effacer
    }
  }

  const saisieObligatoire = { type: b.type, technicien: b.technicien, date: b.date, ferme: true, equipement: cibles.length > 0, dureeMinutes: dureeRetenue ?? 0, heureDebut, heureFin, compteRendu: b.probleme, clientPresent: true };
  // « Client présent » n'est pas un champ du formulaire : la question est posée après l'appui sur « Valider l'intervention ».
  // Le rouge disparaît dès que le champ est rempli, sans attendre une nouvelle validation.
  const invalide = (champ: ChampObligatoire) => manquants.includes(champ) && champsManquants(saisieObligatoire).includes(champ);

  function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (envoi) return;
    // Seuls les champs obligatoires bloquent : pièces et photos restent facultatives.
    const absents = champsManquants(saisieObligatoire);
    setManquants(absents);
    const premier = absents[0];
    if (premier) {
      toast.error(`Il manque : ${absents.map((c) => LIBELLE_CHAMP[c]).join(", ")}.`, { id: "champs-manquants" });
      const champ = document.getElementById(ID_CHAMP[premier]);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      return;
    }
    setQuestion(true);
  }

  /** Dernière étape : la réponse « Client présent » vient d'être donnée, une fiche part pour chaque cible cochée. */
  async function envoyer(clientPresent: boolean) {
    if (envoi || cibles.length === 0) return;
    setQuestion(false);
    setEnvoi(true);

    // Chaque robot possède son identifiant d'envoi UUID, conservé dans le brouillon avant le premier appel réseau.
    // En cas de coupure puis de nouvel essai, la base retrouve la fiche déjà créée au lieu d'en ajouter une seconde.
    const demandes = { ...b.demandes };
    for (const cibleRobot of cibles) {
      const cleCible = cibleRobot ?? cibleFerme(fermeId);
      if (cleCible === cible) demandes[cleCible] = b.demande;
      else if (!demandes[cleCible]) demandes[cleCible] = crypto.randomUUID();
    }
    const brouillonEnvoi: Brouillon = { ...b, clientPresent, demandes, nonEnvoye: false };
    setB(brouillonEnvoi);
    try {
      window.localStorage.setItem(cle(cible), JSON.stringify(brouillonEnvoi));
    } catch {
      // Même sans stockage, l'envoi reste possible ; les effets habituels gardent le brouillon si le stockage revient.
    }

    const enregistrees: string[] = [];
    let index = 0;
    try {
      // Les photos partent une seule fois et les mêmes emplacements sont joints à chaque fiche.
      const chemins: string[] = [];
      let envoyees = photos;
      for (const p of photos) {
        const chemin = p.chemin ?? (await envoyerPhoto(p.image));
        chemins.push(chemin);
        envoyees = envoyees.map((x) => (x.id === p.id ? { ...x, chemin } : x));
        setPhotos(envoyees);
      }
      for (; index < cibles.length; index++) {
        const equipementCible = cibles[index] ?? null;
        const robot = equipementCible ? eqsFerme.find((e) => e.id === equipementCible) : undefined;
        const garantieRobot = robot ? sousGarantie(robot.miseEnRoute, b.date || aujourdhui()) : false;
        const cleCible = equipementCible ?? cibleFerme(fermeId);
        const id = await ajouterIntervention({
          equipementId: equipementCible,
          // La ferme est toujours enregistrée ; hors robot, c'est le seul rattachement.
          fermeId,
          autreLibelle: equipementCible ? "" : b.autreLibelle.trim().slice(0, AUTRE_LIBELLE_MAX),
          clientPresent,
          date: b.date || aujourdhui(),
          type: b.type,
          technicien: b.technicien.trim(),
          // Sans temps passé saisi, les heures de début et de fin donnent la durée.
          dureeMinutes: dureeRetenue,
          probleme: b.probleme.trim(),
          travaux: "",
          remarques: depannage ? "" : b.remarques.trim(),
          pieces: b.pieces
            .filter((p) => p.reference.trim())
            .map((p) => ({ ...p, reference: p.reference.trim(), designation: p.designation.trim(), quantite: Math.max(1, p.quantite || 1), sousGarantie: p.sousGarantie ?? garantieRobot })),
          // Hors robot, un préventif n'entre dans aucun cycle de visites.
          numeroVisite: depannage || !equipementCible ? null : visite,
          photos: chemins,
          aPrevoir: equipementCible ? b.aPrevoir.trim() : "",
          astreinte,
          heureDebut,
          heureFin,
          motifAstreinte: (b.motifAstreinte.trim() || b.probleme.trim()).slice(0, 200),
          demande: demandes[cleCible] ?? b.demande,
        });
        enregistrees.push(id);
      }
    } catch {
      // Seules les cibles pas encore confirmées restent cochées : réessayer ne duplique pas les fiches déjà faites.
      const restantes = cibles.slice(index);
      const reprise: Brouillon = {
        ...brouillonEnvoi,
        equipementIds: restantes.filter((id): id is string => id !== null),
        autre: restantes.includes(null),
        nonEnvoye: true,
      };
      setB(reprise);
      try {
        window.localStorage.setItem(cle(cible), JSON.stringify(reprise));
      } catch {
        // Le formulaire reste à l'écran même si le stockage local est indisponible.
      }
      toast.error(
        enregistrees.length > 0
          ? `${enregistrees.length} fiche${enregistrees.length > 1 ? "s sont" : " est"} déjà enregistrée${enregistrees.length > 1 ? "s" : ""}. Le reste du brouillon est conservé : réessayez sans risque de doublon.`
          : "Pas de réseau ? L'intervention n'a pas été envoyée. Votre brouillon est conservé, réessayez plus tard.",
      );
      setEnvoi(false);
      return;
    }
    effacer();
    void garderPhotosBrouillon(cle(cible), []);
    for (const p of photos) URL.revokeObjectURL(p.apercu);
    setCharge(false);

    const seuleCible = cibles.length === 1 ? cibles[0] : undefined;
    if (!seuleCible) {
      toast.success(cibles.length > 1 ? `${cibles.length} interventions enregistrées` : "Intervention enregistrée");
      void navigate({ to: "/fermes/$fermeId", params: { fermeId } });
      return;
    }
    // Une seule fiche : la duplication vers un robot voisin reste proposée comme avant.
    const autres = eqsFerme.some((x) => x.id !== seuleCible);
    const id = enregistrees[0] ?? "";
    if (autres && id) {
      toast.success("Intervention enregistrée", {
        duration: 15000,
        action: { label: "Dupliquer sur un autre robot", onClick: () => void navigate({ to: "/equipements/$equipementId", params: { equipementId: seuleCible }, search: { dupliquer: id } }) },
      });
    } else toast.success("Intervention enregistrée");
    void navigate({ to: "/equipements/$equipementId", params: { equipementId: seuleCible } });
  }

  const etiquette = "flex flex-col gap-1.5 font-semibold";

  return (
    <Page>
      {equipementId && eq ? <Retour to="/equipements/$equipementId" params={{ equipementId }} label={eq.nom} /> : <Retour to="/fermes/$fermeId" params={{ fermeId }} label={ferme.nom} />}
      <h1 className="text-4xl font-bold leading-tight">Nouvelle intervention</h1>
      <p className="text-lg text-muted-foreground">
        {ferme.nom} · {horsRobot ? AUTRE_EQUIPEMENT : robotsSelectionnes.length > 0 ? robotsSelectionnes.map((e) => e.nom).join(", ") : "Aucun robot sélectionné"}
      </p>

      <p className="mt-3 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm font-medium" aria-live="polite">
        <CloudOff className="size-5 shrink-0" aria-hidden />
        {b.nonEnvoye ? "Ce brouillon n'a pas encore été entièrement envoyé : relisez-le puis appuyez sur « Valider l'intervention ». " : b.depuisListe ? "Pré-rempli depuis la Liste dépannage : complétez puis validez. " : repris ? "Brouillon repris. " : ""}Brouillon enregistré automatiquement sur cet appareil, même sans réseau.
      </p>

      <DicteeVocale
        onChamps={(champs) => {
          // Pré-remplissage seulement : rien n'est enregistré tant que le technicien ne valide pas.
          const pieces = completerDesignations(champs.pieces, catalogue);
          setB((p) => ({ ...p, ...champs, travaux: "", pieces: pieces.length > 0 ? pieces : p.pieces }));
          toast.success("Rapport pré-rempli. Relisez, corrigez si besoin, puis enregistrez.");
        }}
      />

      <form onSubmit={enregistrer} noValidate className="mt-4 flex flex-col gap-5 pb-8">
        <section className="panel flex flex-col gap-3 p-4" aria-label="Ferme et équipement">
          <p className="leading-snug">
            <span className="block text-sm font-bold uppercase tracking-wide text-muted-foreground">Ferme</span>
            <span className="font-display text-2xl font-bold">{ferme.nom}</span>
            {ferme.commune && <span className="text-muted-foreground"> · {ferme.commune}</span>}
          </p>
          <fieldset
            id="champ-equipement"
            tabIndex={-1}
            aria-invalid={invalide("equipement")}
            aria-describedby="aide-equipements"
            className={"flex flex-col gap-1 rounded-xl border-2 p-3 focus-visible:outline-3 focus-visible:outline-ring " + (invalide("equipement") ? "border-destructive" : "border-border")}
          >
            <legend className="px-1 font-semibold">Robots concernés</legend>
            {eqsFerme.length > 1 && (
              <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border pb-2 font-semibold leading-snug">
                <input
                  type="checkbox"
                  className="bigcheck"
                  checked={!horsRobot && robotsSelectionnes.length === eqsFerme.length}
                  disabled={envoi}
                  onChange={(e) => setB((p) => ({ ...p, autre: false, equipementIds: e.target.checked ? eqsFerme.map((robot) => robot.id) : [] }))}
                />
                Tous les robots ({eqsFerme.length})
              </label>
            )}
            {eqsFerme.map((robot) => (
              <label key={robot.id} className="flex min-h-12 cursor-pointer items-center gap-3 leading-snug">
                <input
                  type="checkbox"
                  className="bigcheck shrink-0"
                  checked={!horsRobot && b.equipementIds.includes(robot.id)}
                  disabled={envoi}
                  onChange={(e) =>
                    setB((p) => ({
                      ...p,
                      autre: false,
                      equipementIds: e.target.checked ? [...new Set([...p.equipementIds, robot.id])] : p.equipementIds.filter((id) => id !== robot.id),
                    }))
                  }
                />
                <span className="min-w-0">
                  <span className="block font-semibold">{robot.nom}</span>
                  {libelleModele(robot) && <span className="block text-sm font-normal text-muted-foreground">{libelleModele(robot)}</span>}
                </span>
              </label>
            ))}
            <label className="mt-1 flex min-h-12 cursor-pointer items-center gap-3 border-t border-dashed border-border pt-2 font-semibold leading-snug">
              <input
                type="checkbox"
                className="bigcheck"
                checked={horsRobot}
                disabled={envoi}
                onChange={(e) => setB((p) => ({ ...p, autre: e.target.checked, equipementIds: e.target.checked ? [] : p.equipementIds }))}
              />
              {AUTRE_EQUIPEMENT}
            </label>
          </fieldset>
          <p id="aide-equipements" className="text-sm text-muted-foreground" role="status">
            {cibles.length > 1 ? `${cibles.length} robots cochés : une fiche identique sera créée pour chacun.` : "Vous pouvez cocher plusieurs robots. « Autre (hors robot) » se choisit seul."}
          </p>
          {invalide("equipement") && <p className="text-sm font-semibold text-destructive">Cochez au moins un robot ou « Autre (hors robot) ».</p>}
          {horsRobot && (
            <label className={etiquette}>
              <span>
                Précision <span className="font-normal text-muted-foreground">(facultatif)</span>
              </span>
              <input
                className="field font-normal"
                value={b.autreLibelle}
                onChange={(e) => maj("autreLibelle", e.target.value)}
                maxLength={AUTRE_LIBELLE_MAX}
                placeholder="Préciser si besoin : compresseur, tank, lavage, extérieur..."
              />
            </label>
          )}
        </section>

        <div role="radiogroup" aria-label="Type d'intervention" className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-primary bg-card p-1.5">
          {(["depannage", "preventif"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={b.type === t}
              onClick={() => maj("type", t)}
              className={
                "tap min-h-16 px-2 text-center leading-tight " +
                (b.type === t ? (t === "depannage" ? "tap-action" : "tap-primary") : "text-primary hover:bg-secondary")
              }
            >
              {LIBELLE_TYPE[t]}
            </button>
          ))}
        </div>

        <section className="panel flex flex-col gap-4 p-4">
          {!depannage && robotsSelectionnes.length > 0 && (
            <label className={etiquette}>
              Numéro de visite (cycle 1 à {VISITES_CYCLE})
              <select className="field font-normal" value={visite} onChange={(e) => maj("visite", Number(e.target.value))}>
                {Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1).map((n) => (
                  <option key={n} value={n}>
                    Visite {n}
                    {n === visiteProposee ? " (suite du cycle)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={etiquette}>
              Date
              <input id="champ-date" type="date" className="field font-normal" value={b.date} onChange={(e) => maj("date", e.target.value)} aria-invalid={invalide("date")} aria-required />
            </label>
            <label className={etiquette}>
              Nom du technicien
              <input
                className="field font-normal"
                value={b.technicien}
                onChange={(e) => maj("technicien", e.target.value)}
                autoComplete="name"
                id="champ-technicien"
                aria-invalid={invalide("technicien")}
                aria-required
              />
            </label>
          </div>

          {depannage && (
            <fieldset>
              <legend className="font-semibold">
                Temps passé <span className="font-normal text-muted-foreground">(ou heures de début et de fin, plus bas)</span>
              </legend>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={24}
                    className="field"
                    value={b.heures}
                    onChange={(e) => maj("heures", e.target.value)}
                    placeholder="0"
                    aria-label="Heures"
                    id="champ-heures"
                    aria-invalid={invalide("temps")}
                  />
                  <span className="font-semibold">heures</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={5}
                    className="field"
                    value={b.minutes}
                    onChange={(e) => maj("minutes", e.target.value)}
                    placeholder="0"
                    aria-label="Minutes"
                    aria-invalid={invalide("temps")}
                  />
                  <span className="font-semibold">minutes</span>
                </label>
              </div>
            </fieldset>
          )}

          <label className={etiquette}>
            Compte-rendu / Travaux effectués
            <textarea
              className="field min-h-40 font-normal"
              value={b.probleme}
              onChange={(e) => maj("probleme", e.target.value)}
              placeholder="Décris le problème constaté et les travaux effectués..."
              maxLength={10000}
              id="champ-compte-rendu"
              aria-invalid={invalide("compteRendu")}
              aria-required
            />
          </label>

          {!depannage && (
            <label className={etiquette}>
              Remarques spéciales maintenance
              <textarea className="field min-h-28 font-normal" value={b.remarques} onChange={(e) => maj("remarques", e.target.value)} />
            </label>
          )}
        </section>

        <section className="panel flex flex-col gap-3 p-4" aria-label="Astreinte et horaires">
          <h2 className="text-2xl font-bold">Astreinte / Horaires</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className={etiquette}>
              <span>
                Heure début <span className="font-normal text-muted-foreground">(option)</span>
              </span>
              <input type="time" className="field font-normal" value={b.heureDebut} onChange={(e) => maj("heureDebut", e.target.value)} />
            </label>
            <label className={etiquette}>
              <span>
                Heure fin <span className="font-normal text-muted-foreground">(option)</span>
              </span>
              <input type="time" className="field font-normal" value={b.heureFin} onChange={(e) => maj("heureFin", e.target.value)} />
            </label>
          </div>
          <label
            className={
              "flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 font-display text-xl font-bold " +
              (astreinte ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")
            }
          >
            Passer en astreinte
            <input type="checkbox" role="switch" className="bigcheck" checked={astreinte} onChange={(e) => maj("astreinte", e.target.checked)} />
          </label>
          {b.astreinte === null && astreinteAuto && <p className="text-sm text-muted-foreground">Coché automatiquement : samedi, dimanche, ou horaires hors 8h–17h. Vous pouvez le décocher.</p>}
          {astreinte && (
            <>
              <p className="font-semibold leading-snug" role="status">
                {explicationAstreinte(portions, heureDebut, heureFin)}
              </p>
              <label className={etiquette}>
                <span>
                  Motif sur la feuille d'astreinte <span className="font-normal text-muted-foreground">(optionnel)</span>
                </span>
                <input
                  className="field font-normal"
                  value={b.motifAstreinte}
                  onChange={(e) => maj("motifAstreinte", e.target.value)}
                  maxLength={200}
                  placeholder="Par défaut : le compte-rendu"
                />
                <span className="text-sm font-normal text-muted-foreground">La ligne reste modifiable ensuite dans « Astreinte ».</span>
              </label>
            </>
          )}
        </section>

        <section className="panel p-4">
          <h2 className="text-2xl font-bold">Pièces changées</h2>
          {garantie && <BandeauGarantie className="mt-3">{"Équipement sous garantie (< 1 an) — garder les pièces démontées pour retour constructeur éventuel."}</BandeauGarantie>}
          {garantiesDifferentes && <p className="mt-3 text-sm font-medium text-muted-foreground">Les robots cochés n'ont pas tous la même garantie : elle est appliquée automatiquement robot par robot, sauf si vous modifiez la case d'une pièce.</p>}
          <SelecteurPieces pieces={b.pieces} onChange={(pieces) => setB((p) => ({ ...p, pieces }))} garantie={garantie} />
        </section>

        <SelecteurPhotos photos={photos} onChange={setPhotos} onPreparation={setPreparation} disabled={envoi || !photosChargees} />

        {robotsSelectionnes.length > 0 && <section className="panel p-4">
          <label className={etiquette}>
            <span>
              À prévoir à la prochaine visite <span className="font-normal text-muted-foreground">(optionnel)</span>
            </span>
            <textarea
              className="field min-h-24 font-normal"
              value={b.aPrevoir}
              onChange={(e) => maj("aPrevoir", e.target.value)}
              placeholder="Ex: flexible hydraulique qui suinte, accumulateur à contrôler..."
              maxLength={1000}
            />
            <span className="text-sm font-normal text-muted-foreground">Restera épinglé sur la fiche de l'équipement jusqu'à ce qu'il soit marqué fait.</span>
          </label>
        </section>}

        {/* Toujours à portée de pouce, au-dessus de la barre basse : inutile de descendre en bas du formulaire. */}
        {!profil.inspection && (
          <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 lg:bottom-4 print:hidden">
            <div className="mx-auto w-full max-w-3xl px-4">
              <button
                type="submit"
                className="tap tap-primary pointer-events-auto min-h-16 w-full text-2xl shadow-[0_8px_24px_rgb(0_49_102/0.5)] ring-2 ring-primary-foreground/70 disabled:opacity-80"
                disabled={envoi || preparation || !photosChargees}
                aria-busy={envoi}
              >
                {envoi ? <Loader2 className="size-7 shrink-0 animate-spin" aria-hidden /> : <Check className="size-7 shrink-0" aria-hidden />}
                {envoi ? "Envoi…" : preparation ? "Préparation des photos…" : "Valider l'intervention"}
              </button>
            </div>
          </div>
        )}
        <button
          type="button"
          className="tap w-full text-muted-foreground underline underline-offset-4"
          onClick={() => {
            setB({ ...VIDE, date: aujourdhui(), technicien: profil.nomComplet, equipementIds: equipementId ? [equipementId] : [], autre: !equipementId, demande: crypto.randomUUID() });
            for (const p of photos) URL.revokeObjectURL(p.apercu);
            setPhotos([]);
            setRepris(false);
          }}
        >
          Vider le brouillon
        </button>
      </form>
      <QuestionClientPresent open={question} onOpenChange={setQuestion} onReponse={(present) => void envoyer(present)} />
    </Page>
  );
}
