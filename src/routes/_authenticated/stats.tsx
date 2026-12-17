import { createFileRoute } from "@tanstack/react-router";
import { Pastille } from "@/components/identite-technique";
import { Page } from "@/components/page";
import { useStore } from "@/lib/store";
import { aujourdhui, debutPeriode, formatDateCourte, formatDuree, PERIODES_STATS, statistiques, type PeriodeStats } from "@/lib/traite";

const DESCRIPTION = "Indicateurs de la concession : interventions, temps de dépannage, astreinte, équipements et pièces les plus sollicités.";

export const Route = createFileRoute("/_authenticated/stats")({
  validateSearch: (s: Record<string, unknown>): { periode?: string } => (typeof s["periode"] === "string" && s["periode"] !== "30j" ? { periode: s["periode"] } : {}),
  head: () => ({
    meta: [
      { title: "Stats — Lait's Fix" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Stats — Lait's Fix" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Stats,
});

function Indicateur({ titre, valeur, detail }: { titre: string; valeur: string; detail?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-sm font-semibold text-muted-foreground">{titre}</p>
      <p className="mt-1 font-display text-4xl font-bold leading-none text-primary-text">{valeur}</p>
      {detail && <p className="mt-1.5 text-sm">{detail}</p>}
    </div>
  );
}

const TITRE = "mt-7 text-2xl font-bold";
const VIDE = "panel mt-3 p-4 text-muted-foreground";

function Stats() {
  const { profil, interventions, equipements, fermes, astreintes, astreintesChargees } = useStore();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  if (profil.role !== "admin") {
    return (
      <Page>
        <div className="panel p-6 text-center">
          <h1 className="text-3xl font-bold">Stats</h1>
          <p className="mt-2 text-muted-foreground">Cette page est réservée aux administrateurs de la concession.</p>
        </div>
      </Page>
    );
  }
  const periode: PeriodeStats = PERIODES_STATS.find((p) => p.id === search.periode)?.id ?? "30j";
  const jour = aujourdhui();
  const debut = debutPeriode(periode, jour);
  const s = statistiques(interventions, equipements, fermes, astreintes, debut, jour);
  const max = Math.max(1, ...s.parTechnicien.map((t) => t.nombre));

  return (
    <Page className="max-w-5xl">
      <h1 className="text-4xl font-bold leading-tight">Stats</h1>
      <p className="mt-1 text-lg text-muted-foreground">
        Du {formatDateCourte(debut)} au {formatDateCourte(jour)}
      </p>
      <div role="group" aria-label="Période" className="mt-4 flex flex-wrap gap-2">
        {PERIODES_STATS.map((p) => (
          <Pastille key={p.id} actif={periode === p.id} onClick={() => void navigate({ to: ".", search: p.id === "30j" ? {} : { periode: p.id }, replace: true })}>
            {p.label}
          </Pastille>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicateur titre="Interventions" valeur={String(s.total)} detail={`${s.depannages} dépannage${s.depannages > 1 ? "s" : ""} · ${s.preventifs} préventif${s.preventifs > 1 ? "s" : ""}`} />
        <Indicateur titre="Heures de dépannage" valeur={formatDuree(s.minutesDepannage)} />
        <Indicateur titre="En attente de saisie Codial" valeur={String(s.enAttenteCodial)} detail="Rapports de la période" />
        <Indicateur titre="Heures d'astreinte" valeur={astreintesChargees ? formatDuree(s.minutesAstreinte) : "…"} />
      </div>

      <h2 className={TITRE}>Top 5 des équipements les plus chronophages</h2>
      {s.topEquipements.length === 0 ? (
        <p className={VIDE}>Aucun dépannage sur cette période.</p>
      ) : (
        <div className="panel mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                {["Ferme", "Robot", "Dépannages", "Temps cumulé"].map((t) => (
                  <th key={t} scope="col" className="whitespace-nowrap px-3 py-2.5 font-display text-lg font-bold">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.topEquipements.map((e) => (
                <tr key={e.equipementId} className="border-t border-border">
                  <td className="px-3 py-2.5">{e.ferme}</td>
                  <td className="px-3 py-2.5 font-semibold">{e.equipement}</td>
                  <td className="px-3 py-2.5 tabular-nums">{e.depannages}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums">{formatDuree(e.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className={TITRE}>Top 5 des pièces les plus consommées</h2>
      {s.topPieces.length === 0 ? (
        <p className={VIDE}>Aucune pièce posée sur cette période.</p>
      ) : (
        <div className="panel mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                {["Référence", "Désignation", "Quantité posée"].map((t) => (
                  <th key={t} scope="col" className="whitespace-nowrap px-3 py-2.5 font-display text-lg font-bold">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.topPieces.map((p) => (
                <tr key={p.reference} className="border-t border-border">
                  <td className="px-3 py-2.5 font-mono font-semibold">{p.reference}</td>
                  <td className="px-3 py-2.5">{p.designation || "—"}</td>
                  <td className="px-3 py-2.5 font-semibold tabular-nums">{p.quantite}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className={TITRE}>Interventions par technicien</h2>
      {s.parTechnicien.length === 0 ? (
        <p className={VIDE}>Aucune intervention sur cette période.</p>
      ) : (
        <ul className="panel mt-3 flex flex-col gap-3 p-4">
          {s.parTechnicien.map((t) => (
            <li key={t.technicien}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 font-semibold">
                <span className="truncate">{t.technicien}</span>
                <span className="tabular-nums">{t.nombre}</span>
              </div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <div className="h-full rounded-full bg-accent" style={{ width: `${(t.nombre / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
