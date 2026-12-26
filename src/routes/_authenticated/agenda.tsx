import { createFileRoute } from "@tanstack/react-router";
import { Agenda, type ReglageAgenda, type VueAgenda } from "@/components/agenda";
import { estLundi, lundiDe } from "@/lib/agenda-regles";
import { aujourdhui } from "@/lib/traite";

const DESCRIPTION = "Votre semaine, le planning de l'équipe et le roulement des semaines d'astreinte.";

/** `vue` : « equipe » ou « astreintes » (absent = mon agenda) ; `s` : lundi consulté ; `tech` : technicien filtré ; `de` : premier lundi du planning d'astreinte. */
type Recherche = { vue?: "equipe" | "astreintes"; s?: string; tech?: string; de?: string };

function lire(s: Record<string, unknown>): Recherche {
  const vue = s["vue"];
  const lundi = (v: unknown) => (typeof v === "string" && estLundi(v) ? v : null);
  const semaine = lundi(s["s"]);
  const de = lundi(s["de"]);
  const tech = s["tech"];
  return {
    ...(vue === "equipe" || vue === "astreintes" ? { vue } : {}),
    ...(semaine ? { s: semaine } : {}),
    ...(typeof tech === "string" && /^[0-9a-f-]{36}$/i.test(tech) ? { tech } : {}),
    ...(de ? { de } : {}),
  };
}

export const Route = createFileRoute("/_authenticated/agenda")({
  validateSearch: lire,
  head: () => ({
    meta: [
      { title: "Agenda — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Agenda — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PageAgenda,
});

function PageAgenda() {
  const recherche = Route.useSearch();
  const naviguer = Route.useNavigate();
  const vue: VueAgenda = recherche.vue ?? "moi";
  const regler = (r: ReglageAgenda) =>
    void naviguer({
      to: ".",
      replace: true,
      // Une valeur null retire le réglage de l'adresse ; « Mon agenda » est la vue sans réglage.
      search: (avant) => lire({ ...avant, ...r, ...(r.vue === "moi" ? { vue: null } : {}) }),
    });
  return <Agenda vue={vue} semaine={recherche.s ?? lundiDe(aujourdhui())} tech={recherche.tech ?? null} depuis={recherche.de ?? null} regler={regler} />;
}
