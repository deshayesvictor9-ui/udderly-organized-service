import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CloudOff } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DicteeVocale } from "@/components/dictee-vocale";
import { Introuvable, Page, Retour } from "@/components/page";
import { SelecteurPhotos, type PhotoChoisie } from "@/components/photos";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { cleBrouillon as cle } from "@/lib/brouillon";
import { garderPhotosBrouillon, lirePhotosBrouillon } from "@/lib/photos-brouillon";
import { useHistoriqueDe, useStore } from "@/lib/store";
import { BandeauGarantie } from "@/components/garantie";
import {
  sousGarantie,
  astreinteDetectee,
  aujourdhui,
  dureeHoraire,
  explicationAstreinte,
  minutesDeHeure,
  segmentsAstreinte,
  completerDesignations,
  texteCompteRendu,
  LIBELLE_TYPE,
  prochaineVisite,
  VISITES_CYCLE,
  type Piece,
  type TypeIntervention,
} from "@/lib/traite";

export const Route = createFileRoute("/_authenticated/equipements/$equipementId_/intervention")({
  head: () => ({
    meta: [
      { title: "Nouvelle intervention — Lait's Track" },
      { name: "description", content: "Saisie d'un dépannage ou d'une maintenance préventive, avec les pièces changées." },
      { property: "og:title", content: "Nouvelle intervention — Lait's Track" },
      { property: "og:description", content: "Saisie d'un dépannage ou d'une maintenance préventive, avec les pièces changées." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NouvelleIntervention,
});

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
  /** Identifiant d'envoi : le même tant que le brouillon n'est pas enregistré, pour ne jamais doubler. */
  demande: string;
  /** Un envoi a échoué (pas de réseau) : le rapport est signalé « en attente » sur l'accueil. */
  nonEnvoye?: boolean;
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
  demande: "",
};

function NouvelleIntervention() {
  const { equipementId } = Route.useParams();
  const { equipements, fermes, ajouterIntervention, envoyerPhoto, profil, catalogue } = useStore();
  // Numéro de visite proposé : calculé sur tout l'historique du robot, pas seulement les 12 derniers mois.
  const { interventions } = useHistoriqueDe([equipementId]);
  const navigate = useNavigate();
  const [b, setB] = useState<Brouillon>(VIDE);
  const [charge, setCharge] = useState(false);
  const [repris, setRepris] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Les photos du brouillon sont gardées à part sur l'appareil et partent à l'enregistrement.
  const [photos, setPhotos] = useState<PhotoChoisie[]>([]);
  const [photosChargees, setPhotosChargees] = useState(false);
  const [preparation, setPreparation] = useState(false);

  useEffect(() => {
    let actif = true;
    setPhotosChargees(false);
    void lirePhotosBrouillon(cle(equipementId)).then((gardees) => {
      if (!actif) return;
      setPhotos(gardees.map((p) => ({ ...p, apercu: URL.createObjectURL(p.image) })));
      setPhotosChargees(true);
    });
    return () => {
      actif = false;
    };
  }, [equipementId]);

  useEffect(() => {
    if (!photosChargees || !charge) return;
    void garderPhotosBrouillon(cle(equipementId), photos);
  }, [photos, photosChargees, charge, equipementId]);
  // Reprise du brouillon enregistré sur l'appareil.
  useEffect(() => {
    let depart: Brouillon = { ...VIDE, date: aujourdhui(), technicien: profil.nomComplet };
    try {
      const brut = window.localStorage.getItem(cle(equipementId));
      if (brut) {
        depart = { ...depart, ...(JSON.parse(brut) as Partial<Brouillon>) };
        // Les brouillons d'avant la base utilisaient un autre libellé interne.
        if (depart.type !== "depannage") depart.type = "preventif";
        if (!depart.technicien) depart.technicien = profil.nomComplet;
        if (typeof depart.demande !== "string") depart.demande = "";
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
  }, [equipementId]);

  // Sauvegarde automatique à chaque modification.
  useEffect(() => {
    if (!charge) return;
    try {
      window.localStorage.setItem(cle(equipementId), JSON.stringify(b));
    } catch {
      // Stockage indisponible : la saisie reste à l'écran.
    }
  }, [b, charge, equipementId]);

  const eq = equipements.find((e) => e.id === equipementId);
  if (!eq) return <Introuvable quoi="Équipement" />;
  const ferme = fermes.find((f) => f.id === eq.fermeId);
  const depannage = b.type === "depannage";
  // Cycle préventif : le prochain kit de la ferme s'il est connu, sinon dernière visite + 1 ; le technicien peut choisir un autre numéro.
  // Entretien de la ferme déjà enregistré ce jour-là (autre robot de la même ferme) : même kit, le cycle n'avance pas deux fois.
  const memeEntretien = ferme?.dernierKit && ferme.dernierEntretien === (b.date || aujourdhui()) ? ferme.dernierKit : null;
  const visiteProposee = memeEntretien ?? ferme?.prochainKit ?? prochaineVisite(interventions);
  const visite = b.visite && b.visite >= 1 && b.visite <= VISITES_CYCLE ? b.visite : visiteProposee;

  // Astreinte : détectée d'après le jour et les heures, mais le technicien garde la main sur l'interrupteur.
  const heureDebut = minutesDeHeure(b.heureDebut) !== null ? b.heureDebut : null;
  const heureFin = minutesDeHeure(b.heureFin) !== null ? b.heureFin : null;
  const dureeSaisie = (Number(b.heures) || 0) * 60 + (Number(b.minutes) || 0);
  const dureeRetenue = depannage ? dureeSaisie || (dureeHoraire(heureDebut, heureFin) ?? 0) : null;
  const astreinteAuto = astreinteDetectee(b.date || aujourdhui(), heureDebut, heureFin);
  const astreinte = b.astreinte ?? astreinteAuto;
  const portions = astreinte ? segmentsAstreinte(b.date || aujourdhui(), heureDebut, heureFin, dureeRetenue) : [];

  // Garantie constructeur : jugée à la date de l'intervention ; chaque pièce la suit tant que sa case n'a pas été touchée.
  const garantie = sousGarantie(eq.miseEnRoute, b.date || aujourdhui());

  const maj = <K extends keyof Brouillon>(champ: K, valeur: Brouillon[K]) => setB((p) => ({ ...p, [champ]: valeur }));
  function effacer() {
    try {
      window.localStorage.removeItem(cle(equipementId));
    } catch {
      // rien à effacer
    }
  }

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    setEnvoi(true);
    let enregistree = "";
    try {
      // Une photo déjà envoyée lors d'un essai précédent n'est pas renvoyée.
      const chemins: string[] = [];
      let envoyees = photos;
      for (const p of photos) {
        const chemin = p.chemin ?? (await envoyerPhoto(p.image));
        chemins.push(chemin);
        envoyees = envoyees.map((x) => (x.id === p.id ? { ...x, chemin } : x));
        setPhotos(envoyees);
      }
      enregistree = await ajouterIntervention({
        equipementId,
        date: b.date || aujourdhui(),
        type: b.type,
        technicien: b.technicien.trim(),
        // Sans temps passé saisi, les heures de début et de fin donnent la durée.
        dureeMinutes: dureeRetenue,
        // Un seul compte-rendu, rangé dans le champ principal ; les « travaux » séparés restent vides.
        probleme: b.probleme.trim(),
        travaux: "",
        remarques: depannage ? "" : b.remarques.trim(),
        pieces: b.pieces
          .filter((p) => p.reference.trim())
          .map((p) => ({ ...p, reference: p.reference.trim(), designation: p.designation.trim(), quantite: Math.max(1, p.quantite || 1), sousGarantie: p.sousGarantie ?? garantie })),
        numeroVisite: depannage ? null : visite,
        photos: chemins,
        aPrevoir: b.aPrevoir.trim(),
        astreinte,
        heureDebut,
        heureFin,
        motifAstreinte: (b.motifAstreinte.trim() || b.probleme.trim()).slice(0, 200),
        demande: b.demande,
      });
    } catch {
      // Le brouillon reste sur l'appareil : rien n'est perdu.
      toast.error("Pas de réseau ? L'intervention n'a pas été envoyée. Votre brouillon est conservé, réessayez plus tard.");
      setB((p) => ({ ...p, nonEnvoye: true }));
      setEnvoi(false);
      return;
    }
    effacer();
    void garderPhotosBrouillon(cle(equipementId), []);
    for (const p of photos) URL.revokeObjectURL(p.apercu);
    setCharge(false);
    // Même travail sur le robot voisin : la copie se propose tout de suite.
    const autres = equipements.some((x) => x.fermeId === eq?.fermeId && x.id !== equipementId);
    if (autres && enregistree) {
      const id = enregistree;
      toast.success("Intervention enregistrée", {
        duration: 15000,
        action: { label: "Dupliquer sur un autre robot", onClick: () => void navigate({ to: "/equipements/$equipementId", params: { equipementId }, search: { dupliquer: id } }) },
      });
    } else toast.success("Intervention enregistrée");
    void navigate({ to: "/equipements/$equipementId", params: { equipementId } });
  }

  const etiquette = "flex flex-col gap-1.5 font-semibold";

  return (
    <Page>
      <Retour to="/equipements/$equipementId" params={{ equipementId }} label={eq.nom} />
      <h1 className="text-4xl font-bold leading-tight">Nouvelle intervention</h1>
      <p className="text-lg text-muted-foreground">
        {eq.nom} · {ferme?.nom}
      </p>

      <p className="mt-3 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm font-medium" aria-live="polite">
        <CloudOff className="size-5 shrink-0" aria-hidden />
        {b.nonEnvoye ? "Ce rapport n'a pas encore été envoyé : relisez-le puis appuyez sur Enregistrer. " : repris ? "Brouillon repris. " : ""}Brouillon enregistré automatiquement sur cet appareil, même sans réseau.
      </p>

      <DicteeVocale
        onChamps={(champs) => {
          // Pré-remplissage seulement : rien n'est enregistré tant que le technicien ne valide pas.
          const pieces = completerDesignations(champs.pieces, catalogue);
          setB((p) => ({ ...p, ...champs, travaux: "", pieces: pieces.length > 0 ? pieces : p.pieces }));
          toast.success("Rapport pré-rempli. Relisez, corrigez si besoin, puis enregistrez.");
        }}
      />

      <form onSubmit={enregistrer} className="mt-4 flex flex-col gap-5">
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
          {!depannage && (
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
              <input type="date" className="field font-normal" value={b.date} onChange={(e) => maj("date", e.target.value)} required />
            </label>
            <label className={etiquette}>
              Nom du technicien
              <input
                className="field font-normal"
                value={b.technicien}
                onChange={(e) => maj("technicien", e.target.value)}
                autoComplete="name"
                required
              />
            </label>
          </div>

          {depannage && (
            <fieldset>
              <legend className="font-semibold">Temps passé</legend>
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
              required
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
          <SelecteurPieces pieces={b.pieces} onChange={(pieces) => setB((p) => ({ ...p, pieces }))} garantie={garantie} />
        </section>

        <SelecteurPhotos photos={photos} onChange={setPhotos} onPreparation={setPreparation} disabled={envoi || !photosChargees} />

        <section className="panel p-4">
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
        </section>

        <button type="submit" className="tap tap-action min-h-18 w-full text-2xl" disabled={envoi || preparation || !photosChargees}>
          {envoi ? "Envoi…" : preparation ? "Préparation des photos…" : "Enregistrer l'intervention"}
        </button>
        <button
          type="button"
          className="tap w-full text-muted-foreground underline underline-offset-4"
          onClick={() => {
            setB({ ...VIDE, date: aujourdhui(), technicien: profil.nomComplet, demande: crypto.randomUUID() });
            for (const p of photos) URL.revokeObjectURL(p.apercu);
            setPhotos([]);
            setRepris(false);
          }}
        >
          Vider le brouillon
        </button>
      </form>
    </Page>
  );
}
