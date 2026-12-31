import { ContenuKitV300 } from "@/components/contenu-kit";
import { ChoixTechnicien } from "@/components/choix-technicien";
import { kitPourEquipement } from "@/lib/kits-v300";
import { TempsTrajetAstreinte } from "@/components/astreinte";
import { messageErreurModification } from "@/lib/traite";
import { ChampHeure } from "@/components/champ-heure";
import { Loader2, Pencil, ShieldCheck, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChoixRobots } from "@/components/choix-robots";
import { ChoixClientPresent } from "@/components/client-present";
import { DepannageHorsRobot, useSousSeuil } from "@/components/facturation";
import { PhotosIntervention, SelecteurPhotos, type PhotoChoisie } from "@/components/photos";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { useARedonner } from "@/lib/a-redonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SaisieModification } from "@/lib/interventions.functions";
import { useHistoriqueDe, useStore } from "@/lib/store";
import {
  robotsAProposer,
  AUTRE_EQUIPEMENT,
  champsManquants,
  fermeIdDe,
  LIBELLE_CHAMP,
  avecAutre,
  piecesAEnregistrer,
  avecEmprunts,
  empruntsDe,
  robotsDe,
  tableRemplacements,
  nomEquipementDe,
  astreinteDetectee,
  reconnaitreHeure,
  dureeHoraire,
  explicationAstreinte,
  formatDate,
  LIBELLE_TYPE,
  minutesDeHeure,
  peutModifierIntervention,
  segmentsAstreinte,
  piecesDesCibles,
  sousGarantie,
  texteCompteRendu,
  VISITES_CYCLE,
  PHOTOS_MAX,
  DEJA_ENREGISTRE,
  FACTURE_VIDE,
  factureAEnregistrer,
  saisieFacture,
  toutEffectif,
  reporterAjout,
  LONGUEUR_MAX_COMPTE_RENDU,
  LONGUEUR_MAX_REMARQUES,
  type AjoutEnAttente,
  type SaisieEditable,
  type ChampObligatoire,
  type ContextePieces,
  type Intervention,
} from "@/lib/traite";

const LIBELLE = "flex min-w-0 flex-col gap-0.5 text-xs font-semibold text-muted-foreground";
const SECTION = "text-xs font-bold uppercase tracking-wide text-muted-foreground";

type Saisie = SaisieEditable;

/** Brouillon d'un rapport déjà arrivé avant une coupure : ce qu'il apporte est reporté dans la modification. */
export type RepriseModification = {
  ajout: AjoutEnAttente;
  photos: PhotoChoisie[];
  onEnregistre: (m: SaisieModification) => void;
  onFermer: () => void;
};

function depuis(i: Intervention): Saisie {
  const duree = i.dureeMinutes ?? 0;
  const robots = robotsDe(i);
  const precision = i.autreLibelle?.trim() ?? "";
  return {
    technicien: i.technicien,
    equipementIds: robots,
    autre: avecAutre(i),
    // Le libellé par défaut enregistré quand « Autre » accompagne des robots n'est pas une précision saisie.
    autreLibelle: robots.length > 0 && precision === AUTRE_EQUIPEMENT ? "" : precision,
    type: i.type,
    date: i.date,
    heures: duree > 0 ? String(Math.floor(duree / 60)) : "",
    minutes: duree > 0 ? String(duree % 60) : "",
    compteRendu: texteCompteRendu(i),
    remarques: i.remarques,
    // Sans numéro enregistré, le champ reste vide : en proposer un relancerait le cycle des kits de la ferme.
    visite: i.numeroVisite ?? null,
    heureDebut: (i.heureDebut ?? "").slice(0, 5),
    heureFin: (i.heureFin ?? "").slice(0, 5),
    astreinte: i.astreinte,
    trajetMinutes: i.trajetMinutes ?? 0,
    pieces: i.pieces.map((p) => ({ ...p })),
    photosGardees: [...i.photos],
    clientPresent: i.clientPresent ?? null,
    // Un rapport enregistré sans facturation (ancien, préventif) n'en reçoit pas à la correction.
    ...(typeof i.toutFacturer === "boolean" ? { facture: saisieFacture(i) } : {}),
  };
}

/**
 * Bouton « Modifier » d'une intervention : affiché uniquement à son auteur (jamais en consultation Super-Admin),
 * et la règle est revérifiée par le serveur à l'enregistrement. La suppression reste réservée aux admins, à part.
 * Même présentation compacte et mêmes règles (robots, robot par pièce, pièce de moins d'un an) qu'à la création.
 */
export function BoutonModifierIntervention({ intervention: i, className = "", reprise }: { intervention: Intervention; className?: string; /** Ouvre directement la modification avec l'ajout du brouillon, sans bouton. */ reprise?: RepriseModification }) {
  const { profil, tousEquipements, catalogue, modifierIntervention, envoyerPhoto } = useStore({ catalogue: true });
  const [ouvert, setOuvert] = useState(false);
  const [s, setS] = useState<Saisie>(() => depuis(i));
  const [nouvelles, setNouvelles] = useState<PhotoChoisie[]>([]);
  const [preparation, setPreparation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [signale, setSignale] = useState(false);
  // Saisie telle qu'à l'ouverture : sert à savoir si quelque chose a été modifié avant de fermer.
  const [depart, setDepart] = useState("");
  const [abandon, setAbandon] = useState(false);
  // Version du rapport affiché à l'ouverture, et identifiant de cette saisie : un collègue n'est jamais écrasé,
  // et un second essai après une coupure reste accepté.
  const [version, setVersion] = useState<{ revision: number | null; envoiId: string }>({ revision: null, envoiId: "" });
  const [reportes, setReportes] = useState<string[]>([]);
  const [photosDepart, setPhotosDepart] = useState("");
  const [photosEcartees, setPhotosEcartees] = useState(0);
  // Pièces empruntées à un collègue : relues à l'ouverture ; si la liste est indisponible, la modification n'y touche pas.
  const prets = useARedonner();
  const [pretsLus, setPretsLus] = useState(false);
  // Historique complet des robots cochés : il sert à repérer une pièce déjà posée il y a moins d'un an.
  const { interventions: historique } = useHistoriqueDe(s.equipementIds, ouvert);
  const remplacements = useMemo(() => tableRemplacements(catalogue), [catalogue]);
  // Rapport enregistré avec facturation, ou reprise d'un envoi interrompu qui en portait une.
  const avecFacturation = s.facture !== undefined;
  const facturer = avecFacturation && s.type !== "conseil_performance";
  const { sousSeuil, verifier: verifierSousSeuil } = useSousSeuil(s.pieces, ouvert && facturer);
  // Reprise : la modification s'ouvre d'elle-même, une seule fois.
  useEffect(() => {
    if (reprise && peutModifierIntervention(profil, i)) ouvrir();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!peutModifierIntervention(profil, i)) return null;

  const origine = i.equipementId ? tousEquipements.find((e) => e.id === i.equipementId) : undefined;
  const fermeId = fermeIdDe(i, origine);
  // Les robots en service, plus ceux déjà portés par la fiche même supprimés depuis : une correction ne les perd pas.
  const eqsFerme = fermeId ? robotsAProposer(tousEquipements.filter((e) => e.fermeId === fermeId), [...robotsDe(i), ...s.equipementIds]) : [];
  const robots = eqsFerme.filter((e) => s.equipementIds.includes(e.id));
  const premier = robots[0] ?? null;
  const depannage = s.type === "depannage";
  // Conseil de performance : ni pièces, ni astreinte, ni visite, ni « client présent » ; le type ne change pas.
  const conseil = i.type === "conseil_performance";
  const maj = <K extends keyof Saisie>(champ: K, valeur: Saisie[K]) => setS((p) => ({ ...p, [champ]: valeur }));
  // Heures tapées au clavier : « 1830 » ou « 8h30 » valent 18:30 et 08:30.
  const heureDebut = reconnaitreHeure(s.heureDebut) ?? "";
  const heureFin = reconnaitreHeure(s.heureFin) ?? "";
  const dureeSaisie = (Number(s.heures) || 0) * 60 + (Number(s.minutes) || 0);
  // Durée gardée pour les deux types : celle d'un préventif n'est jamais effacée par une simple correction.
  const duree = dureeSaisie || (dureeHoraire(heureDebut || null, heureFin || null) ?? 0) || (depannage ? 0 : null);
  const astreinte = !conseil && (s.astreinte ?? astreinteDetectee(s.date, heureDebut || null, heureFin || null));
  // L'intervention modifiée est exclue de la recherche d'une pose de moins d'un an.
  const facture = s.facture ?? FACTURE_VIDE;
  const toutFacturer = toutEffectif(facture);
  const contexte: ContextePieces = { robots, autre: s.autre, date: s.date, historique, exclureId: i.id, remplacements, ...(facturer ? { facturation: { toutFacturer, dureeComptee: toutFacturer && (depannage || (duree ?? 0) > 0), sousSeuil } } : {}) };
  const sousGarantieConstructeur = robots.filter((e) => sousGarantie(e.miseEnRoute, s.date));

  function ouvrir() {
    const base = depuis(i);
    const enregistree = prets.disponible ? { ...base, pieces: avecEmprunts(base.pieces, prets.lignes.filter((l) => l.interventionId === i.id)) } : base;
    const report = reprise ? reporterAjout(enregistree, reprise.ajout) : null;
    const initiale = report?.saisie ?? enregistree;
    // Photos du brouillon pas encore sur le rapport, dans la limite autorisée.
    const enPlus = reprise ? reprise.photos.filter((p) => !p.chemin || !i.photos.includes(p.chemin)) : [];
    const gardees = enPlus.slice(0, Math.max(0, PHOTOS_MAX - i.photos.length));
    setReportes([...(report?.reportes ?? []), ...(gardees.length > 0 ? ["photos"] : [])]);
    setPhotosEcartees(enPlus.length - gardees.length);
    setPhotosDepart(gardees.map((p) => p.id).join());
    setS(initiale);
    setVersion({ revision: i.revision ?? null, envoiId: crypto.randomUUID() });
    setDepart(JSON.stringify(initiale));
    setAbandon(false);
    setPretsLus(prets.disponible);
    setNouvelles(gardees);
    setSignale(false);
    setOuvert(true);
  }
  function fermer() {
    // Les aperçus venus du brouillon restent affichés par le formulaire : ils ne sont pas libérés ici.
    for (const p of nouvelles) if (!reprise?.photos.some((r) => r.apercu === p.apercu)) URL.revokeObjectURL(p.apercu);
    setNouvelles([]);
    setAbandon(false);
    setOuvert(false);
    reprise?.onFermer();
  }
  const modifie = nouvelles.map((p) => p.id).join() !== photosDepart || JSON.stringify(s) !== depart;
  /** Fermeture demandée (appui à côté, croix, Échap) : avec une saisie en cours, une confirmation évite de tout perdre. */
  function demanderFermeture() {
    if (envoi) return;
    if (modifie) setAbandon(true);
    else fermer();
  }

  // Mêmes champs obligatoires qu'à la création. Le temps passé n'est exigé que si le rapport en portait déjà un :
  // corriger une faute sur un ancien rapport sans durée ne doit pas obliger à en inventer une.
  const sansTemps = !depannage || (!i.dureeMinutes && !(i.heureDebut && i.heureFin));
  // « Client présent » : exigé sauf sur un rapport d'avant cette question, qui peut rester sans réponse.
  const sansReponse = typeof i.clientPresent !== "boolean";
  const absents = champsManquants({
    type: s.type,
    technicien: s.technicien || i.technicien || "-",
    date: s.date,
    ferme: true,
    equipement: robots.length > 0 || s.autre,
    dureeMinutes: sansTemps ? 1 : (duree ?? 0),
    heureDebut: heureDebut || null,
    heureFin: heureFin || null,
    compteRendu: s.compteRendu,
    clientPresent: conseil || sansReponse ? (s.clientPresent ?? false) : s.clientPresent,
    // Heures d'astreinte obligatoires, sauf sur un ancien rapport déjà en astreinte sans heures, corrigé sans y toucher.
    astreinte: astreinte && !(i.astreinte && !i.heureDebut && !i.heureFin && !s.heureDebut.trim() && !s.heureFin.trim()),
  });
  const invalide = (champ: ChampObligatoire) => signale && absents.includes(champ);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (envoi) return;
    setSignale(true);
    const premierAbsent = absents[0];
    if (premierAbsent) {
      toast.error(`Il manque : ${absents.map((c) => LIBELLE_CHAMP[c]).join(", ")}.`, { id: "champs-manquants" });
      const champ = document.getElementById(`modif-${premierAbsent}`);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      return;
    }
    if (!conseil && s.pieces.some(p => !p.reference.trim())) { toast.error("Renseignez la référence de chaque pièce ou supprimez sa ligne avant l’envoi."); return; }
    setEnvoi(true);
    try {
      // Une photo déjà envoyée lors d'un essai précédent n'est pas renvoyée.
      const chemins: string[] = [];
      let envoyees = nouvelles;
      for (const p of nouvelles) {
        const chemin = p.chemin ?? (await envoyerPhoto(p.image));
        chemins.push(chemin);
        envoyees = envoyees.map((x) => (x.id === p.id ? { ...x, chemin } : x));
        setNouvelles(envoyees);
      }
      const saisie: SaisieModification = {
        id: i.id,
        // Envoyé seulement s'il a été changé : sinon le nom enregistré ne bouge pas.
        ...(s.technicien && s.technicien !== i.technicien ? { technicien: s.technicien } : {}),
        equipementIds: robots.map((r) => r.id),
        autre: s.autre,
        autreLibelle: s.autre ? s.autreLibelle.trim() : "",
        date: s.date,
        type: s.type,
        dureeMinutes: duree,
        compteRendu: s.compteRendu.trim(),
        clientPresent: conseil ? null : s.clientPresent,
        remarques: depannage || conseil ? "" : s.remarques.trim(),
        numeroVisite: depannage || conseil || !premier ? null : s.visite,
        astreinte,
        trajetMinutes: astreinte ? s.trajetMinutes ?? 0 : 0,
        heureDebut: conseil ? "" : heureDebut,
        heureFin: conseil ? "" : heureFin,
        motif: s.compteRendu.trim().slice(0, 200),
        photos: [...s.photosGardees, ...chemins],
        pieces: conseil ? [] : piecesAEnregistrer(s.pieces, facturer ? { ...contexte, facturation: { toutFacturer, dureeComptee: toutFacturer && (depannage || (duree ?? 0) > 0), sousSeuil: await verifierSousSeuil() } } : contexte),
        // Rapport sans facturation : rien n'est envoyé, il reste comme il est.
        ...(avecFacturation ? { facturation: facturer ? factureAEnregistrer(facture, toutFacturer) : null } : {}),
        emprunts: !conseil && pretsLus ? empruntsDe(s.pieces) : null,
        ...version,
      };
      await modifierIntervention(saisie);
      toast.success("Intervention modifiée");
      if (reprise) {
        setOuvert(false);
        reprise.onEnregistre(saisie);
      } else fermer();
    } catch (err) {
      toast.error(messageErreurModification(err));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <>
      {!reprise && (
        <button type="button" className={"tap tap-primary w-full " + className} onClick={ouvrir}>
          <Pencil className="size-6 shrink-0" aria-hidden />
          Modifier
        </button>
      )}
      <Dialog open={ouvert} onOpenChange={(o) => (o ? setOuvert(true) : demanderFermeture())}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 p-0 sm:max-w-2xl">
          <DialogHeader className="border-b border-border px-4 py-3 pr-12 text-left">
            <DialogTitle className="font-display text-xl">Modifier l'intervention</DialogTitle>
            <DialogDescription className="text-sm">
              {nomEquipementDe(i, origine, (id) => tousEquipements.find((e) => e.id === id)?.nom)} · intervention du {formatDate(i.date)}. Vous seul pouvez modifier ce rapport.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={enregistrer} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
              {reprise && (
                <div role="alert" className="rounded-xl border-2 border-warning bg-warning-soft p-3 text-sm font-semibold leading-snug text-warning-soft-foreground">
                  <p className="font-bold">{DEJA_ENREGISTRE}.</p>
                  <p>{reportes.length > 0 ? `Votre ajout est reporté ci-dessous (${reportes.join(", ")}) : vérifiez puis validez.` : "Il contient déjà votre saisie : vérifiez puis validez."}</p>
                  {photosEcartees > 0 && <p>{photosEcartees > 1 ? `${photosEcartees} photos n'ont pas pu être ajoutées` : "1 photo n'a pas pu être ajoutée"} : {PHOTOS_MAX} au maximum.</p>}
                </div>
              )}
              <ChoixRobots
                id="modif-equipement"
                robots={eqsFerme}
                coches={s.equipementIds}
                autre={s.autre}
                autreLibelle={s.autreLibelle}
                onChange={({ coches, autre }) => setS((p) => ({ ...p, equipementIds: coches, autre, pieces: piecesDesCibles(p.pieces, coches, autre) }))}
                onLibelle={(libelle) => maj("autreLibelle", libelle)}
                invalide={invalide("equipement")}
                disabled={envoi}
              />

              {conseil ? (
                <p className="rounded-lg bg-success px-3 py-1.5 text-center text-sm font-bold text-success-foreground">{LIBELLE_TYPE.conseil_performance}</p>
              ) : <div role="radiogroup" aria-label="Type d'intervention" className="grid grid-cols-2 gap-1 rounded-lg border-2 border-primary bg-card p-1">
                {(["depannage", "preventif"] as const).map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={s.type === t} onClick={() => maj("type", t)} className={"tap-sm min-h-9 " + (s.type === t ? (t === "depannage" ? "tap-action" : "tap-primary") : "text-primary hover:bg-secondary")}>
                    {LIBELLE_TYPE[t]}
                  </button>
                ))}
              </div>}


              <div className="grid grid-cols-2 gap-2">
                <label className={LIBELLE}>
                  Date
                  <input id="modif-date" type="date" className="field-sm text-foreground" value={s.date} onChange={(e) => maj("date", e.target.value)} aria-invalid={invalide("date")} aria-required />
                </label>
                <fieldset className={LIBELLE}>
                  <legend className="contents">Temps passé{sansTemps ? " (optionnel)" : ""}</legend>
                  <div className="grid grid-cols-2 gap-1">
                    <span className="relative">
                      <input type="number" inputMode="numeric" min={0} max={24} className="field-sm pr-6 text-foreground" value={s.heures} onChange={(e) => maj("heures", e.target.value)} placeholder="0" aria-label="Heures" id="modif-temps" aria-invalid={invalide("temps")} />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden>
                        h
                      </span>
                    </span>
                    <span className="relative">
                      <input type="number" inputMode="numeric" min={0} max={59} className="field-sm pr-8 text-foreground" value={s.minutes} onChange={(e) => maj("minutes", e.target.value)} placeholder="0" aria-label="Minutes" aria-invalid={invalide("temps")} />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden>
                        min
                      </span>
                    </span>
                  </div>
                </fieldset>
              </div>
              {!depannage && !conseil && premier && (
                <label className={LIBELLE}>
                  Numéro de visite (cycle 1 à {VISITES_CYCLE})
                  <select className="field-sm text-foreground" value={s.visite ?? ""} onChange={(e) => maj("visite", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">Aucun numéro</option>
                    {Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1).map((n) => (
                      <option key={n} value={n}>
                        Visite {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {!depannage && !conseil && premier && (() => {
                const kit = kitPourEquipement(premier.modele, s.visite);
                return kit ? <ContenuKitV300 kit={kit} options={premier.options ?? []} apercu /> : null;
              })()}

              <label className={LIBELLE}>
                {conseil ? "Conseils effectués" : "Compte-rendu / Travaux effectués"}
                <textarea
                  className="field-sm min-h-28 text-foreground"
                  value={s.compteRendu}
                  onChange={(e) => maj("compteRendu", e.target.value)}
                  placeholder="Problème constaté et travaux effectués…"
                  maxLength={LONGUEUR_MAX_COMPTE_RENDU}
                  id="modif-compteRendu"
                  aria-invalid={invalide("compteRendu")}
                  aria-required
                />
              </label>

              {!conseil && <ChoixClientPresent id="modif-clientPresent" valeur={s.clientPresent} onChange={(present) => maj("clientPresent", present)} invalide={invalide("clientPresent")} optionnel={sansReponse} compact />}

              {!conseil && <section className="panel p-3" aria-labelledby="modif-titre-pieces">
                <h3 id="modif-titre-pieces" className={SECTION}>
                  Pièces remplacées{s.pieces.length > 0 ? ` (${s.pieces.length})` : ""}
                </h3>
                {sousGarantieConstructeur.length > 0 && (
                  <p role="status" className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-warranty bg-warranty-soft px-2 py-1.5 text-xs font-semibold leading-snug text-warranty-soft-foreground">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>Sous garantie constructeur : {sousGarantieConstructeur.map((e) => e.nom).join(", ")}. Gardez les pièces démontées.</span>
                  </p>
                )}
                <SelecteurPieces pieces={s.pieces} onChange={(pieces) => maj("pieces", pieces)} garantie={false} prefixe="modif-piece" contexte={contexte} />
              </section>}

              {facturer && !toutFacturer && <DepannageHorsRobot saisie={facture} onChange={(f) => maj("facture", f)} />}

              {s.photosGardees.length > 0 && (
                <section className="panel p-3">
                  <h3 className={SECTION}>Photos enregistrées ({s.photosGardees.length})</h3>
                  <div className="mt-2">
                    <PhotosIntervention chemins={s.photosGardees} />
                  </div>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {s.photosGardees.map((chemin, n) => (
                      <li key={chemin}>
                        <button type="button" className="tap-sm border-2 border-destructive text-destructive hover:bg-destructive/10" onClick={() => maj("photosGardees", s.photosGardees.filter((c) => c !== chemin))}>
                          <X className="size-4 shrink-0" aria-hidden />
                          Retirer la photo {n + 1}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <SelecteurPhotos photos={nouvelles} onChange={setNouvelles} onPreparation={setPreparation} disabled={envoi} dejaPrises={s.photosGardees.length} />

              {!depannage && !conseil && (
                <label className={LIBELLE}>
                  Remarques complémentaires (maintenance)
                  <textarea className="field-sm min-h-16 text-foreground" value={s.remarques} onChange={(e) => maj("remarques", e.target.value)} maxLength={LONGUEUR_MAX_REMARQUES} />
                </label>
              )}

              {!conseil && <div className="flex flex-col gap-1.5">
                <label className={"flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg border-2 px-2.5 py-1 text-sm font-bold " + (astreinte ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")}>
                  Intervention en astreinte
                  <input type="checkbox" role="switch" className="size-6 shrink-0 cursor-pointer accent-primary" checked={astreinte} onChange={(e) => maj("astreinte", e.target.checked)} />
                </label>
                {/* Les heures ne servent qu'à l'astreinte ; celles d'un ancien rapport restent visibles pour ne rien perdre. */}
                {(astreinte || s.heureDebut || s.heureFin) && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className={LIBELLE}>
                      Heure début
                      <ChampHeure id="modif-heuresAstreinte" className="field-sm text-foreground" value={s.heureDebut} onChange={(h) => maj("heureDebut", h)} invalide={invalide("heuresAstreinte") && !heureDebut} />
                    </label>
                    <label className={LIBELLE}>
                      Heure fin
                      <ChampHeure className="field-sm text-foreground" value={s.heureFin} onChange={(h) => maj("heureFin", h)} invalide={invalide("heuresAstreinte") && !heureFin} />
                    </label>
                  </div>
                )}
                {invalide("heuresAstreinte") && (
                  <p role="alert" className="text-sm font-semibold text-destructive-text">
                    Renseignez l'heure de début et l'heure de fin de l'astreinte (ex. 1830), ou décochez « Intervention en astreinte ».
                  </p>
                )}
                {astreinte && <TempsTrajetAstreinte minutes={s.trajetMinutes ?? 0} onChange={(m) => maj("trajetMinutes", m)} />}
                {astreinte && (
                  <p className="text-sm font-semibold leading-snug" role="status">
                    {explicationAstreinte(segmentsAstreinte(s.date, heureDebut || null, heureFin || null, duree), heureDebut || null, heureFin || null, s.trajetMinutes ?? 0)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">Si vous changez l'astreinte, les horaires ou la date, les lignes de la feuille d'astreinte liées sont recalculées.</p>
              </div>}

              <label className={LIBELLE}>
                Technicien
                <ChoixTechnicien id="modif-technicien" valeur={s.technicien ?? ""} onChange={(nom) => maj("technicien", nom)} />
              </label>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border bg-card p-3">
              <button type="button" className="tap tap-outline w-full" onClick={fermer} disabled={envoi}>
                Annuler
              </button>
              <button type="submit" className="tap tap-primary w-full shadow-[0_6px_18px_rgb(0_49_102/0.4)] disabled:opacity-80" disabled={envoi || preparation} aria-busy={envoi}>
                {envoi && <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden />}
                {envoi ? "Enregistrement…" : preparation ? "Préparation…" : "Valider"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={abandon} onOpenChange={setAbandon}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Fermer sans enregistrer ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base text-foreground">Vos modifications sur cette intervention ne sont pas enregistrées. Si vous fermez, elles seront perdues.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="tap tap-primary">Continuer la modification</AlertDialogCancel>
            <AlertDialogAction className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={fermer}>
              Fermer sans enregistrer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
