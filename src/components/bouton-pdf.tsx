import { FileDown } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import { donneesRapport, type Intervention } from "@/lib/traite";
import { cn } from "@/lib/utils";

const charger = () => import("@/lib/rapport-pdf");

/** Rapport PDF d'une intervention. Les notes entre techs n'y figurent jamais (voir donneesRapport). */
export function BoutonPdf({ intervention, compact, className }: { intervention: Intervention; compact?: boolean; className?: string }) {
  const { profil, equipements, fermes } = useStore();
  const [enCours, setEnCours] = useState(false);

  // Préchargé dès l'affichage : au clic, le fichier part sans attente (exigé par les iPhone).
  useEffect(() => {
    void charger().catch(() => {});
  }, []);

  async function generer() {
    setEnCours(true);
    try {
      const { genererRapportPdf, nomFichierRapport } = await charger();
      const eq = equipements.find((e) => e.id === intervention.equipementId);
      const ferme = fermes.find((f) => f.id === eq?.fermeId);
      const d = donneesRapport(profil.concessionNom, intervention, eq, ferme);
      await remettreFichier(genererRapportPdf(d), nomFichierRapport(d));
    } catch {
      toast.error("Le PDF n'a pas pu être créé. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void generer()}
      disabled={enCours}
      aria-label={compact ? "Télécharger / Partager PDF" : undefined}
      title={compact ? "Télécharger / Partager PDF" : undefined}
      className={cn(compact ? "tap tap-outline min-h-11 px-3 text-base" : "tap tap-outline w-full", className)}
    >
      <FileDown className={compact ? "size-5" : "size-6"} aria-hidden />
      {compact ? "PDF" : "Télécharger / Partager PDF"}
    </button>
  );
}
