import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCheck, ChevronRight, CircleCheck, History, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Pastille } from "@/components/identite-technique";
import { BadgeOptitraite, HistoriqueOptitraiteDialog, useValidationOptitraite, ValiderOptitraiteDialog, type CibleValidation } from "@/components/optitraite";
import { BoutonSecteur } from "@/components/compresseurs";
import { Page } from "@/components/page";
import { useStore } from "@/lib/store";
import { aujourdhui, compteursOptitraite, echeancierOptitraite, grouperParSecteur, filtrerOptitraite, formatDateCourte, LIBELLE_OPTITRAITE, libelleModele, STATUTS_OPTITRAITE, type EcheanceOptitraite, type Equipement, type Ferme } from "@/lib/traite";

const DESCRIPTION = "Contrôle annuel Optitraite des stations de traite : dernier contrôle, prochaine échéance et validation.";

const FILTRES = [{ id: "tous", label: "Tous" }, ...STATUTS_OPTITRAITE.map((id) => ({ id, label: LIBELLE_OPTITRAITE[id] }))] as const;

export const Route = createFileRoute("/_authenticated/optitraite")({
  // `q` : recherche de départ (lien depuis une fiche équipement) ; `vue=fermes` : robots regroupés par ferme.
  validateSearch: (search: Record<string, unknown>): { filtre?: string; q?: string; vue?: "fermes" | "secteurs" } => {
    const filtre = search["filtre"];
    const q = search["q"];
    return {
      ...(typeof filtre === "string" && filtre !== "tous" ? { filtre } : {}),
      ...(typeof q === "string" && q ? { q } : {}),
      ...(search["vue"] === "fermes" ? { vue: "fermes" as const } : search["vue"] === "secteurs" ? { vue: "secteurs" as const } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Optitraite — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Optitraite — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Optitraite,
});

type Ligne = { equipement: Equipement; ferme: Ferme | undefined; echeance: EcheanceOptitraite };

function Compteur({ nombre, label, ton }: { nombre: number; label: string; ton: string }) {
  return (
    <div className={"flex flex-col-reverse items-center justify-center rounded-xl px-2 py-3 text-center shadow-card " + ton}>
      <dt className="mt-1 text-sm font-bold leading-tight">{label}</dt>
      <dd className="font-display text-4xl font-bold leading-none">{nombre}</dd>
    </div>
  );
}

function Optitraite() {
  const { equipements, fermes, optitraite, optitraiteCharge, profil } = useStore({ optitraite: true });
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const ecriture = useValidationOptitraite();
  const [recherche, setRecherche] = useState(search.q ?? "");
  const [aValider, setAValider] = useState<CibleValidation | null>(null);
  const [historique, setHistorique] = useState<string | null>(null);

  const filtre = FILTRES.find((f) => f.id === search.filtre)?.id ?? "tous";
  const parFerme = search.vue === "fermes";
  const parSecteur = search.vue === "secteurs";
  // Un seul regroupement à la fois : par ferme ou par secteur.
  const aller = (f: string, vue: "fermes" | "secteurs" | null) => void navigate({ to: ".", search: { ...(f === "tous" ? {} : { filtre: f }), ...(vue ? { vue } : {}) }, replace: true });
  const vueActive = parFerme ? "fermes" : parSecteur ? "secteurs" : null;
  const lignes: Ligne[] = useMemo(() => echeancierOptitraite(equipements, fermes, aujourdhui()), [equipements, fermes]);
  const compteurs = compteursOptitraite(lignes);
  const cherchees = filtrerOptitraite(lignes, "tous", recherche);
  const visibles = filtrerOptitraite(lignes, filtre, recherche);
  const nbControles = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of optitraite) n.set(c.equipementId, (n.get(c.equipementId) ?? 0) + 1);
    return n;
  }, [optitraite]);

  // Tous les robots d'une ferme (même ceux que le filtre masque), pour valider la même date en une fois.
  const robotsDe = (fermeId: string) => lignes.filter((l) => l.equipement.fermeId === fermeId).map((l) => l.equipement).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true }));
  const ouvrirValidation = (l: Ligne, tous: boolean) => {
    const robots = robotsDe(l.equipement.fermeId);
    setAValider({ ferme: l.ferme, robots, coches: tous ? robots.map((r) => r.id) : [l.equipement.id] });
  };
  const enHistorique = equipements.find((e) => e.id === historique) ?? null;

  // Regroupement : les fermes gardent l'ordre de priorité de leur robot le plus urgent.
  const groupes: Ligne[][] = [];
  if (parFerme) {
    const index = new Map<string, Ligne[]>();
    for (const l of visibles) {
      const groupe = index.get(l.equipement.fermeId);
      if (groupe) groupe.push(l);
      else {
        const nouveau = [l];
        index.set(l.equipement.fermeId, nouveau);
        groupes.push(nouveau);
      }
    }
  }

  const bloc = (l: Ligne, dansFerme: boolean) => {
    const { equipement: e, ferme, echeance } = l;
    const n = nbControles.get(e.id) ?? 0;
    return (
      <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <Link to="/equipements/$equipementId" params={{ equipementId: e.id }} className="min-w-0 rounded-lg focus-visible:outline-3 focus-visible:outline-ring">
            <span className={"flex items-center gap-1 font-display font-bold text-primary-text " + (dansFerme ? "text-xl" : "text-2xl")}>
              <span className="truncate">{e.nom}</span>
              <ChevronRight className="size-6 shrink-0" aria-hidden />
            </span>
            <span className="block truncate text-muted-foreground">
              {[dansFerme ? "" : (ferme?.nom ?? "Ferme"), dansFerme ? "" : (ferme?.commune ?? ""), libelleModele(e), e.numeroSerie ? `N° ${e.numeroSerie}` : ""].filter(Boolean).join(" · ") || "Station de traite"}
            </span>
          </Link>
          <BadgeOptitraite statut={echeance.statut} />
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">
          <div>
            <dt className="text-sm text-muted-foreground">Dernier Optitraite</dt>
            <dd className="font-semibold">{echeance.dernier ? formatDateCourte(echeance.dernier) : "Jamais fait"}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Prochain Optitraite</dt>
            <dd className="font-semibold">{echeance.prochain ? formatDateCourte(echeance.prochain) : "À planifier"}</dd>
          </div>
        </dl>
        {e.notesOptitraite && <p className="mt-2 text-sm leading-snug text-muted-foreground">Note : {e.notesOptitraite}</p>}
        {!dansFerme && ferme && (
          <div className="mt-2">
            <BoutonSecteur ferme={ferme} />
          </div>
        )}
        <div className={"mt-3 grid gap-2 " + (ecriture ? "grid-cols-[minmax(0,1fr)_auto]" : "")}>
          {ecriture && (
            <button type="button" className="tap tap-action" onClick={() => ouvrirValidation(l, false)}>
              <CircleCheck className="size-6 shrink-0" aria-hidden />
              Valider Optitraite
            </button>
          )}
          <button type="button" className="tap tap-outline" aria-label={`Historique Optitraite de ${e.nom}${ferme ? ` — ${ferme.nom}` : ""}`} onClick={() => setHistorique(e.id)}>
            <History className="size-6 shrink-0" aria-hidden />
            {!optitraiteCharge ? "Chargement…" : ecriture ? n : `Historique (${n})`}
          </button>
        </div>
      </>
    );
  };

  return (
    <Page>
      <h1 className="text-4xl font-bold leading-tight">Optitraite</h1>
      <p className="mt-1 text-lg text-muted-foreground">Contrôle annuel : un Optitraite tous les 12 mois par station de traite.</p>

      {profil.inspection && (
        <p role="status" className="mt-3 rounded-xl border-2 border-border bg-secondary px-4 py-3 font-semibold leading-snug text-secondary-foreground">
          Mode Super-Admin : consultation seule. Les contrôles se valident depuis un compte de la concession.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-3 gap-2">
        <Compteur nombre={compteurs.retard} label="En retard" ton="bg-destructive text-destructive-foreground" />
        <Compteur nombre={compteurs.ceMois} label="Ce mois-ci" ton="bg-warning text-warning-foreground" />
        <Compteur nombre={compteurs.aJour} label="À jour" ton="bg-warranty text-warranty-foreground" />
      </dl>

      <label className="relative mt-4 block">
        <span className="sr-only">Rechercher une ferme ou un numéro de série</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" className="field pl-13" placeholder="Ferme ou n° de série" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </label>

      <div role="group" aria-label="Filtrer par statut" className="mt-3 flex flex-wrap gap-2">
        {FILTRES.map((f) => (
          <Pastille key={f.id} actif={filtre === f.id} onClick={() => aller(f.id, vueActive)}>
            {f.label} ({f.id === "tous" ? cherchees.length : cherchees.filter((l) => l.echeance.statut === f.id).length})
          </Pastille>
        ))}
      </div>
      <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" className="bigcheck" checked={parFerme} onChange={(e) => aller(filtre, e.target.checked ? "fermes" : null)} />
        Regrouper par ferme
      </label>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" className="bigcheck" checked={parSecteur} onChange={(e) => aller(filtre, e.target.checked ? "secteurs" : null)} />
        Grouper par secteur
      </label>

      {lignes.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">Aucune station de traite dans cette concession.</p>
      ) : visibles.length === 0 ? (
        <p className="panel mt-4 p-6 text-center text-lg">Aucun robot ne correspond.</p>
      ) : parFerme ? (
        <ul className="mt-4 flex flex-col gap-3">
          {groupes.map((groupe) => {
            const premier = groupe[0];
            if (!premier) return null;
            const total = robotsDe(premier.equipement.fermeId).length;
            return (
              <li key={premier.equipement.fermeId} className="panel p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <Link to="/fermes/$fermeId" params={{ fermeId: premier.equipement.fermeId }} className="min-w-0 rounded-lg focus-visible:outline-3 focus-visible:outline-ring">
                    <span className="block truncate font-display text-2xl font-bold">{premier.ferme?.nom ?? "Ferme"}</span>
                    <span className="block truncate text-muted-foreground">
                      {[premier.ferme?.commune, `${total} robot${total > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                  {premier.ferme && <BoutonSecteur ferme={premier.ferme} />}
                </div>
                {ecriture && total > 1 && (
                  <button type="button" className="tap tap-primary mt-3 w-full" onClick={() => ouvrirValidation(premier, true)}>
                    <CheckCheck className="size-6 shrink-0" aria-hidden />
                    Tout valider pour cette ferme
                  </button>
                )}
                <ul className="mt-1 flex flex-col divide-y divide-border">
                  {groupe.map((l) => (
                    <li key={l.equipement.id} className="py-4 last:pb-0">
                      {bloc(l, true)}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      ) : parSecteur ? (
        // Par secteur : à l'intérieur de chaque secteur, l'ordre de priorité est conservé (en retard d'abord).
        grouperParSecteur(visibles, (l) => l.ferme?.secteur).map((g) => (
          <section key={g.secteur} aria-label={g.secteur} className="mt-5">
            <h2 className="text-2xl font-bold">
              {g.secteur} <span className="text-lg font-semibold text-muted-foreground">({g.lignes.length})</span>
            </h2>
            <ul className="mt-2 flex flex-col gap-3">
              {g.lignes.map((l) => (
                <li key={l.equipement.id} className="panel p-4">
                  {bloc(l, false)}
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {visibles.map((l) => (
            <li key={l.equipement.id} className="panel p-4">
              {bloc(l, false)}
            </li>
          ))}
        </ul>
      )}

      <ValiderOptitraiteDialog cible={aValider} onOpenChange={(o) => !o && setAValider(null)} />
      <HistoriqueOptitraiteDialog equipement={enHistorique} fermeNom={fermes.find((f) => f.id === enHistorique?.fermeId)?.nom ?? ""} onOpenChange={(o) => !o && setHistorique(null)} />
    </Page>
  );
}
