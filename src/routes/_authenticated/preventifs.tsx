import { ResumeKitV300 } from "@/components/contenu-kit";
import { BoutonYAller } from "@/components/y-aller";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, CircleCheck, Pencil, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Pastille } from "@/components/identite-technique";
import { BoutonKit } from "@/components/kit-preventif";
import { OngletsEntretien } from "@/components/compresseurs";
import { Page } from "@/components/page";
import { ResumeRobots } from "@/components/parc-robots";
import { MarquerFaitDialog, ModifierSuiviDialog } from "@/components/preventifs-ferme";
import { AlertePreventif } from "@/components/tant-que-tu-y-es";
import { useStore } from "@/lib/store";
import { aujourdhui, dansSecteur, SANS_SECTEUR, secteursConnus, decalerMois, formatDateCourte, libelleMois, parcRobots, preventifEnRetard, robotTypeDeFerme, sansAccents, tantQueTuYEs, vuePreventifs, vuePreventifsDepuisUrl, type Equipement, type Ferme } from "@/lib/traite";

const DESCRIPTION = "Échéancier des entretiens préventifs par ferme, tous les 4 mois, avec le prochain kit et la validation des entretiens faits.";

export const Route = createFileRoute("/_authenticated/preventifs")({
  // `vue` : "retard", "toutes", "sans" (sans échéance) ou un mois "AAAA-MM" ; absente : retards s'il y en a, sinon le mois en cours.
  validateSearch: (search: Record<string, unknown>): { vue?: string; secteur?: string } => {
    const vue = search["vue"];
    const secteur = search["secteur"];
    return { ...(typeof vue === "string" && vue ? { vue } : {}), ...(typeof secteur === "string" && secteur ? { secteur } : {}) };
  },
  head: () => ({
    meta: [
      { title: "Préventifs — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Préventifs — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Preventifs,
});

const BADGE = "inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-bold leading-tight";

function Preventifs() {
  const { equipements, fermes, profil, rappels, rappelsNonCharges, marquerRappelFait } = useStore();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [recherche, setRecherche] = useState("");
  const [aValider, setAValider] = useState<string | null>(null);
  const [aModifier, setAModifier] = useState<string | null>(null);
  // Le Super-Admin qui consulte une concession cliente ne valide ni ne modifie rien.
  const ecriture = !profil.inspection;

  const jour = aujourdhui();
  const ceMois = jour.slice(0, 7);
  const moisProchain = decalerMois(ceMois, 1);
  const vue = vuePreventifsDepuisUrl(search.vue, fermes, jour);
  const aller = (v: string) => void navigate({ to: ".", search: (prev) => ({ ...prev, vue: v }), replace: true });
  // Tournée du jour : n'afficher que les fermes d'un secteur (proposé dès qu'un secteur est renseigné).
  const secteurs = secteursConnus(fermes);
  const secteur = search.secteur ?? "";
  const choisirSecteur = (s: string) => void navigate({ to: ".", search: (prev) => ({ ...(prev.vue ? { vue: prev.vue } : {}), ...(s ? { secteur: s } : {}) }), replace: true });

  const stationsDe = useMemo(() => {
    const groupes = new Map<string, Equipement[]>();
    for (const e of equipements) if (e.categorie === "Station de traite") groupes.set(e.fermeId, [...(groupes.get(e.fermeId) ?? []), e]);
    return groupes;
  }, [equipements]);

  const q = sansAccents(recherche.trim());
  const duSecteur = fermes.filter((f) => dansSecteur(f, secteur));
  const trouvees = q ? duSecteur.filter((f) => sansAccents(`${f.nom} ${f.commune} ${f.secteur}`).includes(q)) : duSecteur;
  const nombre = (v: string) => vuePreventifs(trouvees, v, jour).aFaire.length;
  const { aFaire, validees } = vuePreventifs(trouvees, vue, jour);
  const estMois = /^\d{4}-\d{2}$/.test(vue);
  // Mois proposés dans le sélecteur : après le mois prochain, sur un an ; plus le mois affiché s'il est ailleurs (un mois passé, par exemple).
  const autresMois = Array.from({ length: 10 }, (_, n) => decalerMois(ceMois, n + 2));
  const moisChoisi = estMois && vue !== ceMois && vue !== moisProchain ? vue : "";
  if (moisChoisi && !autresMois.includes(moisChoisi)) autresMois.unshift(moisChoisi);

  const entete = (f: Ferme) => (
    <Link to="/fermes/$fermeId" params={{ fermeId: f.id }} className="min-w-0 rounded-lg focus-visible:outline-3 focus-visible:outline-ring">
      <span className="flex items-center gap-1 font-display text-2xl font-bold text-primary-text">
        <span className="truncate">{f.nom}</span>
        <ChevronRight className="size-6 shrink-0" aria-hidden />
      </span>
      {f.commune && <span className="block truncate text-muted-foreground">{f.commune}</span>}
    </Link>
  );
  const crayon = (f: Ferme) =>
    ecriture && (
      <button
        type="button"
        className="flex size-14 shrink-0 items-center justify-center rounded-lg text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
        aria-label={`Modifier kit & date — ${f.nom}`}
        title="Modifier kit & date"
        onClick={() => setAModifier(f.id)}
      >
        <Pencil className="size-6" aria-hidden />
      </button>
    );
  // Lus en direct sur les rappels des robots : terminés ici, ils disparaissent partout.
  const aPenser = (f: Ferme) => <AlertePreventif ferme={f.nom} rappels={tantQueTuYEs(f, equipements, rappels, jour).rappels} onCloturer={ecriture ? marquerRappelFait : undefined} />;
  const kit = (f: Ferme) => {
    const stations = stationsDe.get(f.id) ?? [];
    const robot = robotTypeDeFerme(f.nom, stations);
    return <div><BoutonKit visite={f.prochainKit} prefixe="Prochain : " equipement={robot} ferme={f} /><ResumeKitV300 modele={robot.modele} numero={f.prochainKit} /></div>;
  };

  return (
    <Page>
      <OngletsEntretien />
      <h1 className="text-4xl font-bold leading-tight">Préventifs</h1>
      <p className="mt-1 text-lg text-muted-foreground">Un entretien par ferme tous les 4 mois.</p>

      {profil.inspection && (
        <p role="status" className="mt-3 rounded-xl border-2 border-border bg-secondary px-4 py-3 font-semibold leading-snug text-secondary-foreground">
          Mode Super-Admin : consultation seule. Les préventifs se valident depuis un compte de la concession.
        </p>
      )}

      {rappelsNonCharges && (
        <p role="status" className="mt-3 rounded-xl border-2 border-dashed border-warning px-4 py-3 font-semibold leading-snug">
          Rappels « Tant que tu y es » : non chargés. Vérifiez le réseau.
        </p>
      )}

      <label className="relative mt-4 block">
        <span className="sr-only">Rechercher une ferme</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" className="field pl-13" placeholder="Ferme, commune ou secteur" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </label>
      {(secteurs.length > 0 || secteur) && (
        <label className="mt-3 flex flex-col gap-1.5 font-semibold">
          Secteur
          <select className="field font-normal" value={secteur} onChange={(e) => choisirSecteur(e.target.value)}>
            <option value="">Tous les secteurs</option>
            {[...new Set([...secteurs, ...(secteur && secteur !== SANS_SECTEUR ? [secteur] : [])])].map((s) => (
              <option key={s}>{s}</option>
            ))}
            <option>{SANS_SECTEUR}</option>
          </select>
        </label>
      )}

      <div role="group" aria-label="Choisir la période" className="mt-3 flex flex-wrap items-center gap-2">
        <Pastille actif={vue === "retard"} onClick={() => aller("retard")}>
          En retard ({nombre("retard")})
        </Pastille>
        <Pastille actif={vue === ceMois} onClick={() => aller(ceMois)}>
          Ce mois-ci · {libelleMois(ceMois, true)} ({nombre(ceMois)})
        </Pastille>
        <Pastille actif={vue === moisProchain} onClick={() => aller(moisProchain)}>
          Mois prochain · {libelleMois(moisProchain, true)} ({nombre(moisProchain)})
        </Pastille>
        <select
          aria-label="Choisir un autre mois"
          className={"min-h-12 rounded-full border-2 px-4 py-1.5 font-display text-lg font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring " + (moisChoisi ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground")}
          value={moisChoisi}
          onChange={(e) => e.target.value && aller(e.target.value)}
        >
          <option value="">Autre mois…</option>
          {autresMois.map((m) => (
            <option key={m} value={m}>
              {libelleMois(m, true)} ({nombre(m)})
            </option>
          ))}
        </select>
        <Pastille actif={vue === "toutes"} onClick={() => aller("toutes")}>
          Toutes ({nombre("toutes")})
        </Pastille>
        <Pastille actif={vue === "sans"} onClick={() => aller("sans")}>
          Sans échéance ({nombre("sans")})
        </Pastille>
      </div>

      {estMois && <h2 className="mt-5 text-2xl font-bold">{libelleMois(vue)} — à faire</h2>}

      {aFaire.length === 0 ? (
        <p className="panel mt-3 p-6 text-center text-lg">
          {q || secteur ? "Aucune ferme ne correspond." : vue === "retard" ? "Aucune ferme en retard." : vue === "sans" ? "Toutes les fermes ont une échéance." : estMois ? "Aucune ferme à faire sur ce mois." : "Aucune ferme n'a encore d'échéance préventive."}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {aFaire.map((f) => {
            const retard = preventifEnRetard(f.prochainEntretien, jour);
            return (
              <li key={f.id} className="panel p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  {entete(f)}
                  {crayon(f)}
                </div>
                <div className="mt-2">
                  <ResumeRobots parc={parcRobots(stationsDe.get(f.id) ?? [])} />
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1">
                  <div>
                    <dt className="text-sm text-muted-foreground">Dernier entretien</dt>
                    <dd className="font-semibold">
                      {f.dernierEntretien ? (
                        <>
                          {formatDateCourte(f.dernierEntretien)}
                          {f.dernierKit && <span className="block text-sm font-normal text-muted-foreground">Kit {f.dernierKit}</span>}
                        </>
                      ) : (
                        <span className={BADGE + " border border-border bg-secondary text-secondary-foreground"}>1er entretien</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Prochain entretien</dt>
                    <dd className="font-semibold">
                      {f.prochainEntretien ? (
                        <>
                          <span className={"block font-display text-xl font-bold leading-tight " + (retard ? "text-destructive" : "text-primary-text")}>{libelleMois(f.prochainEntretien)}</span>
                          {formatDateCourte(f.prochainEntretien)}
                          {retard && <span className={BADGE + " ml-2 bg-destructive text-destructive-foreground"}>En retard</span>}
                        </>
                      ) : (
                        "Sans échéance"
                      )}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3">{kit(f)}</div>
                <div className="mt-3 empty:hidden">{aPenser(f)}</div>
                {f.notesEntretien && <p className="mt-2 text-sm leading-snug text-muted-foreground">Notes entretien : {f.notesEntretien}</p>}
                <div className={"mt-3 grid gap-2 " + (ecriture ? "grid-cols-[auto_minmax(0,1fr)]" : "")}>
                  <BoutonYAller ferme={f} className="tap tap-outline px-4" icone="size-6" />
                  {ecriture && (
                    <button type="button" className="tap tap-action w-full" onClick={() => setAValider(f.id)}>
                      <CircleCheck className="size-7 shrink-0" aria-hidden />
                      Marquer fait
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {estMois && validees.length > 0 && (
        <details open className="mt-6">
          <summary className="flex min-h-12 cursor-pointer items-center rounded-lg font-display text-2xl font-bold focus-visible:outline-3 focus-visible:outline-ring">
            {vue === ceMois ? "Déjà validées ce mois-ci" : `Déjà validées en ${libelleMois(vue).toLowerCase()}`} ({validees.length})
          </summary>
          <ul className="mt-3 flex flex-col gap-3">
            {validees.map((f) => (
              <li key={f.id} className="rounded-xl border-2 border-border bg-muted p-4 text-muted-foreground">
                <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                  <CircleCheck className="mt-1 size-8 shrink-0 text-success" aria-label="Validée" />
                  <div className="min-w-0">
                    {entete(f)}
                    <p className="mt-1 font-semibold">
                      Fait le {f.dernierEntretien ? formatDateCourte(f.dernierEntretien) : "—"}
                      {f.dernierKit ? ` · Kit ${f.dernierKit}` : " · kit non précisé"}
                    </p>
                    <p>
                      Prochain : {f.prochainEntretien ? `${formatDateCourte(f.prochainEntretien)} (${libelleMois(f.prochainEntretien)})` : "sans échéance"}
                      {f.prochainKit ? ` — Kit ${f.prochainKit}` : ""}
                    </p>
                  </div>
                  {crayon(f)}
                </div>
                <div className="mt-2 empty:hidden">{aPenser(f)}</div>
              </li>
            ))}
          </ul>
        </details>
      )}

      <MarquerFaitDialog ferme={fermes.find((f) => f.id === aValider) ?? null} onOpenChange={(o) => !o && setAValider(null)} />
      <ModifierSuiviDialog ferme={fermes.find((f) => f.id === aModifier) ?? null} onOpenChange={(o) => !o && setAModifier(null)} />
    </Page>
  );
}
