import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Pastille } from "@/components/identite-technique";
import { BadgeStatut, BoutonKit } from "@/components/kit-preventif";
import { Page } from "@/components/page";
import { useStore } from "@/lib/store";
import { aujourdhui, echeancierPreventifs, formatDateCourte, libelleModele, type StatutEcheance } from "@/lib/traite";

const DESCRIPTION = "Échéancier des visites préventives des stations de traite, tous les 4 mois, avec l'aperçu du prochain kit.";

const FILTRES = [
  { id: "tous", label: "Tous" },
  { id: "retard", label: "En retard" },
  { id: "ce-mois", label: "Ce mois-ci" },
  { id: "mois-prochain", label: "Mois prochain" },
] as const satisfies readonly { id: "tous" | StatutEcheance; label: string }[];

export const Route = createFileRoute("/_authenticated/preventifs")({
  validateSearch: (search: Record<string, unknown>): { filtre?: string } => {
    const filtre = search["filtre"];
    return typeof filtre === "string" && filtre !== "tous" ? { filtre } : {};
  },
  head: () => ({
    meta: [
      { title: "Préventifs — Lait's Fix" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Préventifs — Lait's Fix" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Preventifs,
});

function Preventifs() {
  const { equipements, fermes, interventions } = useStore();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const filtre = FILTRES.find((f) => f.id === search.filtre)?.id ?? "tous";
  const lignes = echeancierPreventifs(equipements, interventions, aujourdhui());
  const visibles = filtre === "tous" ? lignes : lignes.filter((l) => l.echeance.statut === filtre);
  const fermeDe = (id: string) => fermes.find((f) => f.id === id);

  return (
    <Page>
      <h1 className="text-4xl font-bold leading-tight">Préventifs</h1>
      <p className="mt-1 text-lg text-muted-foreground">Une visite tous les 4 mois. Les plus proches en premier.</p>

      <div role="group" aria-label="Filtrer par échéance" className="mt-4 flex flex-wrap gap-2">
        {FILTRES.map((f) => (
          <Pastille key={f.id} actif={filtre === f.id} onClick={() => void navigate({ to: ".", search: f.id === "tous" ? {} : { filtre: f.id }, replace: true })}>
            {f.label} ({f.id === "tous" ? lignes.length : lignes.filter((l) => l.echeance.statut === f.id).length})
          </Pastille>
        ))}
      </div>

      {lignes.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">
          Aucune station de traite n'a encore de maintenance préventive enregistrée. L'échéancier se remplit dès la première visite.
        </p>
      ) : visibles.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">Aucun robot dans cette catégorie.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {visibles.map(({ equipement: e, echeance }) => {
            const ferme = fermeDe(e.fermeId);
            return (
              <li key={e.id} className="panel p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <Link
                    to="/equipements/$equipementId"
                    params={{ equipementId: e.id }}
                    className="min-w-0 rounded-lg focus-visible:outline-3 focus-visible:outline-ring"
                  >
                    <span className="flex items-center gap-1 font-display text-2xl font-bold text-primary-text">
                      <span className="truncate">{e.nom}</span>
                      <ChevronRight className="size-6 shrink-0" aria-hidden />
                    </span>
                    <span className="block truncate text-muted-foreground">
                      {ferme?.nom ?? "Ferme"}
                      {ferme?.commune && ` · ${ferme.commune}`}
                      {libelleModele(e) && ` · ${libelleModele(e)}`}
                    </span>
                  </Link>
                  <BadgeStatut statut={echeance.statut} />
                </div>
                <dl className="mt-3 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm text-muted-foreground">Dernière visite</dt>
                    <dd className="font-semibold">
                      {echeance.derniereVisite ? `Visite ${echeance.derniereVisite} · ` : ""}
                      {formatDateCourte(echeance.derniereDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Prochaine visite</dt>
                    <dd className="font-semibold">
                      Visite {echeance.prochaineVisite} · vers le {formatDateCourte(echeance.dateEstimee)}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3">
                  <BoutonKit visite={echeance.prochaineVisite} equipement={e} ferme={ferme} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
