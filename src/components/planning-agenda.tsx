// Agenda : créneaux et bandeaux issus du planning PDF importé, et le bouton d'import.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { FileUp, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { TantQuOnYEstRendezVous } from "@/components/agenda-tant-quon-y-est";
import { libelleSemaine, nomCourt } from "@/lib/agenda-regles";
import { chargerPlanningImporte, importerPlanningPdf, type EtatPlanning } from "@/lib/planning.functions";
import { LIBELLES_TYPE, libelleRole, PDF_MAX_OCTETS, type BandeauPlanning } from "@/lib/planning-regles";
import type { CreneauImporte } from "@/lib/planning.server";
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
    /** Un planning a été importé pour cette semaine. */
    present: Boolean(ok && (ok.evenements.length > 0 || ok.bandeaux.length > 0)),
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

/** Réservé aux administrateurs et au secrétariat (revérifié par le serveur). */
export function ImportPlanning({ semaine, voirSemaine }: { semaine: string; voirSemaine: (lundi: string) => void }) {
  const { baseAbsente, dernierImport } = usePlanningImporte(semaine);
  const importer = useServerFn(importerPlanningPdf);
  const qc = useQueryClient();
  const champ = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(fichier: File) {
    if (fichier.size > PDF_MAX_OCTETS) return void toast.error("PDF trop lourd : 5 Mo au maximum.", { id: "planning" });
    setEnvoi(true);
    try {
      const r = await importer({ data: { fichier: fichier.name, pdfBase64: await lireEnBase64(fichier) } });
      if (!r.ok) return void toast.error(r.erreur, { id: "planning", duration: 8000 });
      await qc.invalidateQueries({ queryKey: [cleRacine] });
      toast.success(`${r.nbEvenements} créneau${r.nbEvenements > 1 ? "x" : ""} importé${r.nbEvenements > 1 ? "s" : ""} : semaine du ${libelleSemaine(r.semaine)}. Vérifiez les noms.`, { id: "planning", duration: 8000 });
      voirSemaine(r.semaine);
    } catch {
      toast.error("Import impossible. Vérifiez le réseau et réessayez.", { id: "planning" });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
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
      <button type="button" className="tap tap-outline min-h-12" disabled={envoi || baseAbsente} onClick={() => champ.current?.click()}>
        {envoi ? <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden /> : <FileUp className="size-5 shrink-0" aria-hidden />}
        {envoi ? "Analyse du planning…" : "Importer un planning PDF"}
      </button>
      {baseAbsente ? (
        <p className="text-sm text-muted-foreground" role="status">
          Pour activer l'import, lancez le script planning-pdf.sql dans Supabase.
        </p>
      ) : (
        dernierImport && (
          <p className="break-words text-xs text-muted-foreground">
            Dernier import le {quand(dernierImport.le)} ({dernierImport.origine === "webhook" ? "automatique" : "manuel"}) : {dernierImport.fichier}, {dernierImport.nbEvenements} créneau{dernierImport.nbEvenements > 1 ? "x" : ""}, semaine du {formatDate(dernierImport.semaine)}.
          </p>
        )
      )}
    </div>
  );
}

function Pastille({ couleur }: { couleur: string | null }) {
  // Couleur lue dans la légende du PDF : une donnée, pas une couleur de l'application.
  return <span aria-hidden className="inline-block size-3 shrink-0 rounded-full border border-border bg-muted" style={couleur ? { backgroundColor: couleur } : undefined} />;
}

/** « Astreinte + Dépannage : Christophe », d'après les bandeaux du planning de la semaine. */
export function BandeauxSemaine({ bandeaux, membres }: { bandeaux: readonly BandeauPlanning[]; membres: readonly { id: string; nom: string }[] }) {
  if (bandeaux.length === 0) return null;
  const affiche = (b: BandeauPlanning) => {
    const membre = membres.find((m) => m.id === b.technicienId);
    if (!membre) return b.technicienNom;
    const homonyme = membres.find((m) => m.id !== membre.id && nomCourt(m) === nomCourt(membre));
    return nomCourt(membre, homonyme);
  };
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Rôles de la semaine d'après le planning">
      {bandeaux.map((b) => (
        <li key={`${b.technicienNom}-${b.role}`} className="flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-sm">
          <Pastille couleur={b.couleur} />
          <span className="min-w-0 break-words">
            <span className="font-bold">{libelleRole(b.role)}</span> : {affiche(b)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ListeCreneaux({ liste, avecNom = false }: { liste: readonly CreneauImporte[]; avecNom?: boolean }) {
  const { fermes } = useStore();
  return (
    <ul className="mt-1.5 flex flex-col gap-1">
      {liste.map((c) => {
        const ferme = fermes.find((f) => f.id === c.fermeId);
        return (
          <li key={c.id} className="rounded-lg border-l-4 border-border bg-secondary px-2.5 py-1.5 text-sm text-secondary-foreground" style={c.couleur ? { borderLeftColor: c.couleur } : undefined}>
            <span className="font-bold">
              {c.heureDebut ?? "Journée"}
              {c.heureDebut && c.heureFin && `–${c.heureFin}`}
            </span>{" "}
            <span className="break-words">{c.titre}</span>
            <span className="block text-xs opacity-80">
              {LIBELLES_TYPE[c.type]}
              {avecNom && c.technicienNom && ` · ${c.technicienNom}`}
              {ferme && (
                <>
                  {" · "}
                  <Link to="/fermes/$fermeId" params={{ fermeId: ferme.id }} className="font-semibold underline">
                    {ferme.nom}
                  </Link>
                </>
              )}
            </span>
            <TantQuOnYEstRendezVous rendezVous={{ id: c.id, titre: c.titre, lieu: ferme?.nom ?? "" }} />
          </li>
        );
      })}
    </ul>
  );
}
