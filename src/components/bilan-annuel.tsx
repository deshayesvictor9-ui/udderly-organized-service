import { useQueryClient } from "@tanstack/react-query";
import { FileBarChart } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useHistoriqueDe, useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import { aujourdhui, donneesBilan, type Ferme } from "@/lib/traite";

/** Bouton "Bilan annuel PDF" de la fiche ferme : choix de l'année, puis document client (sans notes entre techs). */
export function BilanAnnuel({ ferme }: { ferme: Ferme }) {
  const { concession, tousEquipements, logoUrl } = useStore();
  const courante = Number(aujourdhui().slice(0, 4));
  const [ouvert, setOuvert] = useState(false);
  const [annee, setAnnee] = useState(courante);
  const [enCours, setEnCours] = useState(false);

  const ids = new Set(tousEquipements.filter((e) => e.fermeId === ferme.id).map((e) => e.id));
  // Toutes les années de la ferme, archives de plus de 12 mois comprises.
  // Si elles n'ont pas pu être lues, aucun PDF n'est produit : un bilan sans ses archives serait faux.
  const { interventions, chargement, erreur } = useHistoriqueDe([...ids], true, ferme.id);
  const qc = useQueryClient();
  const annees = [...new Set([courante, ...interventions.map((i) => Number(i.date.slice(0, 4)))])].filter((a) => a > 0).sort((a, b) => b - a);
  const nombre = interventions.filter((i) => i.date.startsWith(`${annee}-`)).length;

  async function generer() {
    if (erreur || chargement) return;
    setEnCours(true);
    try {
      const { genererBilanPdf, nomFichierBilan } = await import("@/lib/bilan-pdf");
      const d = { ...donneesBilan(concession, ferme, tousEquipements, interventions, annee, aujourdhui()), ...(logoUrl ? { logo: logoUrl } : {}) };
      await remettreFichier(genererBilanPdf(d), nomFichierBilan(d));
      setOuvert(false);
    } catch {
      toast.error("Le bilan n'a pas pu être créé. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <>
      <button type="button" className="tap tap-outline w-full" onClick={() => setOuvert(true)}>
        <FileBarChart className="size-7 shrink-0" aria-hidden />
        Bilan annuel PDF
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Bilan annuel PDF</DialogTitle>
            <DialogDescription className="text-base">Document client pour {ferme.nom} : équipements, suivi des entretiens (préventif, Optitraite, compresseur), interventions de l'année et pièces remplacées.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 font-semibold">
              Année
              <select className="field font-normal" value={annee} onChange={(e) => setAnnee(Number(e.target.value))}>
                {annees.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
            {erreur ? (
              <div role="alert" className="flex flex-col gap-2 rounded-xl border-2 border-destructive p-3 font-semibold">
                <p>L'historique de cette ferme n'a pas pu être chargé en entier (réseau). Le bilan serait incomplet : il n'est pas créé.</p>
                <button type="button" className="tap tap-outline w-full" onClick={() => void qc.invalidateQueries({ predicate: (q) => q.state.status === "error" })}>
                  Réessayer le chargement
                </button>
              </div>
            ) : (
              <p className="text-muted-foreground" role="status">
                {chargement ? "Chargement de l'historique…" : `${nombre} intervention${nombre > 1 ? "s" : ""} en ${annee}.`}
              </p>
            )}
            <button type="button" className="tap tap-action w-full" onClick={() => void generer()} disabled={enCours || erreur || chargement}>
              {enCours ? "Création…" : "Télécharger / Partager le bilan"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
