import { estAdminConcession } from "@/lib/traite";
import { createFileRoute } from "@tanstack/react-router";
import { Pastille } from "@/components/identite-technique";
import { Page } from "@/components/page";
import { useStore } from "@/lib/store";
import { aujourdhui, compteursCompresseurs, compteursPeriode, debutPeriode, formatDateCourte, formatDuree, interventionsPeriode, listeCompresseurs, PERIODES_STATS, statistiques, topPannes, type PeriodeStats } from "@/lib/traite";

const DESCRIPTION = "Indicateurs de la concession : interventions, temps de dépannage, astreinte, équipements et pièces les plus sollicités.";

export const Route = createFileRoute("/_authenticated/stats")({
  // `archive=0` : les rapports déjà saisis dans Codial (dont l'historique importé) sont écartés des compteurs et du top des pannes.
  validateSearch: (s: Record<string, unknown>): { periode?: string; archive?: 0 } => ({
    ...(typeof s["periode"] === "string" && s["periode"] !== "30j" ? { periode: s["periode"] } : {}),
    ...(s["archive"] === 0 || s["archive"] === "0" ? { archive: 0 as const } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Stats — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Stats — Lait's Track" },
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
  if (!estAdminConcession(profil)) {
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
  // Compteurs et top des pannes : même période, avec ou sans l'archive Codial.
  const avecArchive = search.archive !== 0;
  const selection = interventionsPeriode(interventions, debut, jour, avecArchive);
  const c = compteursPeriode(selection);
  const pannes = topPannes(selection);
  const maxPannes = Math.max(1, ...pannes.map((p) => p.nombre));
  const compresseurs = compteursCompresseurs(listeCompresseurs(fermes, jour));

  return (
    <Page className="max-w-5xl">
      <h1 className="text-4xl font-bold leading-tight">Stats</h1>
      <p className="mt-1 text-lg text-muted-foreground">
        Du {formatDateCourte(debut)} au {formatDateCourte(jour)}
      </p>
      <div role="group" aria-label="Période" className="mt-4 flex flex-wrap gap-2">
        {PERIODES_STATS.map((p) => (
          <Pastille key={p.id} actif={periode === p.id} onClick={() => void navigate({ to: ".", search: (avant) => ({ ...(avant.archive === 0 ? { archive: 0 as const } : {}), ...(p.id === "30j" ? {} : { periode: p.id }) }), replace: true })}>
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

      <h2 className={TITRE}>Compteurs de la période</h2>
      <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
        <input
          type="checkbox"
          role="switch"
          className="bigcheck"
          checked={avecArchive}
          onChange={(e) => void navigate({ to: ".", search: (avant) => ({ ...(avant.periode ? { periode: avant.periode } : {}), ...(e.target.checked ? {} : { archive: 0 as const }) }), replace: true })}
        />
        <span>
          Inclure l'archive Codial
          <span className="block text-sm font-normal text-muted-foreground">Rapports déjà saisis dans Codial, dont l'historique importé. Décochez pour ne voir que les tendances récentes.</span>
        </span>
      </label>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicateur titre="Interventions" valeur={String(c.interventions)} detail={avecArchive ? "Archive Codial incluse" : "Hors archive Codial"} />
        <Indicateur titre="Temps total" valeur={formatDuree(c.minutes)} detail="Durées saisies sur les rapports" />
        <Indicateur titre="Astreinte / journée" valeur={`${c.partAstreinte} %`} detail={`${c.astreinte} en astreinte · ${c.journee} en journée`} />
        <Indicateur titre="Compresseurs à jour" valeur={`${compresseurs["a-jour"]} / ${fermes.length}`} detail={`${compresseurs.retard} en retard · ${compresseurs["a-faire"]} à faire`} />
      </div>

      <h2 className={TITRE}>Top des pannes</h2>
      <p className="mt-1 text-muted-foreground">Dépannages regroupés par mots-clés de la description (« PB LAVAGE VMS1 » et « Pb lavage V300 » comptent ensemble).</p>
      {pannes.length === 0 ? (
        <p className={VIDE}>{avecArchive ? "Aucun dépannage sur cette période." : "Aucun dépannage hors archive Codial sur cette période."}</p>
      ) : (
        <ol className="panel mt-3 flex flex-col gap-3 p-4">
          {pannes.map((p) => (
            <li key={p.panne}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 font-semibold">
                <span className="truncate">{p.panne}</span>
                <span className="whitespace-nowrap tabular-nums">
                  {p.nombre} <span className="font-normal text-muted-foreground">· {p.part} %{p.minutes > 0 ? ` · ${formatDuree(p.minutes)}` : ""}</span>
                </span>
              </div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-secondary" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${(p.nombre / maxPannes) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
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
