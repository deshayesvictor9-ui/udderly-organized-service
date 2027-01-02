import { createFileRoute } from "@tanstack/react-router";
import { Agenda, type ReglageAgenda, type VueAgenda } from "@/components/agenda";
import { estLundi, lundiDe } from "@/lib/agenda-regles";
import { aujourdhui } from "@/lib/traite";

const DESCRIPTION = "Votre semaine, le planning de l'équipe et le roulement des semaines d'astreinte.";

/** `vue` : « moi » ou « astreintes » (absent = équipe) ; `s` : lundi consulté ; `tech` : technicien filtré. */
type Recherche = { vue?: "moi" | "astreintes"; s?: string; tech?: string };

function lire(s: Record<string, unknown>): Recherche {
  const vue = s["vue"];
  const lundi = (v: unknown) => (typeof v === "string" && estLundi(v) ? v : null);
  const semaine = lundi(s["s"]);
  const tech = s["tech"];
  return {
    ...(vue === "moi" || vue === "astreintes" ? { vue } : {}),
    ...(semaine ? { s: semaine } : {}),
    ...(typeof tech === "string" && /^[0-9a-f-]{36}$/i.test(tech) ? { tech } : {}),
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
  const vue: VueAgenda = recherche.vue ?? "equipe";
  const regler = (r: ReglageAgenda) =>
    void naviguer({
      to: ".",
      replace: true,
      // Une valeur null retire le réglage de l'adresse ; « Équipe », qui s'ouvre en premier, est la vue sans réglage.
      search: (avant) => lire({ ...avant, ...r, ...(r.vue === "equipe" ? { vue: null } : {}) }),
    });
  return <Agenda vue={vue} semaine={recherche.s ?? lundiDe(aujourdhui())} tech={recherche.tech ?? null} regler={regler} />;
}
