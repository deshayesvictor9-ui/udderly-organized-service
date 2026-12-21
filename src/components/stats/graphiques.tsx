// Graphiques des statistiques (Recharts). Les couleurs suivent la charte et changent avec le mode sombre.
import type { CSSProperties } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { PointCompare } from "@/lib/stats";
import { libelleMois } from "@/lib/traite";

const TEINTES = {
  depannage: { light: "#004B93", dark: "#5AA9E6" },
  preventif: { light: "#0088CE", dark: "#38BDF8" },
  astreinte: { light: "#D97706", dark: "#FBBF24" },
  autre: { light: "#64748B", dark: "#94A3B8" },
  precedent: { light: "#94A3B8", dark: "#64748B" },
  rouge: { light: "#DC2626", dark: "#F87171" },
} as const;

const CONFIG_INTERVENTIONS = {
  depannage: { label: "Dépannage", theme: TEINTES.depannage },
  preventif: { label: "Préventif", theme: TEINTES.preventif },
  astreinte: { label: "Astreinte", theme: TEINTES.astreinte },
  autre: { label: "Autre (hors robot)", theme: TEINTES.autre },
  totalPrecedent: { label: "Total période précédente", theme: TEINTES.rouge },
} satisfies ChartConfig;

const CONFIG_HEURES = {
  heures: { label: "Heures", theme: TEINTES.preventif },
  heuresPrecedent: { label: "Heures période précédente", theme: TEINTES.precedent },
} satisfies ChartConfig;

/** "2026-12" -> "déc. 26". */
const moisCourt = (mois: string): string => {
  const [nom = "", annee = ""] = libelleMois(mois, true).split(" ");
  return `${nom.toLowerCase()} ${annee.slice(2)}`;
};
const titreMois = (_: unknown, donnees: readonly { payload?: { mois?: string } }[]) => libelleMois(donnees[0]?.payload?.mois ?? "");
const CADRE = "aspect-auto h-72 w-full";
const MARGES = { top: 8, right: 8, left: -18, bottom: 0 };

/** Interventions par mois, empilées par type ; la courbe rouge superpose le total de la période précédente. */
export function GraphiqueInterventions({ points }: { points: PointCompare[] }) {
  const compare = points.some((p) => p.totalPrecedent !== null);
  return (
    <ChartContainer config={CONFIG_INTERVENTIONS} className={CADRE}>
      <ComposedChart data={points} margin={MARGES} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="mois" tickFormatter={moisCourt} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={titreMois} />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="depannage" stackId="type" fill="var(--color-depannage)" />
        <Bar dataKey="preventif" stackId="type" fill="var(--color-preventif)" />
        <Bar dataKey="astreinte" stackId="type" fill="var(--color-astreinte)" />
        <Bar dataKey="autre" stackId="type" fill="var(--color-autre)" radius={[3, 3, 0, 0]} />
        {compare && <Line dataKey="totalPrecedent" type="monotone" stroke="var(--color-totalPrecedent)" strokeWidth={2} strokeDasharray="5 4" dot={false} />}
      </ComposedChart>
    </ChartContainer>
  );
}

/** Heures passées par mois, avec la période précédente en barres grises à côté. */
export function GraphiqueHeures({ points }: { points: PointCompare[] }) {
  const compare = points.some((p) => p.minutesPrecedent !== null);
  const donnees = points.map((p) => ({ mois: p.mois, heures: Math.round(p.minutes / 6) / 10, heuresPrecedent: p.minutesPrecedent === null ? null : Math.round(p.minutesPrecedent / 6) / 10 }));
  return (
    <ChartContainer config={CONFIG_HEURES} className={CADRE}>
      <ComposedChart data={donnees} margin={MARGES} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="mois" tickFormatter={moisCourt} tickLine={false} axisLine={false} minTickGap={16} />
        <YAxis tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={titreMois} />} />
        <ChartLegend content={<ChartLegendContent />} />
        {compare && <Bar dataKey="heuresPrecedent" fill="var(--color-heuresPrecedent)" radius={[3, 3, 0, 0]} />}
        <Bar dataKey="heures" fill="var(--color-heures)" radius={[3, 3, 0, 0]} />
      </ComposedChart>
    </ChartContainer>
  );
}

const TEINTE_PART: Record<string, { light: string; dark: string }> = {
  depannage: TEINTES.depannage,
  preventif: TEINTES.preventif,
  astreinte: TEINTES.astreinte,
  autre: TEINTES.autre,
  semaine: TEINTES.depannage,
  weekend: TEINTES.preventif,
};

/** Répartition en anneau, avec la légende chiffrée à côté (lisible sans le graphique). */
export function Repartition({ titre, parts }: { titre: string; parts: { cle: string; libelle: string; nombre: number }[] }) {
  const total = parts.reduce((n, p) => n + p.nombre, 0);
  const config = Object.fromEntries(parts.map((p) => [p.cle, { label: p.libelle, theme: TEINTE_PART[p.cle] ?? TEINTES.autre }])) satisfies ChartConfig;
  return (
    <div className="panel p-4">
      <h3 className="text-lg font-bold">{titre}</h3>
      {total === 0 ? (
        <p className="mt-2 text-muted-foreground">Aucune intervention sur la période.</p>
      ) : (
        <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
          <ChartContainer config={config} className="aspect-square h-36">
            <PieChart>
              <ChartTooltip content={<ChartTooltipContent nameKey="cle" hideLabel />} />
              <Pie data={parts.filter((p) => p.nombre > 0)} dataKey="nombre" nameKey="cle" innerRadius={34} outerRadius={64} strokeWidth={2}>
                {parts
                  .filter((p) => p.nombre > 0)
                  .map((p) => (
                    <Cell key={p.cle} fill={`var(--color-${p.cle})`} />
                  ))}
              </Pie>
            </PieChart>
          </ChartContainer>
          <ul className="flex min-w-0 flex-col gap-1.5">
            {parts.map((p) => (
              <li key={p.cle} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                <span aria-hidden className="teinte teinte-point size-3 rounded-sm" style={{ "--teinte": (TEINTE_PART[p.cle] ?? TEINTES.autre).light, "--teinte-sombre": (TEINTE_PART[p.cle] ?? TEINTES.autre).dark } as CSSProperties} />
                <span className="truncate">{p.libelle}</span>
                <span className="whitespace-nowrap font-semibold tabular-nums">
                  {p.nombre} <span className="font-normal text-muted-foreground">· {Math.round((p.nombre / total) * 100)} %</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
