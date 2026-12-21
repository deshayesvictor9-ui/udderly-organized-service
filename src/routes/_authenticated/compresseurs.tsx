import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, ChevronRight, Search, Settings2 } from "lucide-react";
import { useMemo, useState } from "react";
import { BadgeCompresseur, BoutonSecteur, FaitCompresseurDialog, OngletsEntretien, ReglageCompresseurDialog, useEcritureFerme } from "@/components/compresseurs";
import { Pastille } from "@/components/identite-technique";
import { Page } from "@/components/page";
import { useFileAttente } from "@/lib/file-attente";
import { useStore } from "@/lib/store";
import { aujourdhui, compteursCompresseurs, libellePeriodicite, formatDateCourte, grouperParSecteur, LIBELLE_COMPRESSEUR, listeCompresseurs, sansAccents, type EcheanceCompresseur, type Ferme, type StatutCompresseur } from "@/lib/traite";

const DESCRIPTION = "Entretien des compresseurs de toutes les fermes : dernière date, échéance, validation rapide et périodicité.";
const STATUTS: readonly StatutCompresseur[] = ["retard", "a-faire", "a-jour"];

export const Route = createFileRoute("/_authenticated/compresseurs")({
  // `filtre` : statut affiché ; `vue=secteurs` : fermes regroupées par secteur.
  validateSearch: (s: Record<string, unknown>): { filtre?: StatutCompresseur; vue?: "secteurs" } => {
    const filtre = STATUTS.find((x) => x === s["filtre"]);
    return { ...(filtre ? { filtre } : {}), ...(s["vue"] === "secteurs" ? { vue: "secteurs" as const } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Compresseurs — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Compresseurs — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Compresseurs,
});

type Ligne = { ferme: Ferme; echeance: EcheanceCompresseur };

function Compresseurs() {
  const { fermes, profil } = useStore();
  const { enAttente } = useFileAttente();
  const { filtre, vue } = Route.useSearch();
  const navigate = Route.useNavigate();
  const ecriture = useEcritureFerme();
  const [recherche, setRecherche] = useState("");
  const [aValider, setAValider] = useState<string | null>(null);
  const [aRegler, setARegler] = useState<string | null>(null);

  const lignes: Ligne[] = useMemo(() => listeCompresseurs(fermes, aujourdhui()), [fermes]);
  const compte = compteursCompresseurs(lignes);
  const q = sansAccents(recherche.trim()).toLowerCase();
  const cherchees = q ? lignes.filter((l) => sansAccents(`${l.ferme.nom} ${l.ferme.commune} ${l.ferme.secteur}`).toLowerCase().includes(q)) : lignes;
  const visibles = filtre ? cherchees.filter((l) => l.echeance.statut === filtre) : cherchees;
  const parSecteur = vue === "secteurs";
  const aller = (f: StatutCompresseur | undefined, secteurs: boolean) => void navigate({ to: ".", search: { ...(f ? { filtre: f } : {}), ...(secteurs ? { vue: "secteurs" as const } : {}) }, replace: true });
  const fermeDe = (id: string | null) => fermes.find((f) => f.id === id) ?? null;

  const carte = ({ ferme, echeance }: Ligne) => {
    const attente = enAttente.some((e) => e.action.fermeId === ferme.id && e.action.type !== "secteur");
    return (
      <li key={ferme.id} className="panel grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-4">
        <div className="min-w-0">
          <Link to="/fermes/$fermeId" params={{ fermeId: ferme.id }} className="flex items-center gap-1 rounded-lg font-display text-2xl font-bold text-primary-text focus-visible:outline-3 focus-visible:outline-ring">
            <span className="truncate">{ferme.nom}</span>
            <ChevronRight className="size-6 shrink-0" aria-hidden />
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <BoutonSecteur ferme={ferme} />
            <BadgeCompresseur statut={echeance.statut} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">
            <div>
              <dt className="text-sm text-muted-foreground">Dernier entretien</dt>
              <dd className="font-semibold">{echeance.dernier ? formatDateCourte(echeance.dernier) : "Jamais noté"}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Échéance ({libellePeriodicite(ferme.intervalleCompresseur)})</dt>
              <dd className="font-semibold">{echeance.echeance ? formatDateCourte(echeance.echeance) : "À faire"}</dd>
            </div>
          </dl>
          {ferme.notesCompresseur && <p className="mt-2 text-sm leading-snug text-muted-foreground">Note : {ferme.notesCompresseur}</p>}
          {attente && <p className="mt-2 text-sm font-semibold text-warning-soft-foreground">En attente d'envoi : la fiche se mettra à jour au retour du réseau.</p>}
        </div>
        {ecriture && (
          <div className="flex flex-col items-stretch gap-2">
            <button type="button" className="tap tap-action px-4" aria-label={`Marquer l'entretien compresseur comme fait pour ${ferme.nom}`} onClick={() => setAValider(ferme.id)}>
              <Check className="size-6 shrink-0" aria-hidden />
              Fait
            </button>
            <button
              type="button"
              aria-label={`Périodicité et notes du compresseur de ${ferme.nom}`}
              className="flex min-h-12 items-center justify-center rounded-lg border-2 border-border text-foreground hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
              onClick={() => setARegler(ferme.id)}
            >
              <Settings2 className="size-6" aria-hidden />
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <Page>
      <OngletsEntretien />
      <h1 className="text-4xl font-bold leading-tight">Compresseurs</h1>
      <p className="mt-1 text-lg text-muted-foreground">Entretien du compresseur de chaque ferme, tous les ans par défaut (périodicité modifiable par ferme).</p>

      {profil.inspection && (
        <p role="status" className="mt-3 rounded-xl border-2 border-border bg-secondary px-4 py-3 font-semibold leading-snug text-secondary-foreground">
          Mode Super-Admin : consultation seule. Les entretiens se valident depuis un compte de la concession.
        </p>
      )}

      <label className="relative mt-4 block">
        <span className="sr-only">Rechercher une ferme, une commune ou un secteur</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" className="field pl-13" placeholder="Ferme, commune ou secteur" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </label>

      <div role="group" aria-label="Filtrer par statut" className="mt-3 flex flex-wrap gap-2">
        <Pastille actif={!filtre} onClick={() => aller(undefined, parSecteur)}>
          Toutes ({lignes.length})
        </Pastille>
        {STATUTS.map((s) => (
          <Pastille key={s} actif={filtre === s} onClick={() => aller(s, parSecteur)}>
            {LIBELLE_COMPRESSEUR[s]} ({compte[s]})
          </Pastille>
        ))}
      </div>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" className="bigcheck" checked={parSecteur} onChange={(e) => aller(filtre, e.target.checked)} />
        Grouper par secteur
      </label>

      {fermes.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">Aucune ferme dans cette concession.</p>
      ) : visibles.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">Aucune ferme ne correspond.</p>
      ) : parSecteur ? (
        grouperParSecteur(visibles, (l) => l.ferme.secteur).map((g) => (
          <section key={g.secteur} aria-label={g.secteur} className="mt-5">
            <h2 className="text-2xl font-bold">
              {g.secteur} <span className="text-lg font-semibold text-muted-foreground">({g.lignes.length})</span>
            </h2>
            <ul className="mt-2 flex flex-col gap-3">{g.lignes.map(carte)}</ul>
          </section>
        ))
      ) : (
        <ul className="mt-4 flex flex-col gap-3">{visibles.map(carte)}</ul>
      )}

      <FaitCompresseurDialog ferme={fermeDe(aValider)} onOpenChange={(o) => !o && setAValider(null)} />
      <ReglageCompresseurDialog ferme={fermeDe(aRegler)} onOpenChange={(o) => !o && setARegler(null)} />
    </Page>
  );
}
