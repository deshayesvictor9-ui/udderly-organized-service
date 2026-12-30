import { MoonStar } from "lucide-react";
import { useState } from "react";
import { formatDureeLisible, minutesTrajet, type Intervention } from "@/lib/traite";

/** Badge orange "ASTREINTE", avec les horaires s'ils sont renseignés ; rien pour une intervention normale. */
export function BadgeAstreinte({ intervention }: { intervention: Pick<Intervention, "astreinte" | "heureDebut" | "heureFin" | "trajetMinutes"> }) {
  if (!intervention.astreinte) return null;
  const horaires = intervention.heureDebut && intervention.heureFin ? `${intervention.heureDebut}–${intervention.heureFin}` : (intervention.heureDebut ?? intervention.heureFin ?? "");
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning px-2.5 py-0.5 text-sm font-bold text-warning-foreground">
      <MoonStar className="size-4 shrink-0" aria-hidden />
      ASTREINTE{horaires && ` ${horaires}`}{(intervention.trajetMinutes ?? 0) > 0 && ` · trajet +${formatDureeLisible(intervention.trajetMinutes)}`}
    </span>
  );
}


/** Facultatif : ceux qui comptent déjà le trajet dans leur durée ne changent rien. */
export function TempsTrajetAstreinte({ minutes, onChange }: { minutes: number; onChange: (minutes: number) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const actif = ouvert || minutes > 0;
  return (
    <div className="rounded-lg border border-border p-2">
      <button type="button" className="tap-sm min-h-11 w-full" aria-expanded={actif} onClick={() => { setOuvert(!actif); if (actif) onChange(0); }}>
        {actif ? "Retirer le temps de trajet séparé" : "Ajouter un temps de trajet (facultatif)"}
      </button>
      {actif && <>
        <label className="mt-2 flex flex-col gap-1 text-xs font-semibold">
          Temps de trajet aller / retour (minutes)
          <input type="number" inputMode="numeric" className="field-sm text-foreground" min={0} max={2880} value={minutes || ""} placeholder="0" onChange={(e) => onChange(minutesTrajet(e.target.value))} />
        </label>
        <div className="mt-1 grid grid-cols-4 gap-1">
          {[15, 30, 45, 60].map((n) => <button type="button" key={n} className="tap-sm min-h-11" aria-pressed={minutes === n} onClick={() => onChange(n)}>{n === 60 ? "1 h" : `${n} min`}</button>)}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">En plus du temps sur place. Si votre durée inclut déjà le trajet, n’ajoutez rien ici. Les heures de début et de fin restent celles sur place.</p>
      </>}
    </div>
  );
}
