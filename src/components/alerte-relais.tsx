// Bandeau prioritaire du Super-Admin : relais d'astreinte non confirmé ou silencieux, toutes concessions.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { PhoneOff } from "lucide-react";
import { alertesRelaisSuperAdmin } from "@/lib/relais.functions";
import { useStore } from "@/lib/store";

export function AlerteRelaisSuperAdmin() {
  const { profil } = useStore();
  return profil.superAdmin ? <Bandeau id={profil.id} /> : null;
}

function Bandeau({ id }: { id: string }) {
  const lire = useServerFn(alertesRelaisSuperAdmin);
  const q = useQuery({ queryKey: ["super-admin", "alertes-relais", id], queryFn: () => lire(), staleTime: 60_000, refetchInterval: 5 * 60_000 });
  const alertes = q.data ?? [];
  if (alertes.length === 0) return null;
  return (
    <div role="alert" className="bg-destructive text-destructive-foreground">
      <Link to="/agenda" search={{ vue: "astreintes" }} className="mx-auto flex max-w-7xl items-start gap-2 px-4 py-2 font-bold leading-snug underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring">
        <PhoneOff className="mt-0.5 size-5 shrink-0" aria-hidden />
        <span className="min-w-0">
          {alertes.map((a) => (
            <span key={a.concessionId} className="block">
              {a.concession} — {a.alerte.message}
            </span>
          ))}
        </span>
      </Link>
    </div>
  );
}
