// Pastille du type d'intervention (dépannage, préventif, conseil) et statut d'envoi du compte-rendu d'un conseil.
import { CheckCircle2, MailX, TriangleAlert } from "lucide-react";
import { useSuiviEnvoi } from "@/lib/envoi-rapport";
import { useEnvoisMail } from "@/lib/store";
import { BADGE_CONSEIL, estConseil, libelleIntervention, type Intervention } from "@/lib/traite";

const COULEUR = {
  depannage: "bg-action text-action-foreground",
  preventif: "bg-primary text-primary-foreground",
  conseil_performance: "bg-success text-success-foreground",
} as const;

export function BadgeType({ intervention: i }: { intervention: Pick<Intervention, "type" | "numeroVisite"> }) {
  return <span className={"rounded-full px-3 py-0.5 text-sm font-bold " + COULEUR[i.type]}>{estConseil(i) ? BADGE_CONSEIL : libelleIntervention(i)}</span>;
}

const quand = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

/** « Mail envoyé / non envoyé » d'un conseil : la base d'abord, sinon ce que cet appareil a lui-même envoyé. */
export function StatutMailConseil({ intervention }: { intervention: Pick<Intervention, "id" | "type"> }) {
  return estConseil(intervention) ? <Statut id={intervention.id} /> : null;
}

function Statut({ id }: { id: string }) {
  const envois = useEnvoisMail();
  const suivi = useSuiviEnvoi(id);
  const partage = envois.data?.get(id);
  const envoye = partage ? { email: partage.destinataire, quand: partage.envoyeLe } : suivi?.etat === "envoye" ? suivi : null;
  if (envoye)
    return (
      <span className="inline-flex max-w-full items-center gap-1 text-sm font-semibold text-muted-foreground">
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
        <span className="min-w-0 break-all">
          Mail envoyé à {envoye.email}
          {quand(envoye.quand) ? ` le ${quand(envoye.quand)}` : ""}
        </span>
      </span>
    );
  if (suivi?.etat === "echec")
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold text-destructive-text">
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        Mail non parti
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground">
      <MailX className="size-4 shrink-0" aria-hidden />
      {envois.isPending ? "Statut du mail…" : "Mail non envoyé"}
    </span>
  );
}
