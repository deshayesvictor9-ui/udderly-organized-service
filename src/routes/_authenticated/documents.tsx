import { createFileRoute } from "@tanstack/react-router";
import { Documents, type ReglageDocuments } from "@/components/documents";

const DESCRIPTION = "Manuels et schémas techniques de la concession, avec recherche dans tous les dossiers.";

/** `vue` : « liens » (absent = fichiers) ; `dossier` : dossier ouvert ; `q` : recherche. */
type Recherche = { vue?: "liens"; dossier?: string; q?: string };

function lire(s: Record<string, unknown>): Recherche {
  const texte = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 500) : "");
  const dossier = texte(s["dossier"]);
  const q = texte(s["q"]);
  return { ...(s["vue"] === "liens" ? { vue: "liens" as const } : {}), ...(dossier ? { dossier } : {}), ...(q ? { q } : {}) };
}

export const Route = createFileRoute("/_authenticated/documents")({
  validateSearch: lire,
  head: () => ({
    meta: [
      { title: "Documents — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Documents — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PageDocuments,
});

function PageDocuments() {
  const recherche = Route.useSearch();
  const naviguer = Route.useNavigate();
  const regler = (r: ReglageDocuments, remplacer = false) =>
    void naviguer({
      to: ".",
      replace: remplacer,
      // Une valeur null retire le réglage de l'adresse.
      search: (avant) => lire({ ...avant, ...r }),
    });
  return <Documents vue={recherche.vue ?? "fichiers"} dossier={recherche.dossier ?? ""} q={recherche.q ?? ""} regler={regler} />;
}
