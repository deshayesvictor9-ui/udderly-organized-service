import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { astreinteDetectee, explicationAstreinte, segmentsAstreinte, type Intervention } from "@/lib/traite";

export function HorairesIntervention({ intervention: i }: { intervention: Intervention }) {
  const { profil, modifierHorairesIntervention } = useStore();
  const [ouvert, setOuvert] = useState(false);
  const [debut, setDebut] = useState(i.heureDebut ?? "");
  const [fin, setFin] = useState(i.heureFin ?? "");
  const [manuel, setManuel] = useState<boolean | null>(i.astreinte);
  const [motif, setMotif] = useState(i.probleme || i.travaux);
  const [enCours, setEnCours] = useState(false);
  if (profil.role !== "admin" && profil.id !== i.techId) return null;
  const astreinte = manuel ?? astreinteDetectee(i.date, debut, fin);
  return <>
    <button type="button" className="tap tap-outline w-full" onClick={() => {setDebut(i.heureDebut ?? ""); setFin(i.heureFin ?? ""); setManuel(i.astreinte); setOuvert(true);}}>Modifier astreinte / horaires</button>
    <Dialog open={ouvert} onOpenChange={setOuvert}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Astreinte / Horaires</DialogTitle><DialogDescription>Les lignes liées seront recalculées ; leurs corrections manuelles seront remplacées.</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {e.preventDefault();setEnCours(true);try {await modifierHorairesIntervention(i, astreinte, debut, fin, motif);setOuvert(false);toast.success("Horaires modifiés");} catch {toast.error("Modification impossible. Vérifiez le réseau.");} finally {setEnCours(false);}}}>
        <div className="grid grid-cols-2 gap-3"><label>Heure début<input className="field" type="time" value={debut} onChange={e=>{setDebut(e.target.value);setManuel(null);}} /></label><label>Heure fin<input className="field" type="time" value={fin} onChange={e=>{setFin(e.target.value);setManuel(null);}} /></label></div>
        <label className="flex min-h-14 items-center justify-between font-bold">Passer en astreinte<input className="bigcheck" type="checkbox" role="switch" checked={astreinte} onChange={e=>setManuel(e.target.checked)} /></label>
        {astreinte && <><p role="status">{explicationAstreinte(segmentsAstreinte(i.date,debut,fin,i.dureeMinutes),debut,fin)}</p><label>Motif<input className="field" value={motif} maxLength={500} onChange={e=>setMotif(e.target.value)} /></label></>}
        <button type="submit" className="tap tap-action" disabled={enCours}>{enCours ? "Enregistrement…" : "Enregistrer"}</button>
      </form>
    </DialogContent></Dialog>
  </>;
}
