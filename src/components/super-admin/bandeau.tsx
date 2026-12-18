import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { ouvrirConcession } from "@/lib/super-admin.functions";

/** Le serveur n'a pas répondu normalement : on montre la raison reçue. */
export function messageEchec(e: unknown): string {
  const detail = e instanceof Error ? e.message : String(e);
  if (/unauthorized/i.test(detail)) return "Session expirée : reconnectez-vous, puis réessayez.";
  if (/forbidden/i.test(detail)) return "Action réservée au Super-Admin.";
  return `Le serveur n'a pas répondu correctement : ${detail || "réseau indisponible"}`;
}

/** Bascule la concession consultée (null = revenir à la sienne), puis recharge toutes les données. */
export function useBasculeConcession() {
  const ouvrir = useServerFn(ouvrirConcession);
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (id: string | null) => ouvrir({ data: { id } }),
    onSuccess: async (resultat, id) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      // Les pages ouvertes appartiennent à l'ancienne concession : on repart d'une page sûre.
      await navigate({ to: id ? "/" : "/super-admin" });
      await qc.resetQueries();
    },
    onError: (e) => toast.error(messageEchec(e)),
  });
}

/** Rappel permanent, en haut de l'écran, que le Super-Admin travaille dans la concession d'un client. */
export function BandeauSuperAdmin() {
  const { profil } = useStore();
  const bascule = useBasculeConcession();
  if (!profil.inspection) return null;
  return (
    <div role="status" className="bg-action text-action-foreground">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2">
        <p className="flex min-w-0 items-center gap-2 font-semibold leading-tight">
          <ShieldCheck className="size-6 shrink-0" aria-hidden />
          <span className="min-w-0">
            Mode Super-Admin — Vous gérez actuellement : <strong className="break-words">{profil.inspection.nom}</strong>
          </span>
        </p>
        <button
          type="button"
          className="flex min-h-12 shrink-0 items-center gap-2 rounded-lg border-2 border-action-foreground px-3 font-display text-base font-bold hover:bg-action-foreground/15 focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60"
          disabled={bascule.isPending}
          onClick={() => bascule.mutate(null)}
        >
          <Undo2 className="size-5" aria-hidden />
          <span className="max-sm:sr-only">Revenir à ma concession</span>
          <span className="sm:hidden" aria-hidden>
            Revenir
          </span>
        </button>
      </div>
    </div>
  );
}
