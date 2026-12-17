import { MoonStar } from "lucide-react";
import type { Intervention } from "@/lib/traite";

/** Badge orange "ASTREINTE", avec les horaires s'ils sont renseignés ; rien pour une intervention normale. */
export function BadgeAstreinte({ intervention }: { intervention: Pick<Intervention, "astreinte" | "heureDebut" | "heureFin"> }) {
  if (!intervention.astreinte) return null;
  const horaires = intervention.heureDebut && intervention.heureFin ? `${intervention.heureDebut}–${intervention.heureFin}` : (intervention.heureDebut ?? intervention.heureFin ?? "");
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning px-2.5 py-0.5 text-sm font-bold text-warning-foreground">
      <MoonStar className="size-4 shrink-0" aria-hidden />
      ASTREINTE{horaires && ` ${horaires}`}
    </span>
  );
}
