import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ChampHeure } from "@/components/champ-heure";
import { useStore } from "@/lib/store";
import { astreinteDetectee, explicationAstreinte, reconnaitreHeure, segmentsAstreinte, type Intervention } from "@/lib/traite";

export function HorairesIntervention({ intervention: i }: { intervention: Intervention }) {
  const { profil, modifierHorairesIntervention } = useStore();
  const [ouvert, setOuvert] = useState(false);
  const [debut, setDebut] = useState(i.heureDebut ?? "");
  const [fin, setFin] = useState(i.heureFin ?? "");
  const [manuel, setManuel] = useState<boolean | null>(i.astreinte);
  const [motif, setMotif] = useState(i.probleme || i.travaux);
  const [enCours, setEnCours] = useState(false);
  if (profil.role !== "admin" && profil.id !== i.techId) return null;
  const [signale, setSignale] = useState(false);
  // Heures tapées au clavier : « 1830 » ou « 8h30 » valent 18:30 et 08:30.
  const heureDebut = reconnaitreHeure(debut) ?? "";
  const heureFin = reconnaitreHeure(fin) ?? "";
  const astreinte = manuel ?? astreinteDetectee(i.date, heureDebut, heureFin);
  // En astreinte, les deux heures sont obligatoires ; une heure tapée mais impossible bloque toujours.
  const incomplet = (astreinte && !(heureDebut && heureFin)) || (debut.trim() !== "" && !heureDebut) || (fin.trim() !== "" && !heureFin);
  return <>
    <button type="button" className="tap tap-outline w-full" onClick={() => {setDebut(i.heureDebut ?? ""); setFin(i.heureFin ?? ""); setManuel(i.astreinte); setSignale(false); setOuvert(true);}}>Modifier astreinte / horaires</button>
    <Dialog open={ouvert} onOpenChange={setOuvert}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Astreinte / Horaires</DialogTitle><DialogDescription>Les lignes liées seront recalculées ; leurs corrections manuelles seront remplacées.</DialogDescription></DialogHeader>
      <form className="flex flex-col gap-4" onSubmit={async (e) => {e.preventDefault();if (incomplet) {setSignale(true);toast.error("Renseignez l'heure de début et l'heure de fin de l'astreinte.", { id: "heures-astreinte" });return;}setEnCours(true);try {await modifierHorairesIntervention(i, astreinte, heureDebut, heureFin, motif);setOuvert(false);toast.success("Horaires modifiés");} catch {toast.error("Modification impossible. Vérifiez le réseau.");} finally {setEnCours(false);}}}>
        <div className="grid grid-cols-2 gap-3"><label>Heure début<ChampHeure className="field" value={debut} onChange={(h) => {setDebut(h);setManuel(null);}} invalide={signale && !heureDebut} /></label><label>Heure fin<ChampHeure className="field" value={fin} onChange={(h) => {setFin(h);setManuel(null);}} invalide={signale && !heureFin} /></label></div>
        {signale && incomplet && <p role="alert" className="text-sm font-semibold text-destructive-text">Renseignez l'heure de début et l'heure de fin de l'astreinte (ex. 1830), ou désactivez « Passer en astreinte ».</p>}
        <label className="flex min-h-14 items-center justify-between font-bold">Passer en astreinte<input className="bigcheck" type="checkbox" role="switch" checked={astreinte} onChange={e=>setManuel(e.target.checked)} /></label>
        {astreinte && <><p role="status">{explicationAstreinte(segmentsAstreinte(i.date,heureDebut,heureFin,i.dureeMinutes),heureDebut,heureFin,i.trajetMinutes ?? 0)}</p><label>Motif<input className="field" value={motif} maxLength={500} onChange={e=>setMotif(e.target.value)} /></label></>}
        <button type="submit" className="tap tap-action" disabled={enCours}>{enCours ? "Enregistrement…" : "Enregistrer"}</button>
      </form>
    </DialogContent></Dialog>
  </>;
}
