// Agenda : lecture des créneaux et bandeaux enregistrés, import du planning PDF et saisie à la main.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, Loader2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { libelleSemaine } from "@/lib/agenda-regles";
import { chargerPlanningImporte, enregistrerCreneau, importerPlanningPdf, supprimerCreneau, type EtatPlanning } from "@/lib/planning.functions";
import { PDF_MAX_OCTETS } from "@/lib/planning-regles";
import type { DernierImport, ResultatCreneau, SaisieCreneau } from "@/lib/planning.server";
import { useStore } from "@/lib/store";
import { formatDate } from "@/lib/traite";

const cleRacine = "planning-importe";

export function usePlanningImporte(semaine: string) {
  const { profil } = useStore();
  const charger = useServerFn(chargerPlanningImporte);
  const lecture = useQuery({ queryKey: [cleRacine, profil.id, profil.concessionId, semaine], queryFn: () => charger({ data: { semaine } }), staleTime: 60_000 });
  const etat: EtatPlanning | undefined = lecture.data;
  const ok: Extract<EtatPlanning, { etat: "ok" }> | null = etat?.etat === "ok" ? (etat as Extract<EtatPlanning, { etat: "ok" }>) : null;
  return {
    evenements: ok?.evenements ?? [],
    bandeaux: ok?.bandeaux ?? [],
    dernierImport: ok?.dernierImport ?? null,
    baseAbsente: etat?.etat === "base-absente",
    enEchec: lecture.isError || etat?.etat === "indisponible",
    /** Un planning ou des créneaux existent pour cette semaine. */
    present: Boolean(ok && (ok.evenements.length > 0 || ok.bandeaux.length > 0)),
  };
}

/** Ajout, modification et suppression d'un créneau manuel ; droits revérifiés par le serveur. */
export function useCreneauxManuels() {
  const enregistrerServeur = useServerFn(enregistrerCreneau);
  const supprimerServeur = useServerFn(supprimerCreneau);
  const qc = useQueryClient();
  const executer = useCallback(
    async (appel: () => Promise<ResultatCreneau>, succes: string) => {
      try {
        const r = await appel();
        if (!r.ok) {
          toast.error(r.erreur, { id: "planning" });
          return false;
        }
        await qc.invalidateQueries({ queryKey: [cleRacine] });
        toast.success(succes, { id: "planning" });
        return true;
      } catch {
        toast.error("Enregistrement impossible. Vérifiez le réseau et réessayez.", { id: "planning" });
        return false;
      }
    },
    [qc],
  );
  return {
    enregistrer: (saisie: SaisieCreneau) => executer(() => enregistrerServeur({ data: saisie }), "Créneau enregistré."),
    supprimer: (id: string) => executer(() => supprimerServeur({ data: { id } }), "Créneau supprimé."),
  };
}

const lireEnBase64 = (fichier: File) =>
  new Promise<string>((ok, echec) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(String(lecteur.result).replace(/^data:[^,]*,/, ""));
    lecteur.onerror = () => echec(new Error("Fichier illisible."));
    lecteur.readAsDataURL(fichier);
  });

const quand = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Bouton compact de l'en-tête, réservé aux administrateurs et au secrétariat (revérifié par le serveur). */
export function BoutonImportPdf({ voirSemaine, desactive, className }: { voirSemaine: (lundi: string) => void; desactive: boolean; className: string }) {
  const importer = useServerFn(importerPlanningPdf);
  const qc = useQueryClient();
  const champ = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(fichier: File) {
    if (fichier.size > PDF_MAX_OCTETS) return void toast.error("PDF trop lourd : 5 Mo au maximum.", { id: "planning" });
    setEnvoi(true);
    toast.loading("Lecture du planning…", { id: "planning" });
    try {
      const r = await importer({ data: { fichier: fichier.name, pdfBase64: await lireEnBase64(fichier) } });
      if (!r.ok) return void toast.error(r.erreur, { id: "planning", duration: 8000 });
      await qc.invalidateQueries({ queryKey: [cleRacine] });
      const pluriel = r.nbEvenements > 1 ? "x" : "";
      toast.success(`${r.nbEvenements} créneau${pluriel} importé${r.nbEvenements > 1 ? "s" : ""} : semaine du ${libelleSemaine(r.semaine)}.${r.methode === "ia" ? " PDF lu par l'IA : vérifiez les noms." : ""}`, { id: "planning", duration: 8000 });
      voirSemaine(r.semaine);
    } catch {
      toast.error("Import impossible. Vérifiez le réseau et réessayez.", { id: "planning" });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <>
      <input
        ref={champ}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-label="Fichier PDF du planning"
        onChange={(e) => {
          const fichier = e.target.files?.[0];
          e.target.value = "";
          if (fichier) void envoyer(fichier);
        }}
      />
      <button type="button" className={className} aria-label="Importer un planning PDF" title="Importer un planning PDF" disabled={envoi || desactive} onClick={() => champ.current?.click()}>
        {envoi ? <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> : <FileUp className="size-5 shrink-0" aria-hidden />}
        <span className="hidden sm:inline">Importer PDF</span>
      </button>
    </>
  );
}

export function InfoDernierImport({ dernierImport, baseAbsente }: { dernierImport: DernierImport | null; baseAbsente: boolean }) {
  if (baseAbsente)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Pour activer l'import et les créneaux, lancez le script planning-pdf.sql dans Supabase.
      </p>
    );
  if (!dernierImport) return null;
  return (
    <p className="break-words text-xs text-muted-foreground">
      Dernier import le {quand(dernierImport.le)} ({dernierImport.origine === "webhook" ? "automatique" : "manuel"}) : {dernierImport.fichier}, {dernierImport.nbEvenements} créneau{dernierImport.nbEvenements > 1 ? "x" : ""}, semaine du {formatDate(dernierImport.semaine)}.
    </p>
  );
}
