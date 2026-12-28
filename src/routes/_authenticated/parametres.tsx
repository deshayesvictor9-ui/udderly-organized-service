import { createFileRoute, getRouteApi, Link, stripSearchParams } from "@tanstack/react-router";
import { BellRing, Building2, FileText, Info, ListOrdered, PanelBottom, ScanBarcode, Users } from "lucide-react";
import { z } from "zod";
import { Page } from "@/components/page";
import { OngletBarre } from "@/components/parametres/onglet-barre";
import { OngletAPropos } from "@/components/parametres/onglet-a-propos";
import { OngletAlertes } from "@/components/parametres/onglet-alertes";
import { OngletDocs } from "@/components/parametres/onglet-docs";
import { OngletConcession } from "@/components/parametres/onglet-concession";
import { OngletEquipe } from "@/components/parametres/onglet-equipe";
import { OngletMenu } from "@/components/parametres/onglet-menu";
import { OngletPieces } from "@/components/parametres/onglet-pieces";

const DESCRIPTION = "Catalogue de pièces, documents techniques, concession, alertes, préférences, onglets du menu, barre de navigation mobile, équipe et à propos.";

const ONGLETS = [
  { id: "pieces", label: "Pièces & Codes-barres", icon: ScanBarcode },
  { id: "docs", label: "Docs techniques", icon: FileText },
  { id: "concession", label: "Concession", icon: Building2 },
  { id: "alertes", label: "Alertes & App", icon: BellRing },
  { id: "menu", label: "Mes onglets & menu", icon: ListOrdered },
  { id: "barre", label: "Ma barre mobile", icon: PanelBottom },
  { id: "equipe", label: "Équipe & Compte", icon: Users },
  { id: "a-propos", label: "À propos", icon: Info },
] as const;
type Onglet = (typeof ONGLETS)[number]["id"];

const PAR_DEFAUT = { onglet: "pieces", q: "" };

const recherche = z.object({
  onglet: z.string().default("pieces").catch("pieces"),
  q: z.string().default("").catch(""),
  vue: z.string().optional(),
  dossier: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/parametres")({
  validateSearch: recherche,
  search: { middlewares: [stripSearchParams(PAR_DEFAUT)] },
  head: () => ({
    meta: [
      { title: "Paramètres — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Paramètres — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Parametres,
});

const espace = getRouteApi("/_authenticated");

function Parametres() {
  const { onglet: demande, q, vue, dossier } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { email, userId } = espace.useRouteContext();
  const actif: Onglet = ONGLETS.find((o) => o.id === demande)?.id ?? "pieces";

  return (
    <Page>
      <h1 className="text-4xl font-bold">Paramètres</h1>

      <div role="tablist" aria-label="Rubriques des paramètres" className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-primary bg-card p-1.5 md:grid-cols-4 2xl:grid-cols-8">
        {ONGLETS.map(({ id, label, icon: Icon }) => (
          <Link
            key={id}
            to="/parametres"
            search={{ onglet: id }}
            role="tab"
            id={`onglet-${id}`}
            aria-selected={actif === id}
            aria-controls="contenu-onglet"
            className={"tap min-h-16 flex-col gap-1 px-2 text-center text-base leading-tight " + (actif === id ? "tap-primary" : "text-primary hover:bg-secondary")}
          >
            <Icon className="size-6 shrink-0" aria-hidden />
            {label}
          </Link>
        ))}
      </div>

      <div role="tabpanel" id="contenu-onglet" aria-labelledby={`onglet-${actif}`} className="mt-5">
        {actif === "pieces" && (
          <OngletPieces recherche={q} onRecherche={(texte) => void navigate({ to: ".", search: (avant) => ({ ...avant, q: texte }), replace: true })} />
        )}
        {actif === "docs" && <OngletDocs vue={vue === "liens" ? "liens" : "fichiers"} dossier={dossier ?? ""} q={q} regler={(r, remplacer) => void navigate({ to: ".", replace: remplacer ?? false, search: (avant) => ({ ...avant, q: r.q === undefined ? avant.q : r.q ?? "", vue: r.vue === undefined ? avant.vue : r.vue ?? undefined, dossier: r.dossier === undefined ? avant.dossier : r.dossier ?? undefined }) })} />}
        {actif === "concession" && <OngletConcession />}
        {actif === "alertes" && <OngletAlertes />}
        {actif === "menu" && <OngletMenu />}
        {actif === "barre" && <OngletBarre />}
        {actif === "equipe" && <OngletEquipe email={email} />}
        {actif === "a-propos" && <OngletAPropos userId={userId} />}
      </div>
    </Page>
  );
}
