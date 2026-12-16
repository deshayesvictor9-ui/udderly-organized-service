import { createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/page";
import { useStore } from "@/lib/store";
import { aRecommander, formatDate, formatTemps, LIBELLE_TYPE, nombrePieces, trierParDateDesc } from "@/lib/traite";

const DESCRIPTION = "Toutes les interventions récentes à saisir dans Codial, avec les pièces à recommander.";

export const Route = createFileRoute("/_authenticated/secretariat")({
  head: () => ({
    meta: [
      { title: "Secrétariat — TraiteTrack" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Secrétariat — TraiteTrack" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Secretariat,
});

function BadgeRecommander() {
  return (
    <span className="inline-block whitespace-nowrap rounded-full bg-destructive px-2.5 py-0.5 text-sm font-bold text-destructive-foreground">
      À recommander
    </span>
  );
}

function Secretariat() {
  const { interventions, equipements, fermes, basculerCodial } = useStore();
  const lignes = trierParDateDesc(interventions).map((i) => {
    const eq = equipements.find((e) => e.id === i.equipementId);
    const ferme = fermes.find((f) => f.id === eq?.fermeId);
    return { i, equipement: eq?.nom ?? "—", ferme: ferme?.nom ?? "—" };
  });
  const restantes = interventions.filter((i) => !i.saisiCodial).length;

  return (
    <Page className="max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold">Secrétariat</h1>
          <p className="text-lg text-muted-foreground">Interventions récentes</p>
        </div>
        <p className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground">
          {restantes} à saisir dans Codial
        </p>
      </div>

      {/* Tableau pour écran PC */}
      <div className="panel mt-5 hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-left text-base">
          <thead className="bg-primary text-primary-foreground">
            <tr>
              {["Date", "Ferme", "Équipement", "Type", "Temps", "Technicien", "Pièces", "Commande", "Saisi dans Codial"].map((t) => (
                <th key={t} scope="col" className="whitespace-nowrap px-4 py-3 font-display text-lg font-bold">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lignes.map(({ i, equipement, ferme }) => (
              <tr key={i.id} className={"border-t border-border " + (i.saisiCodial ? "bg-muted/60 text-muted-foreground" : "hover:bg-secondary/60")}>
                <td className="whitespace-nowrap px-4 py-3 font-semibold">{formatDate(i.date)}</td>
                <td className="px-4 py-3">{ferme}</td>
                <td className="px-4 py-3">{equipement}</td>
                <td className="px-4 py-3">{LIBELLE_TYPE[i.type]}</td>
                <td className="whitespace-nowrap px-4 py-3">{formatTemps(i)}</td>
                <td className="px-4 py-3">{i.technicien}</td>
                <td className="px-4 py-3 text-center tabular-nums">{nombrePieces(i)}</td>
                <td className="px-4 py-3">{aRecommander(i) && <BadgeRecommander />}</td>
                <td className="px-4 py-3 text-center">
                  <input
                    type="checkbox"
                    className="bigcheck align-middle"
                    checked={i.saisiCodial}
                    onChange={() => basculerCodial(i.id)}
                    aria-label={`Saisi dans Codial : ${formatDate(i.date)}, ${ferme}, ${equipement}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cartes pour téléphone et tablette */}
      <ul className="mt-5 flex flex-col gap-3 lg:hidden">
        {lignes.map(({ i, equipement, ferme }) => (
          <li key={i.id} className={"panel p-4 " + (i.saisiCodial ? "opacity-70" : "")}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
              {aRecommander(i) && <BadgeRecommander />}
            </div>
            <p className="mt-1 text-lg font-semibold">
              {ferme} · {equipement}
            </p>
            <p className="text-muted-foreground">
              {LIBELLE_TYPE[i.type]} · {formatTemps(i)} · {i.technicien} · {nombrePieces(i)} pièce{nombrePieces(i) > 1 ? "s" : ""}
            </p>
            <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 border-t border-border pt-3 font-semibold">
              <input type="checkbox" className="bigcheck" checked={i.saisiCodial} onChange={() => basculerCodial(i.id)} />
              Saisi dans Codial
            </label>
          </li>
        ))}
      </ul>
    </Page>
  );
}
