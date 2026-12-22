import { FileDown, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { photosDuRapport, useStore } from "@/lib/store";
import { remettreFichier } from "@/lib/telechargement";
import { donneesRapport, fermeIdDe, lienMailSecretariat, type DonneesRapport, type Intervention } from "@/lib/traite";
import { cn } from "@/lib/utils";

const charger = () => import("@/lib/rapport-pdf");

type Props = { intervention: Intervention; compact?: boolean; className?: string };

/** Données du rapport d'une intervention. Les notes entre techs n'y figurent jamais (voir donneesRapport). */
function useDonneesRapport(intervention: Intervention): () => DonneesRapport {
  const { concession, equipements, fermes } = useStore();
  return () => {
    const eq = intervention.equipementId ? equipements.find((e) => e.id === intervention.equipementId) : undefined;
    // Hors robot : la ferme est portée par l'intervention ; le rapport affiche « Autre (hors robot) » ou la précision saisie.
    const fermeId = fermeIdDe(intervention, eq);
    const ferme = fermeId ? fermes.find((f) => f.id === fermeId) : undefined;
    return donneesRapport(concession, intervention, eq, ferme, equipements);
  };
}

/** Rapport PDF d'une intervention, avec le logo et les coordonnées de la concession. */
export function BoutonPdf({ intervention, compact, className }: Props) {
  const { logoUrl } = useStore();
  const donnees = useDonneesRapport(intervention);
  const [enCours, setEnCours] = useState(false);

  // Préchargé dès l'affichage : au clic, le fichier part sans attente (exigé par les iPhone).
  // Fiche détaillée : les photos du rapport sont lues d'avance elles aussi.
  const chemins = intervention.photos;
  const clePhotos = chemins.join("|");
  useEffect(() => {
    void charger().catch(() => {});
    if (!compact && chemins.length > 0) void photosDuRapport(chemins).catch(() => {});
  }, [compact, clePhotos]); // eslint-disable-line react-hooks/exhaustive-deps

  async function generer() {
    setEnCours(true);
    try {
      const { genererRapportPdf, nomFichierRapport } = await charger();
      // Le logo est déjà en mémoire s'il a pu être lu ; sinon le rapport sort sans logo.
      // Photos : quelques secondes au plus, pour que le fichier parte toujours ; sinon le rapport sort sans elles.
      const photos = chemins.length > 0 ? await Promise.race([photosDuRapport(chemins).catch(() => [] as string[]), new Promise<string[]>((ok) => setTimeout(() => ok([]), 4000))]) : [];
      if (photos.length < chemins.length) toast.info("Réseau lent : certaines photos n'ont pas pu être ajoutées au PDF.");
      const d = { ...donnees(), ...(logoUrl ? { logo: logoUrl } : {}), ...(photos.length > 0 ? { photos } : {}) };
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

/** Ouvre le logiciel de mail avec le récapitulatif de l'intervention, adressé au secrétariat. */
export function BoutonMail({ intervention, compact, className }: Props) {
  const { concession } = useStore();
  const donnees = useDonneesRapport(intervention);
  return (
    <a
      href={lienMailSecretariat(concession.emailSecretariat, donnees())}
      aria-label={compact ? "Mail secrétariat" : undefined}
      title={compact ? "Mail secrétariat" : undefined}
      className={cn(compact ? "tap tap-outline min-h-11 px-3 text-base" : "tap tap-outline w-full", className)}
    >
      <Mail className={compact ? "size-5" : "size-6"} aria-hidden />
      {compact ? "Mail" : "Mail secrétariat"}
    </a>
  );
}
