import { libelleNonLus } from "@/lib/traite";
import { cn } from "@/lib/utils";

/** Pastille rouge des messages non lus ; rien s'il n'y en a pas. */
export function PastilleNonLus({ nombre, className }: { nombre: number; className?: string }) {
  if (nombre <= 0) return null;
  return (
    <span
      aria-label={`${nombre} en attente`}
      className={cn("inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-sm font-bold leading-none text-white", className)}
    >
      {libelleNonLus(nombre)}
    </span>
  );
}
