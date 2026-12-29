import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Check, DoorOpen, Pencil, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AvisIa } from "@/components/super-admin/avis-ia";
import { Page } from "@/components/page";
import { messageEchec, useBasculeConcession } from "@/components/super-admin/bandeau";
import { CLE_CONCESSIONS, ConcessionDialog, EquipeDialog, SupprimerDialog } from "@/components/super-admin/dialogues";
import { useStore } from "@/lib/store";
import { accepterConcession, listerConcessions, type ConcessionGeree } from "@/lib/super-admin.functions";

const DESCRIPTION = "Gestion de toutes les concessions clientes de Lait's Track, réservée au propriétaire de l'application.";

export const Route = createFileRoute("/_authenticated/super-admin")({
  head: () => ({
    meta: [
      { title: "Super-Admin — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Super-Admin — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Garde,
});

// Tout autre compte est renvoyé à l'accueil ; le serveur refuse de toute façon chacune des actions.
function Garde() {
  const { profil } = useStore();
  return profil.superAdmin ? <SuperAdmin /> : <Navigate to="/" replace />;
}

type Ouvert = { quoi: "creer" } | { quoi: "modifier" | "equipe" | "supprimer"; concession: ConcessionGeree };

function Compteur({ titre, valeur }: { titre: string; valeur: number }) {
  return (
    <div className="panel p-4">
      <p className="text-sm font-semibold text-muted-foreground">{titre}</p>
      <p className="mt-1 font-display text-4xl font-bold leading-none text-primary-text">{valeur}</p>
    </div>
  );
}

function Statut({ active, enAttente }: { active: boolean; enAttente: boolean }) {
  return (
    <span className={"shrink-0 rounded-full border-2 px-3 py-0.5 text-sm font-bold " + (enAttente ? "border-warning bg-warning-soft text-warning-soft-foreground" : active ? "border-success bg-success/10 text-success" : "border-destructive bg-destructive/10 text-destructive")}>
      {enAttente ? "En attente" : active ? "Active" : "Suspendue"}
    </span>
  );
}

function SuperAdmin() {
  const { profil } = useStore();
  const lister = useServerFn(listerConcessions);
  const liste = useQuery({ queryKey: CLE_CONCESSIONS, queryFn: () => lister() });
  const bascule = useBasculeConcession();
  const qc = useQueryClient();
  const accepter = useServerFn(accepterConcession);
  const acceptation = useMutation({
    mutationFn: (id: string) => accepter({ data: { id } }),
    onSuccess: (r) => (r.ok ? toast.success("Concession acceptée : elle est ouverte.") : toast.error(r.erreur)),
    onError: (e) => toast.error(messageEchec(e)),
    onSettled: () => void qc.invalidateQueries({ queryKey: CLE_CONCESSIONS }),
  });
  const [ouvert, setOuvert] = useState<Ouvert | null>(null);
  const concessions = liste.data?.concessions ?? [];
  const maConcessionId = liste.data?.maConcessionId ?? "";
  const vueId = liste.data?.inspecteeId ?? maConcessionId;
  const total = (champ: "membres" | "robots") => concessions.reduce((somme, c) => somme + c[champ], 0);
  const fermer = () => setOuvert(null);
  const action = "tap tap-outline min-w-0 px-3 text-lg";

  return (
    <Page className="max-w-5xl">
      <h1 className="flex items-center gap-3 text-4xl font-bold leading-tight">
        <ShieldCheck className="size-9 shrink-0 text-primary-text" aria-hidden />
        Super-Admin
      </h1>
      <p className="mt-1 text-lg text-muted-foreground">Toutes les concessions clientes de Lait's Track.</p>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Compteur titre="Concessions actives" valeur={concessions.filter((c) => c.active && !c.enAttente).length} />
        <Compteur titre="Utilisateurs" valeur={total("membres")} />
        <Compteur titre="Robots suivis" valeur={total("robots")} />
      </div>

      <button type="button" className="tap tap-action mt-5 w-full sm:w-auto" onClick={() => setOuvert({ quoi: "creer" })}>
        <Plus className="size-6" aria-hidden />
        Nouvelle concession
      </button>

      <AvisIa />

      <h2 className="mt-7 text-2xl font-bold">Concessions{liste.data ? ` (${concessions.length})` : ""}</h2>
      {liste.isPending && (
        <p role="status" className="panel mt-3 p-4 text-muted-foreground">
          Chargement…
        </p>
      )}
      {liste.isError && (
        <div role="alert" className="panel mt-3 flex flex-col gap-3 p-4">
          <p className="font-semibold">{messageEchec(liste.error)}</p>
          <button type="button" className="tap tap-outline" onClick={() => void liste.refetch()}>
            Réessayer
          </button>
        </div>
      )}

      <ul className="mt-3 flex flex-col gap-4">
        {concessions.map((c) => {
          const laMienne = c.id === maConcessionId;
          const affichee = c.id === vueId;
          return (
            <li key={c.id} className="panel p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 text-2xl font-bold leading-tight">
                    <Building2 className="size-6 shrink-0 text-primary-text" aria-hidden />
                    <span className="min-w-0 break-words">{c.nom}</span>
                  </h3>
                  <p className="mt-1 break-words text-muted-foreground">
                    {[laMienne ? "Votre concession" : "", c.adresse, c.telephone, c.emailSecretariat].filter(Boolean).join(" · ") || "Coordonnées non renseignées"}
                  </p>
                </div>
                <Statut active={c.active} enAttente={c.enAttente === true} />
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                {(
                  [
                    ["Membres", c.membres],
                    ["Fermes", c.fermes],
                    ["Robots", c.robots],
                    ["Interventions", c.interventions],
                  ] as const
                ).map(([libelle, valeur]) => (
                  <div key={libelle} className="rounded-lg bg-secondary px-2 py-2">
                    <dt className="text-sm text-muted-foreground">{libelle}</dt>
                    <dd className="font-display text-2xl font-bold leading-tight">{valeur}</dd>
                  </div>
                ))}
              </dl>

              {c.enAttente && (
                <button type="button" className="tap tap-action mt-3 w-full" disabled={acceptation.isPending} onClick={() => acceptation.mutate(c.id)}>
                  <Check className="size-5 shrink-0" aria-hidden />
                  Accepter
                </button>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <button type="button" className={action} onClick={() => setOuvert({ quoi: "modifier", concession: c })}>
                  <Pencil className="size-5 shrink-0" aria-hidden />
                  Modifier
                </button>
                <button type="button" className={action} onClick={() => setOuvert({ quoi: "equipe", concession: c })}>
                  <Users className="size-5 shrink-0" aria-hidden />
                  Équipe
                </button>
                <button
                  type="button"
                  className="tap tap-primary col-span-2 min-w-0 px-3 text-lg lg:col-span-1"
                  disabled={!c.active || c.enAttente === true || affichee || bascule.isPending}
                  onClick={() => bascule.mutate(c.id)}
                >
                  <DoorOpen className="size-5 shrink-0" aria-hidden />
                  {affichee ? "Concession affichée" : c.enAttente ? "En attente : acceptez d'abord" : !c.active ? "Suspendue : réactivez pour ouvrir" : "Ouvrir cette concession"}
                </button>
                <button
                  type="button"
                  className={action + " col-span-2 text-destructive lg:col-span-1"}
                  disabled={laMienne}
                  title={laMienne ? "Votre propre concession ne peut pas être supprimée" : undefined}
                  onClick={() => setOuvert({ quoi: "supprimer", concession: c })}
                >
                  <Trash2 className="size-5 shrink-0" aria-hidden />
                  Supprimer
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {ouvert?.quoi === "creer" && <ConcessionDialog concession={null} maConcessionId={maConcessionId} onFerme={fermer} />}
      {ouvert?.quoi === "modifier" && <ConcessionDialog concession={ouvert.concession} maConcessionId={maConcessionId} onFerme={fermer} />}
      {ouvert?.quoi === "equipe" && <EquipeDialog concession={ouvert.concession} monId={profil.id} onFerme={fermer} />}
      {ouvert?.quoi === "supprimer" && <SupprimerDialog concession={ouvert.concession} onFerme={fermer} />}
    </Page>
  );
}
