import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { ChampsIdentite, Pastille } from "@/components/identite-technique";
import { CATEGORIES, NOMS_RAPIDES, type Categorie, type Equipement, type Ferme, type IdentiteTechnique } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const ECHEC = "Enregistrement impossible. Vérifiez le réseau et réessayez.";

type Ouverture = { open: boolean; onOpenChange: (o: boolean) => void };

/** Création d'une ferme, ou modification quand `ferme` est fourni. */
export function FermeDialog({ open, onOpenChange, ferme, onCreee }: Ouverture & { ferme?: Ferme; onCreee?: (id: string) => void }) {
  const { enregistrerFerme } = useStore();
  const [nom, setNom] = useState("");
  const [commune, setCommune] = useState("");
  const [telephone, setTelephone] = useState("");
  const [noteAcces, setNoteAcces] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNom(ferme?.nom ?? "");
    setCommune(ferme?.commune ?? "");
    setTelephone(ferme?.telephone ?? "");
    setNoteAcces(ferme?.noteAcces ?? "");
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
        noteAcces: noteAcces.trim(),
      });
      toast.success(ferme ? "Ferme modifiée" : `${nom.trim()} ajoutée`);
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
            Téléphone
            <input type="tel" className="field font-normal" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={30} autoComplete="off" />
          </label>
          <label className={ETIQUETTE}>
            Note d'accès
            <textarea className="field min-h-28 font-normal" value={noteAcces} onChange={(e) => setNoteAcces(e.target.value)} maxLength={2000} />
          </label>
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
  const { enregistrerEquipement } = useStore();
  const [nom, setNom] = useState("");
  const [categorie, setCategorie] = useState<Categorie>("Station de traite");
  const [serie, setSerie] = useState("");
  const [identite, setIdentite] = useState<IdentiteTechnique>({ generation: null, orientation: null, options: [] });
  const station = categorie === "Station de traite";
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNom(equipement?.nom ?? "");
    setCategorie(equipement?.categorie ?? "Station de traite");
    setSerie(equipement?.numeroSerie ?? "");
    setIdentite({ generation: equipement?.generation ?? null, orientation: equipement?.orientation ?? null, options: equipement?.options ?? [] });
  }, [open, equipement]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!nom.trim()) return;
    setEnCours(true);
    try {
      await enregistrerEquipement({
        ...(equipement ? { id: equipement.id } : {}),
        fermeId,
        nom: nom.trim(),
        categorie,
        numeroSerie: serie.trim(),
        ...identite,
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
                <Pastille key={c} actif={categorie === c} onClick={() => setCategorie(c)}>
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
          {station && <ChampsIdentite valeur={identite} onChange={setIdentite} />}
          <label className={ETIQUETTE}>
            Numéro de série
            <input className="field font-normal" value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="Facultatif" maxLength={200} />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : equipement ? "Enregistrer" : "Ajouter"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
