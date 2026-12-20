import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, MapPin, Plus, QrCode, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { FermeDialog } from "@/components/fiche-dialogs";
import { Page } from "@/components/page";
import { ResumeRobots } from "@/components/parc-robots";
import { ScannerDialog } from "@/components/qr-dialogs";
import { useStore } from "@/lib/store";
import { correspondAuFiltre, FILTRES_PARC, filtreParcDepuisUrl, formatDate, parcRobots, trierParDateDesc, type Equipement, type FiltreParc } from "@/lib/traite";

const DESCRIPTION =
  "Retrouvez vos fermes, scannez un équipement et saisissez vos interventions sur robots de traite depuis le terrain.";

export const Route = createFileRoute("/_authenticated/")({
  // Filtre rapide par modèle de robot, gardé dans l'adresse.
  validateSearch: (search: Record<string, unknown>): { parc?: FiltreParc } => {
    const parc = filtreParcDepuisUrl(search["parc"]);
    return parc === "Toutes" ? {} : { parc };
  },
  head: () => ({
    meta: [
      { title: "Lait's Track — Fermes et interventions" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Lait's Track — Fermes et interventions" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Accueil,
});

function normaliser(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function Accueil() {
  const { fermes, equipements, interventions, debutHistorique } = useStore();
  const [recherche, setRecherche] = useState("");
  const [scanner, setScanner] = useState(false);
  const [ajout, setAjout] = useState(false);
  const navigate = useNavigate();
  const filtre = Route.useSearch().parc ?? "Toutes";

  // Robots de chaque ferme, recalculés dès que la liste des équipements change.
  const parFerme = useMemo(() => {
    const groupes = new Map<string, Equipement[]>();
    for (const e of equipements) groupes.set(e.fermeId, [...(groupes.get(e.fermeId) ?? []), e]);
    return groupes;
  }, [equipements]);
  const lignes = fermes.map((f) => {
    const eqs = parFerme.get(f.id) ?? [];
    return { f, eqs, parc: parcRobots(eqs) };
  });
  const parNom = lignes.filter(({ f }) => normaliser(f.nom).includes(normaliser(recherche.trim())));
  const filtrees = parNom.filter(({ parc }) => correspondAuFiltre(parc, filtre));

  return (
    <Page className="max-w-5xl">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h1 className="text-4xl font-bold">Fermes</h1>
        <button type="button" className="tap tap-outline px-4" onClick={() => setAjout(true)}>
          <Plus className="size-7" aria-hidden />
          Ajouter une ferme
        </button>
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher une ferme…"
          aria-label="Rechercher une ferme par nom"
          className="field pl-13"
        />
      </div>

      <div role="group" aria-label="Filtrer par modèle de robot" className="mt-3 grid grid-cols-4 gap-2">
        {FILTRES_PARC.map((x) => {
          const actif = filtre === x;
          return (
            <button
              key={x}
              type="button"
              aria-pressed={actif}
              onClick={() => void navigate({ to: "/", search: x === "Toutes" ? {} : { parc: x }, replace: true })}
              className={
                "flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-1 font-display text-lg font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring " +
                (actif ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-secondary")
              }
            >
              {x}
              <span className={"font-sans text-sm font-semibold " + (actif ? "text-primary-foreground/85" : "text-muted-foreground")}>
                {parNom.filter(({ parc }) => correspondAuFiltre(parc, x)).length}
              </span>
            </button>
          );
        })}
      </div>

      <ul className="mt-5 grid gap-4 md:grid-cols-2">
        {filtrees.map(({ f, eqs, parc }) => {
          const autres = eqs.length - parc.total;
          const ids = new Set(eqs.map((e) => e.id));
          const derniere = trierParDateDesc(interventions.filter((i) => ids.has(i.equipementId)))[0];
          return (
            <li key={f.id}>
              <Link
                to="/fermes/$fermeId"
                params={{ fermeId: f.id }}
                className="panel grid min-h-28 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-5 transition-colors hover:border-primary focus-visible:outline-3 focus-visible:outline-ring"
              >
                <div className="min-w-0">
                  <h2 className="text-2xl font-bold leading-tight">{f.nom}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                    <MapPin className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{f.commune || "Commune non renseignée"}</span>
                  </p>
                  <div className="mt-2">
                    <ResumeRobots parc={parc} />
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-medium">
                    {autres > 0 && (
                      <span>
                        + {autres} autre{autres > 1 ? "s" : ""} équipement{autres > 1 ? "s" : ""}
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      Dernière intervention : {derniere ? formatDate(derniere.date) : debutHistorique ? `aucune depuis le ${formatDate(debutHistorique)}` : "aucune"}
                    </span>
                  </p>
                </div>
                <ChevronRight className="size-8 shrink-0 text-primary" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      {filtrees.length === 0 && (
        <p className="panel mt-5 p-6 text-center text-lg">
          {fermes.length === 0
            ? "Aucune ferme pour l'instant. Ajoutez la première avec le bouton « Ajouter une ferme »."
            : recherche.trim()
              ? `Aucune ferme ne correspond à « ${recherche} »${filtre === "Toutes" ? "" : ` dans le filtre ${filtre}`}.`
              : `Aucune ferme dans le filtre ${filtre}.`}
        </p>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex justify-center p-4 pb-3 md:justify-end md:px-8 lg:bottom-0 lg:p-8 lg:pb-[max(2rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setScanner(true)}
          className="tap tap-action pointer-events-auto min-h-18 w-full max-w-md rounded-2xl text-2xl shadow-fab md:w-auto md:px-8"
        >
          <QrCode className="size-9" aria-hidden />
          Scanner un QR Code
        </button>
      </div>
      <ScannerDialog open={scanner} onOpenChange={setScanner} />
      <FermeDialog
        open={ajout}
        onOpenChange={setAjout}
        onCreee={(id) => void navigate({ to: "/fermes/$fermeId", params: { fermeId: id } })}
      />
    </Page>
  );
}
