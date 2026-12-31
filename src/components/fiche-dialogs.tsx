import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEcritureOptitraite } from "@/components/optitraite";
import { useStore } from "@/lib/store";
import { Minus, Plus, Trash2, TriangleAlert } from "lucide-react";
import { ChampsIdentite, ChoixGeneration, ChoixModele, ChoixOptions, ChoixOrientation, Pastille } from "@/components/identite-technique";
import { ajouterMois, doublonsEquipement, nomRobotLibre, CATEGORIES, INTERVALLE_PREVENTIF_MOIS, NOMS_RAPIDES, generationDepuisDate, generationPourModele, modeleSelonDate, robotSuivant, type Categorie, type Equipement, type Ferme, type IdentiteTechnique, type OptionEquipement, type RobotSaisi } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const ECHEC = "Enregistrement impossible. Vérifiez le réseau et réessayez.";

type Ouverture = { open: boolean; onOpenChange: (o: boolean) => void };

/** Création d'une ferme, ou modification quand `ferme` est fourni. */
export function FermeDialog({ open, onOpenChange, ferme, onCreee }: Ouverture & { ferme?: Ferme; onCreee?: (id: string) => void }) {
  const { enregistrerFerme } = useStore();
  const [nom, setNom] = useState("");
  const [commune, setCommune] = useState("");
  const [telephone, setTelephone] = useState("");
  const [email, setEmail] = useState("");
  const [noteAcces, setNoteAcces] = useState("");
  const [adresse, setAdresse] = useState("");
  const [telephone2, setTelephone2] = useState("");
  const [codePortail, setCodePortail] = useState("");
  const [portes, setPortes] = useState(0);
  const [options, setOptions] = useState<OptionEquipement[]>([]);
  const [robots, setRobots] = useState<RobotSaisi[]>([]);
  const [creerPortes, setCreerPortes] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const majRobot = (n: number, patch: Partial<RobotSaisi>) => setRobots((avant) => avant.map((r, k) => (k === n ? { ...r, ...patch } : r)));

  useEffect(() => {
    if (!open) return;
    setNom(ferme?.nom ?? "");
    setCommune(ferme?.commune ?? "");
    setTelephone(ferme?.telephone ?? "");
    setEmail(ferme?.email ?? "");
    setNoteAcces(ferme?.noteAcces ?? "");
    setAdresse(ferme?.adresse ?? "");
    setTelephone2(ferme?.telephone2 ?? "");
    setCodePortail(ferme?.codePortail ?? "");
    setPortes(ferme?.portesIntelligentes ?? 0);
    setOptions(ferme?.options ?? []);
    setRobots([]);
    setCreerPortes(true);
  }, [open, ferme]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!nom.trim()) return;
    setEnCours(true);
    try {
      const id = await enregistrerFerme({
        ...(ferme ? { id: ferme.id } : {}),
        nom: nom.trim(),
        commune: commune.trim(),
        telephone: telephone.trim(),
        ...(ferme ? { email: email.trim() } : {}),
        noteAcces: noteAcces.trim(),
        adresse: adresse.trim(),
        telephone2: telephone2.trim(),
        codePortail: codePortail.trim(),
        portesIntelligentes: portes,
        options,
        ...(ferme ? {} : { robots, creerPortes }),
      });
      const parc = robots.filter((r) => r.nom.trim()).length;
      toast.success(ferme ? "Ferme modifiée" : parc > 0 ? `${nom.trim()} ajoutée avec ${parc} robot${parc > 1 ? "s" : ""}` : `${nom.trim()} ajoutée`);
      onOpenChange(false);
      if (!ferme) onCreee?.(id);
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{ferme ? "Modifier la ferme" : "Ajouter une ferme"}</DialogTitle>
          <DialogDescription className="text-base">Coordonnées et accès pour les techniciens.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Nom de la ferme
            <input className="field font-normal" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} required />
          </label>
          <label className={ETIQUETTE}>
            Commune
            <input className="field font-normal" value={commune} onChange={(e) => setCommune(e.target.value)} maxLength={200} />
          </label>
          <label className={ETIQUETTE}>
            <span>
              Adresse complète <span className="font-normal text-muted-foreground">(pour le GPS)</span>
            </span>
            <input className="field font-normal" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={300} autoComplete="off" placeholder="Ex: 12 route des Prés, 35000 Rennes" />
          </label>
          <label className={ETIQUETTE}>
            Téléphone
            <input type="tel" className="field font-normal" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={30} autoComplete="off" />
          </label>
          <label className={ETIQUETTE}>
            <span>
              2e téléphone <span className="font-normal text-muted-foreground">(associé / salarié)</span>
            </span>
            <input type="tel" className="field font-normal" value={telephone2} onChange={(e) => setTelephone2(e.target.value)} maxLength={30} autoComplete="off" />
          </label>
          <label className={ETIQUETTE}>
            Code portail / accès
            <input className="field font-normal" value={codePortail} onChange={(e) => setCodePortail(e.target.value)} maxLength={100} autoComplete="off" />
          </label>
          {ferme && (
            <label className={ETIQUETTE}>
              E-mail d'envoi du rapport
              <input type="email" aria-label="E-mail d'envoi du rapport" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="aide-email-ferme" />
              <span id="aide-email-ferme" className="text-sm font-normal text-muted-foreground">Les prochains rapports seront envoyés à cette adresse. Si vous la laissez vide, l'adresse sera demandée à l'envoi. Ne la saisissez pas dans les notes d'accès.</span>
            </label>
          )}
          <label className={ETIQUETTE}>
            Note d'accès
            <textarea className="field min-h-28 font-normal" value={noteAcces} onChange={(e) => setNoteAcces(e.target.value)} maxLength={2000} />
          </label>

          <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
            <legend className="px-1 font-display text-xl font-bold">Options de l'exploitation</legend>
            <div className="flex flex-col gap-2">
              <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 font-semibold">
                Porte(s) intelligente(s)
                <span className="flex items-center gap-2">
                  <span className="font-normal text-muted-foreground">{portes > 0 ? "Oui" : "Non"}</span>
                  <input type="checkbox" role="switch" className="bigcheck" checked={portes > 0} onChange={(e) => setPortes(e.target.checked ? 1 : 0)} />
                </span>
              </label>
              {portes > 0 && (
                <div role="group" aria-label="Nombre de portes intelligentes" className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                  <button type="button" className="tap tap-outline aspect-square px-0" onClick={() => setPortes((n) => Math.max(1, n - 1))} disabled={portes <= 1} aria-label="Une porte de moins">
                    <Minus className="size-7" aria-hidden />
                  </button>
                  <output className="text-center font-display text-3xl font-bold" aria-live="polite">
                    {portes}
                  </output>
                  <button type="button" className="tap tap-outline aspect-square px-0" onClick={() => setPortes((n) => Math.min(50, n + 1))} disabled={portes >= 50} aria-label="Une porte de plus">
                    <Plus className="size-7" aria-hidden />
                  </button>
                </div>
              )}
              {!ferme && portes > 0 && (
                <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
                  <input type="checkbox" className="bigcheck" checked={creerPortes} onChange={(e) => setCreerPortes(e.target.checked)} />
                  Créer aussi un équipement « Portes intelligentes » dans Autre
                </label>
              )}
            </div>
            <p className="text-muted-foreground">Les autres options (HN, OCC…) se cochent sur la fiche de chaque robot : la ferme les reprend automatiquement.</p>
            {ferme && ferme.options.length > 0 && (
              <div role="group" aria-label="Anciennes options de la ferme" className="flex flex-col gap-1.5">
                <span className="font-semibold">Anciennes options saisies sur la ferme</span>
                <span className="text-sm text-muted-foreground">Touchez une option pour la retirer de la ferme, par exemple une fois reportée sur un robot.</span>
                <div className="flex flex-wrap gap-2">
                  {ferme.options.map((o) => (
                    <Pastille key={o} actif={options.includes(o)} onClick={() => setOptions(options.includes(o) ? options.filter((x) => x !== o) : [...options, o])}>
                      {o}
                    </Pastille>
                  ))}
                </div>
              </div>
            )}
          </fieldset>

          {!ferme && (
            <fieldset className="flex flex-col gap-3 rounded-xl border-2 border-border p-3">
              <legend className="px-1 font-display text-xl font-bold">Parc robots de la ferme</legend>
              {robots.length === 0 && <p className="text-muted-foreground">Facultatif : ajoutez les robots maintenant, ils seront créés avec la ferme.</p>}
              <ul className="flex flex-col gap-3">
                {robots.map((r, n) => (
                  <li key={n} className="flex flex-col gap-2 rounded-xl border-2 border-border bg-background p-3">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <input className="field font-normal" value={r.nom} onChange={(e) => majRobot(n, { nom: e.target.value })} maxLength={200} aria-label={`Nom du robot ${n + 1}`} required />
                      <button
                        type="button"
                        className="flex size-14 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10 focus-visible:outline-3 focus-visible:outline-ring"
                        aria-label={`Retirer ${r.nom || `le robot ${n + 1}`}`}
                        onClick={() => setRobots((avant) => avant.filter((_, k) => k !== n))}
                      >
                        <Trash2 className="size-6" aria-hidden />
                      </button>
                    </div>
                    <ChoixModele valeur={r.modele} onChange={(modele) => majRobot(n, { modele, generation: generationPourModele(modele, r.generation), modeleChoisi: true })} />
                    <ChoixGeneration modele={r.modele} valeur={r.generation} onChange={(generation) => majRobot(n, { generation })} label={`Année du robot ${n + 1}`} miseEnRoute={r.miseEnRoute} />
                    <ChoixOrientation valeur={r.orientation} onChange={(orientation) => majRobot(n, { orientation })} />
                    <label className={ETIQUETTE}>
                      <span>
                        Date de mise en route <span className="font-normal text-muted-foreground">(facultatif)</span>
                      </span>
                      <input
                        type="date"
                        className="field font-normal"
                        value={r.miseEnRoute ?? ""}
                        onChange={(e) => {
                          const modele = r.modeleChoisi ? r.modele : (modeleSelonDate(e.target.value) ?? "VMS V300");
                          majRobot(n, { miseEnRoute: e.target.value, modele, generation: generationPourModele(modele, r.generation) });
                        }}
                      />
                    </label>
                  </li>
                ))}
              </ul>
              <button type="button" className="tap tap-outline w-full border-dashed" onClick={() => setRobots((avant) => [...avant, robotSuivant(avant)])} disabled={robots.length >= 30}>
                <Plus className="size-7" aria-hidden />
                Ajouter un robot
              </button>
            </fieldset>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : ferme ? "Enregistrer" : "Ajouter"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Création d'un équipement sur une ferme, ou modification quand `equipement` est fourni. */
export function EquipementDialog({
  open,
  onOpenChange,
  fermeId,
  fermeNom,
  equipement,
}: Ouverture & { fermeId: string; fermeNom: string; equipement?: Equipement }) {
  const { enregistrerEquipement, equipements } = useStore();
  const [nom, setNom] = useState("");
  const [confirmeDoublon, setConfirmeDoublon] = useState(false);
  const [categorie, setCategorie] = useState<Categorie>("Station de traite");
  const [serie, setSerie] = useState("");
  const [identite, setIdentite] = useState<IdentiteTechnique>({ modele: "VMS V300", generation: null, orientation: null, options: [] });
  const station = categorie === "Station de traite";
  const [enCours, setEnCours] = useState(false);
  const [dernierEntretien, setDernierEntretien] = useState("");
  const [prochainEntretien, setProchainEntretien] = useState("");
  const [notesEntretien, setNotesEntretien] = useState("");
  const [miseEnRoute, setMiseEnRoute] = useState("");
  // Tant que personne n'a choisi le modèle, la date de mise en route le propose.
  const [modeleChoisi, setModeleChoisi] = useState(false);
  // Ancienne tranche qui ne colle pas au modèle de la fiche : gardée en base tant qu'une autre n'est pas choisie.
  const ancienneGeneration = equipement?.generation && !generationPourModele(equipement.modele, equipement.generation) ? equipement.generation : null;
  const detectee = station ? generationDepuisDate(identite.modele, miseEnRoute) : null;
  const [dernierOptitraite, setDernierOptitraite] = useState("");
  // Ni le secrétariat ni le Super-Admin qui consulte une concession cliente ne touchent aux contrôles Optitraite.
  const optitraiteModifiable = useEcritureOptitraite();

  useEffect(() => {
    if (!open) return;
    setDernierOptitraite(equipement?.dernierOptitraite ?? "");
    // À l'ajout, le premier nom « Robot N » encore libre est proposé : pas de doublon par défaut.
    setNom(equipement?.nom ?? nomRobotLibre(equipements.filter((x) => x.fermeId === fermeId).map((x) => x.nom)));
    setConfirmeDoublon(false);
    setCategorie(equipement?.categorie ?? "Station de traite");
    setSerie(equipement?.numeroSerie ?? "");
    setDernierEntretien(equipement?.dernierEntretien ?? "");
    setProchainEntretien(equipement?.prochainEntretien ?? "");
    setNotesEntretien(equipement?.notesEntretien ?? "");
    setMiseEnRoute(equipement?.miseEnRoute ?? "");
    setModeleChoisi(Boolean(equipement?.modele));
    setIdentite({ modele: equipement?.modele ?? "VMS V300", generation: equipement?.generation ?? null, orientation: equipement?.orientation ?? null, options: equipement?.options ?? [] });
  }, [open, equipement]);

  // Même nom ou même numéro de série qu'un autre équipement de la ferme : validation explicite exigée.
  const doublons = doublonsEquipement(equipements.filter((x) => x.fermeId === fermeId), { nom, numeroSerie: serie }, equipement?.id);
  const enDouble = doublons.nom || doublons.serie;

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!nom.trim() || (enDouble && !confirmeDoublon)) return;
    setEnCours(true);
    try {
      await enregistrerEquipement({
        ...(equipement ? { id: equipement.id } : {}),
        fermeId,
        nom: nom.trim(),
        categorie,
        numeroSerie: serie.trim(),
        miseEnRoute,
        ...identite,
        ...(station && ancienneGeneration && (!equipement?.modele || identite.modele === equipement.modele) && !generationPourModele(identite.modele, identite.generation) ? { garderGeneration: true } : {}),
        ...(station && optitraiteModifiable ? { dernierOptitraite } : {}),
        ...(station ? { entretien: { dernier: dernierEntretien, prochain: prochainEntretien, notes: notesEntretien } } : {}),
      });
      toast.success(equipement ? "Équipement modifié" : `${nom.trim()} ajouté`);
      onOpenChange(false);
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{equipement ? "Modifier l'équipement" : "Ajouter un équipement"}</DialogTitle>
          <DialogDescription className="text-base">{fermeNom}</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <div role="group" aria-label="Catégorie" className="flex flex-col gap-1.5">
            <span className="font-semibold">Catégorie</span>
            <div className="grid grid-cols-2 gap-2">
              {CATEGORIES.map((c) => (
                <Pastille
                  key={c}
                  actif={categorie === c}
                  onClick={() => {
                    setCategorie(c);
                    // Le nom « Robot N » proposé ne vaut que pour une station de traite.
                    if (!equipement && c !== "Station de traite" && /^Robot \d+$/.test(nom.trim())) setNom("");
                  }}
                >
                  {c}
                </Pastille>
              ))}
            </div>
          </div>
          {station && (
            <div role="group" aria-label="Noms rapides" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {NOMS_RAPIDES.map((n) => (
                <Pastille key={n} actif={nom.trim() === n} onClick={() => setNom(n)}>
                  {n}
                </Pastille>
              ))}
            </div>
          )}
          <label className={ETIQUETTE}>
            Nom de l'équipement
            <input
              className="field font-normal"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder={station ? "Ex. Robot 5" : "Ex. PC DelPro, Porte intelligente, SBF, Tank"}
              maxLength={200}
              required
            />
          </label>
          {station && <ChampsIdentite valeur={identite} onChange={setIdentite} miseEnRoute={miseEnRoute} onModele={() => setModeleChoisi(true)} ancienneGeneration={ancienneGeneration} />}
          <label className={ETIQUETTE}>
            Numéro de série
            <input className="field font-normal" value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="Facultatif" maxLength={200} />
          </label>
          <label className={ETIQUETTE}>
            <span>
              Date de mise en route <span className="font-normal text-muted-foreground">(facultatif)</span>
            </span>
            <input
              type="date"
              className="field font-normal"
              value={miseEnRoute}
              onChange={(e) => {
                const date = e.target.value;
                setMiseEnRoute(date);
                if (modeleChoisi) return;
                const modele = modeleSelonDate(date) ?? "VMS V300";
                setIdentite((i) => ({ ...i, modele, generation: generationPourModele(modele, i.generation) }));
              }}
            />
            <span className="text-sm font-normal text-muted-foreground">Garantie constructeur : 1 an à partir de cette date.</span>
            {detectee && !generationPourModele(identite.modele, identite.generation) && (
              <span role="status" className="text-sm font-semibold">
                Génération calculée : {detectee.libelle}
                {detectee.aConfirmer ? ` · ${detectee.aConfirmer}` : ""}
              </span>
            )}
          </label>
          {station && (
            <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-border p-3">
              <legend className="px-1 font-display text-xl font-bold">Entretien</legend>
              <label className={ETIQUETTE}>
                <span>
                  Dernier entretien <span className="font-normal text-muted-foreground">(facultatif)</span>
                </span>
                <input
                  type="date"
                  className="field font-normal"
                  value={dernierEntretien}
                  onChange={(e) => {
                    // Le prochain entretien suit à + 4 mois ; il reste modifiable à la main juste en dessous.
                    setDernierEntretien(e.target.value);
                    if (e.target.value) setProchainEntretien(ajouterMois(e.target.value, INTERVALLE_PREVENTIF_MOIS));
                  }}
                />
              </label>
              <label className={ETIQUETTE}>
                <span>
                  Prochain entretien prévu <span className="font-normal text-muted-foreground">(facultatif)</span>
                </span>
                <input type="date" className="field font-normal" value={prochainEntretien} onChange={(e) => setProchainEntretien(e.target.value)} />
                <span className="text-sm font-normal text-muted-foreground">Calculé à 4 mois après le dernier entretien, modifiable.</span>
              </label>
              <label className={ETIQUETTE}>
                <span>
                  Notes entretien <span className="font-normal text-muted-foreground">(facultatif)</span>
                </span>
                <textarea className="field min-h-24 py-3 font-normal" value={notesEntretien} onChange={(e) => setNotesEntretien(e.target.value)} maxLength={2000} />
              </label>
            </fieldset>
          )}
          {station && (
            <label className={ETIQUETTE}>
              <span>
                Dernier Optitraite <span className="font-normal text-muted-foreground">(facultatif)</span>
              </span>
              <input type="date" className="field font-normal" value={dernierOptitraite} onChange={(e) => setDernierOptitraite(e.target.value)} disabled={!optitraiteModifiable} />
              <span className="text-sm font-normal text-muted-foreground">
                {optitraiteModifiable ? "Contrôle annuel : le prochain est attendu 1 an après cette date." : "Consultation seule : modifiable par un technicien ou un admin de la concession."}
              </span>
            </label>
          )}
          {enDouble && (
            <div role="alert" className="flex flex-col gap-3 rounded-xl border-2 border-destructive bg-destructive/10 p-3">
              <p className="flex items-start gap-2 font-semibold leading-snug">
                <TriangleAlert className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
                <span>
                  Doublon possible : un équipement de cette ferme porte déjà {doublons.nom && doublons.serie ? "ce nom et ce numéro de série" : doublons.nom ? "ce nom" : "ce numéro de série"}.
                </span>
              </p>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold">
                <input type="checkbox" className="bigcheck" checked={confirmeDoublon} onChange={(e) => setConfirmeDoublon(e.target.checked)} />
                <span>Ce n'est pas un doublon, {equipement ? "enregistrer" : "ajouter"} quand même</span>
              </label>
            </div>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={enCours || (enDouble && !confirmeDoublon)}>
            {enCours ? "Enregistrement…" : equipement ? "Enregistrer" : "Ajouter l'équipement"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
