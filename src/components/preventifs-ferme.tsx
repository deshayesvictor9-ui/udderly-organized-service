import { ContenuKitV300 } from "@/components/contenu-kit";
import { kitPourEquipement } from "@/lib/kits-v300";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BandeauGarantie } from "@/components/garantie";
import { useSousSeuil } from "@/components/facturation";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { robotTypeDeFerme, kitDeCampagne, ajouterMois, aujourdhui, formatDateCourte, INTERVALLE_PREVENTIF_MOIS, kitPrecedent, kitSuivant, libelleMois, robotsDuRapportPreventif, sousGarantie, VISITES_CYCLE, LONGUEUR_MAX_TRAVAUX, type Ferme, type Piece, piecesDecidees } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const KITS = Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1);
const messageEchec = (e: unknown) => (e instanceof Error && e.message ? e.message : "Enregistrement impossible. Vérifiez le réseau et réessayez.");
const versKit = (valeur: string): number | null => (valeur ? Number(valeur) : null);

function ChoixKit({ label, valeur, onChange, vide }: { label: string; valeur: number | null; onChange: (kit: number | null) => void; vide: string }) {
  return (
    <label className={ETIQUETTE}>
      {label}
      <select className="field font-normal" value={valeur ?? ""} onChange={(e) => onChange(versKit(e.target.value))}>
        <option value="">{vide}</option>
        {KITS.map((n) => (
          <option key={n} value={n}>
            Kit {n}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "Marquer fait" : date de l'entretien réalisé, kit effectué, aperçu du prochain, rapport d'intervention en option. */
export function MarquerFaitDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const { validerPreventifFerme, facturationDisponible, equipements } = useStore();
  const [date, setDate] = useState("");
  // Tant que rien n'est choisi, le kit suit la date : même campagne = même kit, sinon le prochain de la ferme.
  const [kitChoisi, setKit] = useState<number | null | undefined>(undefined);
  const [rapport, setRapport] = useState(false);
  // Détails du rapport, demandés seulement quand la case est cochée.
  const [travaux, setTravaux] = useState("");
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [duree, setDuree] = useState("");
  const [robotId, setRobotId] = useState("");
  // Robots concernés par le rapport : tous cochés à l'ouverture, l'utilisateur garde ceux qu'il veut.
  const [robotsSel, setRobotsSel] = useState<string[]>([]);
  const [enCours, setEnCours] = useState(false);
  const [echecEnvoi, setEchecEnvoi] = useState("");
  const tentative = useRef<Parameters<typeof validerPreventifFerme>[0] | null>(null);
  const id = ferme?.id;
  const facturer = facturationDisponible === true && rapport;
  const { sousSeuil, verifier } = useSousSeuil(pieces, facturer);

  useEffect(() => {
    if (!ferme) return;
    tentative.current = null;
    setEchecEnvoi("");
    setDate(aujourdhui());
    setKit(undefined);
    setRapport(false);
    setTravaux("");
    setPieces([]);
    setDuree("");
    setRobotId("");
    setRobotsSel(equipements.filter((e) => e.fermeId === ferme.id && e.categorie === "Station de traite").map((e) => e.id));
    // Relu à l'ouverture seulement : une saisie en cours n'est jamais écrasée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const kit = kitChoisi !== undefined ? kitChoisi : ferme ? (kitDeCampagne(ferme, date || aujourdhui()) ?? ferme.prochainKit) : null;

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme || !date || enCours) return;
    setEnCours(true);
    try {
      const minutes = Math.round(Number(duree));
      // La règle des 50 € est vérifiée juste avant le premier envoi ; un nouvel essai rejoue la même demande.
      const posees = facturer && !tentative.current ? piecesDecidees(pieces, { toutFacturer: false, dureeComptee: false, sousSeuil: await verifier() }, garantie) : pieces;
      const saisie = tentative.current ?? {
        fermeId: ferme.id,
        date,
        kit,
        creerRapport: rapport,
        ...(rapport ? { equipementIds: selection.map((e) => e.id) } : {}),
        ...(rapport && robot ? { details: { equipementId: robot.id, travaux, pieces: posees, dureeMinutes: minutes > 0 ? minutes : null } } : {}),
        ...(facturer ? { facturation: true } : {}),
      };
      tentative.current = saisie;
      await validerPreventifFerme(saisie);
      tentative.current = null;
      toast.success(`${ferme.nom} : préventif validé`, { description: `Prochain entretien le ${formatDateCourte(ajouterMois(date, INTERVALLE_PREVENTIF_MOIS))}` });
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
      // Garder la saisie exacte et la fenêtre : un nouvel appui rejoue la même demande.
      setEchecEnvoi(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  // Le rapport remonte par robot : seuls les robots cochés reçoivent un rapport, et les détails saisis vont sur le robot choisi, le premier coché par défaut.
  const stations = equipements.filter((e) => e.fermeId === id && e.categorie === "Station de traite");
  const selection = robotsDuRapportPreventif(stations, robotsSel);
  const tousCoches = stations.length > 0 && selection.length === stations.length;
  const robot = selection.find((e) => e.id === robotId) ?? selection[0];
  const garantie = sousGarantie(robot?.miseEnRoute, date || aujourdhui());
  const prochain = date ? ajouterMois(date, INTERVALLE_PREVENTIF_MOIS) : null;
  const kitAVenir = kit ? kitSuivant(kit) : (ferme?.prochainKit ?? null);
  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className={"max-h-[92dvh] overflow-y-auto overscroll-contain " + (rapport ? "sm:max-w-2xl" : "sm:max-w-md")}>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Marquer fait</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom}</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <fieldset disabled={enCours || !!echecEnvoi} className="flex min-w-0 flex-col gap-4">
          <label className={ETIQUETTE}>
            Date de l'entretien réalisé
            <input type="date" className="field font-normal" value={date} max={aujourdhui()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <ChoixKit label="Kit effectué" valeur={kit} onChange={setKit} vide="Non précisé" />
          {ferme && (() => {
            const robot = robotTypeDeFerme(ferme.nom, stations);
            const contenu = kitPourEquipement(robot.modele, kit);
            return contenu ? <ContenuKitV300 kit={contenu} options={[...robot.options, ...ferme.options]} apercu /> : null;
          })()}
          <p role="status" className="rounded-xl border-2 border-accent bg-accent/15 px-4 py-3 font-semibold leading-snug">
            Prochain entretien : {prochain ? `${formatDateCourte(prochain)} (${libelleMois(prochain)})` : "—"} — Prochain kit : {kitAVenir ? `Kit ${kitAVenir}` : "à définir"}
          </p>
          <label className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold leading-snug">
            <input type="checkbox" className="bigcheck" checked={rapport} onChange={(e) => setRapport(e.target.checked)} />
            Créer aussi un rapport d'intervention préventive (à saisir dans Codial)
          </label>
          {rapport && stations.length === 0 && (
            <p role="status" className="rounded-xl border-2 border-border bg-secondary px-4 py-3 font-semibold leading-snug text-secondary-foreground">
              Cette ferme n'a pas de station de traite : aucun rapport ne sera créé.
            </p>
          )}
          {rapport && stations.length > 0 && (
            <fieldset className="flex flex-col gap-1 rounded-xl border-2 border-border bg-card p-3">
              <legend className="px-1 font-display text-lg font-bold">Robots concernés par le rapport</legend>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold leading-snug">
                <input type="checkbox" className="bigcheck" checked={tousCoches} onChange={(e) => setRobotsSel(e.target.checked ? stations.map((s) => s.id) : [])} />
                Tous les robots ({stations.length})
              </label>
              {stations.map((s) => (
                <label key={s.id} className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold leading-snug">
                  <input
                    type="checkbox"
                    className="bigcheck"
                    checked={selection.some((x) => x.id === s.id)}
                    onChange={(e) => setRobotsSel((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
                  />
                  {s.nom}
                </label>
              ))}
              {selection.length === 0 && (
                <p role="alert" className="rounded-xl border-2 border-destructive bg-destructive/10 px-3 py-2 font-semibold leading-snug text-destructive">
                  Cochez au moins un robot : aucun rapport ne sera créé.
                </p>
              )}
            </fieldset>
          )}
          {rapport && robot && (
            <section aria-label="Détails du rapport" className="flex flex-col gap-4 rounded-xl border-2 border-border bg-card p-3">
              <label className={ETIQUETTE}>
                <span>
                  Travaux effectués (en plus du kit) <span className="font-normal text-muted-foreground">(optionnel)</span>
                </span>
                <textarea className="field min-h-24 py-3 font-normal" value={travaux} onChange={(e) => setTravaux(e.target.value)} maxLength={LONGUEUR_MAX_TRAVAUX} placeholder="Travaux supplémentaires effectués en plus du kit..." />
                <span className="text-sm font-normal text-muted-foreground">Le rapport indiquera « {kit ? `Entretien préventif Kit ${kit}` : "Entretien préventif"} », suivi de ce texte.</span>
              </label>
              <div>
                <h3 className="font-display text-xl font-bold">Pièces posées en plus (hors kit)</h3>
                {garantie && <BandeauGarantie className="mt-2">{"Équipement sous garantie (< 1 an) — garder les pièces démontées pour retour constructeur éventuel."}</BandeauGarantie>}
                <SelecteurPieces pieces={pieces} onChange={setPieces} garantie={garantie} prefixe="preventif-piece" regle={facturer ? { toutFacturer: false, dureeComptee: false, sousSeuil } : undefined} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm font-semibold text-muted-foreground">
                  Durée en minutes (optionnel)
                  <input type="number" inputMode="numeric" min={0} max={1440} step={5} className="field font-normal text-foreground" value={duree} onChange={(e) => setDuree(e.target.value)} placeholder="Ex. 90" />
                </label>
                {selection.length > 1 && (
                  <label className="flex flex-col gap-1 text-sm font-semibold text-muted-foreground">
                    Robot concerné par ces détails
                    <select className="field font-normal text-foreground" value={robot.id} onChange={(e) => setRobotId(e.target.value)}>
                      {selection.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.nom}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              {selection.length > 1 && <p className="text-sm leading-snug text-muted-foreground">Un rapport est créé pour les {selection.length} robots cochés ; les travaux, pièces et durée ci-dessus vont sur le robot choisi.</p>}
            </section>
          )}
          </fieldset>
          {echecEnvoi && <p role="alert">{echecEnvoi}</p>}
          <button type="submit" className="tap tap-action w-full" disabled={enCours || (rapport && stations.length > 0 && selection.length === 0)}>
            {enCours ? "Enregistrement…" : echecEnvoi ? "Réessayer" : "Valider"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Modifier kit & date" : dernier ou prochain kit (l'un déduit l'autre), dates et notes, pour la ferme et ses robots. */
export function ModifierSuiviDialog({ ferme, onOpenChange }: { ferme: Ferme | null; onOpenChange: (o: boolean) => void }) {
  const { enregistrerSuiviFerme } = useStore();
  const [dernierKit, setDernierKit] = useState<number | null>(null);
  const [prochainKit, setProchainKit] = useState<number | null>(null);
  const [dernier, setDernier] = useState("");
  const [prochain, setProchain] = useState("");
  const [notes, setNotes] = useState("");
  const [enCours, setEnCours] = useState(false);
  const id = ferme?.id;

  useEffect(() => {
    if (!ferme) return;
    setDernierKit(ferme.dernierKit);
    setProchainKit(ferme.prochainKit);
    setDernier(ferme.dernierEntretien ?? "");
    setProchain(ferme.prochainEntretien ?? "");
    setNotes(ferme.notesEntretien);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!ferme) return;
    setEnCours(true);
    try {
      await enregistrerSuiviFerme(ferme.id, { dernierEntretien: dernier || null, prochainEntretien: prochain || null, dernierKit, prochainKit, notesEntretien: notes.trim() });
      toast.success(`${ferme.nom} : suivi préventif modifié`);
      onOpenChange(false);
    } catch (err) {
      toast.error(messageEchec(err));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={ferme !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Modifier kit & date</DialogTitle>
          <DialogDescription className="text-base">{ferme?.nom} — appliqué à la ferme et à ses robots.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <ChoixKit
              label="Dernier kit fait"
              valeur={dernierKit}
              vide="Inconnu"
              onChange={(k) => {
                // Le prochain kit suit : + 1, et le 12 revient à 1.
                setDernierKit(k);
                if (k) setProchainKit(kitSuivant(k));
              }}
            />
            <ChoixKit
              label="Prochain kit à faire"
              valeur={prochainKit}
              vide="À définir"
              onChange={(k) => {
                // Le dernier kit s'en déduit : - 1, et le 1 revient à 12.
                setProchainKit(k);
                if (k) setDernierKit(kitPrecedent(k));
              }}
            />
          </div>
          <label className={ETIQUETTE}>
            Dernier entretien
            <input
              type="date"
              className="field font-normal"
              value={dernier}
              onChange={(e) => {
                // Le prochain entretien suit à + 4 mois ; il reste modifiable juste en dessous.
                setDernier(e.target.value);
                if (e.target.value) setProchain(ajouterMois(e.target.value, INTERVALLE_PREVENTIF_MOIS));
              }}
            />
          </label>
          <label className={ETIQUETTE}>
            Prochain entretien
            <input type="date" className="field font-normal" value={prochain} onChange={(e) => setProchain(e.target.value)} />
            <span className="text-sm font-normal text-muted-foreground">Calculé à 4 mois après le dernier entretien, modifiable.</span>
          </label>
          <label className={ETIQUETTE}>
            Notes entretien
            <textarea className="field min-h-24 py-3 font-normal" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
