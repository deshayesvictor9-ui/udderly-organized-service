import { ChargementInterventions } from "@/components/chargement-interventions";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Interrupteur } from "@/components/parametres/onglet-alertes";
import { Page } from "@/components/page";
import type { ContexteStats } from "@/components/stats/commun";
import { ValeurPiecesClient, ValeurPiecesParc } from "@/components/stats/valeur-pieces";
import { ChoixFerme, VueClient } from "@/components/stats/vue-client";
import { VueParc } from "@/components/stats/vue-parc";
import { ChampDateBorne } from "@/components/stats/champ-date";
import { bornesClient, bornesPeriode, classementFermes, debutsParFerme, moyennesParc, PERIODES_BILAN, periodeBilanDepuisUrl, periodePrecedente, selectionner } from "@/lib/stats";
import { useStore } from "@/lib/store";
import { aujourdhui, estAdminConcession, formatDateCourte, voitStats, horsConseil } from "@/lib/traite";

const DESCRIPTION = "Statistiques de la concession : vue globale du parc et bilan par client pour le renouvellement de contrat.";

type Recherche = { vue?: "client"; periode?: string; du?: string; au?: string; archives?: 0; comparer?: 0; ferme?: string };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/_authenticated/stats")({
  // `archives=0` : sans les fiches importées d'Excel ; `comparer=0` : sans la période précédente ; `vue=client` + `ferme` : bilan d'un client.
  validateSearch: (s: Record<string, unknown>): Recherche => {
    const texte = (cle: string) => (typeof s[cle] === "string" && s[cle] ? (s[cle] as string) : undefined);
    const periode = texte("periode");
    const du = texte("du");
    const au = texte("au");
    const ferme = texte("ferme");
    return {
      ...(s["vue"] === "client" ? { vue: "client" as const } : {}),
      ...(periode && periode !== "12m" ? { periode } : {}),
      ...(du && DATE.test(du) ? { du } : {}),
      ...(au && DATE.test(au) ? { au } : {}),
      ...(s["archives"] === 0 || s["archives"] === "0" ? { archives: 0 as const } : {}),
      ...(s["comparer"] === 0 || s["comparer"] === "0" ? { comparer: 0 as const } : {}),
      ...(ferme ? { ferme } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Stats — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Stats — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Stats,
});

function Stats() {
  const { profil, interventions: chargees, interventionsEnChargement, interventionsEnErreur, equipements, tousEquipements, fermes, debutHistorique, chargementHistorique, chargerHistoriqueComplet } = useStore();
  // Statistiques techniques : les conseils de performance n'y comptent ni comme dépannage, ni comme intervention.
  const interventions = useMemo(() => horsConseil(chargees), [chargees]);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const admin = estAdminConcession(profil);
  // Technicien autorisé à voir la valeur des pièces : il ouvre la page, mais n'y voit que cette valeur.
  const acces = voitStats(profil);

  const jour = useMemo(() => aujourdhui(), []);
  const periode = periodeBilanDepuisUrl(search.periode);
  const archives = search.archives !== 0;
  // La comparaison ne sert qu'aux indicateurs de l'administration : sans elle, pas d'historique chargé pour rien.
  const comparer = estAdminConcession(profil) && search.comparer !== 0;
  // « Tout l'historique » part de la plus ancienne intervention, connue une fois l'historique complet chargé.
  const premiere = useMemo(() => interventions.reduce<string | null>((min, i) => (min === null || i.date < min ? i.date : min), null), [interventions]);
  const duDefaut = bornesPeriode("12m", jour).debut;
  const bornesParc = useMemo(() => bornesPeriode(periode, jour, { du: search.du ?? duDefaut, au: search.au ?? jour }, premiere), [periode, jour, search.du, search.au, duDefaut, premiere]);
  // « Tout l'historique » : chaque ferme part de sa propre première intervention, pas du début de la concession.
  const debuts = useMemo(() => (periode === "tout" ? debutsParFerme(interventions, tousEquipements, jour, archives) : undefined), [periode, interventions, tousEquipements, jour, archives]);
  const fermeChoisie = search.vue === "client" && search.ferme ? search.ferme : null;
  const bornes = useMemo(() => (debuts && fermeChoisie ? bornesClient(bornesParc, debuts.get(fermeChoisie)) : bornesParc), [debuts, fermeChoisie, jour, bornesParc]);
  const precedente = useMemo(() => (comparer ? periodePrecedente(periode, bornes) : null), [comparer, periode, bornes]);

  // Le cache de l'application ne contient que les 12 derniers mois : dès que la période (ou sa comparaison) remonte
  // plus loin, tout l'historique est chargé par lots, puis gardé en mémoire pour la session.
  const besoin = precedente && precedente.debut < bornes.debut ? precedente.debut : bornes.debut;
  const manque = acces && debutHistorique !== null && (periode === "tout" || besoin < debutHistorique);
  // `tente` : un chargement s'est terminé ; si l'historique manque encore, c'est qu'il a échoué (bouton Réessayer).
  const [tente, setTente] = useState(false);
  const chargerTout = useCallback(() => {
    setTente(false);
    void chargerHistoriqueComplet().then(() => setTente(true));
  }, [chargerHistoriqueComplet]);
  useEffect(() => {
    if (manque) chargerTout();
  }, [manque, chargerTout]);

  const contexte = useMemo<ContexteStats>(() => {
    const situees = selectionner(interventions, tousEquipements, bornes, archives);
    // Le classement et la moyenne du parc portent sur toute la concession, même quand l'écran montre un seul client.
    const classement = classementFermes(bornes === bornesParc ? situees : selectionner(interventions, tousEquipements, bornesParc, archives), fermes, equipements, bornesParc, debuts);
    return { jour, bornes, precedente, archives, situees, situeesPrecedentes: precedente ? selectionner(interventions, tousEquipements, precedente, archives) : null, classement, moyennes: moyennesParc(classement, bornesParc) };
  }, [interventions, equipements, tousEquipements, fermes, bornes, bornesParc, debuts, precedente, archives, jour]);

  if (!acces) {
    return (
      <Page>
        <div className="panel p-6 text-center">
          <h1 className="text-3xl font-bold">Stats</h1>
          <p className="mt-2 text-muted-foreground">Cette page est réservée aux administrateurs de la concession.</p>
        </div>
      </Page>
    );
  }

  const regler = (changement: Partial<Record<keyof Recherche, string | 0 | undefined>>) =>
    void navigate({
      to: ".",
      replace: true,
      search: (avant) => {
        const v = { ...avant, ...changement };
        return {
          ...(v.vue === "client" ? { vue: "client" as const } : {}),
          ...(v.periode && v.periode !== "12m" ? { periode: String(v.periode) } : {}),
          ...(v.periode === "perso" && v.du ? { du: String(v.du) } : {}),
          ...(v.periode === "perso" && v.au ? { au: String(v.au) } : {}),
          ...(v.archives === 0 ? { archives: 0 as const } : {}),
          ...(v.comparer === 0 ? { comparer: 0 as const } : {}),
          ...(v.ferme ? { ferme: String(v.ferme) } : {}),
        };
      },
    });
  const vueClient = search.vue === "client";
  const ONGLET = "tap min-h-14 px-3 text-center text-lg leading-tight ";

  if (!manque && (interventionsEnChargement || interventionsEnErreur)) return <ChargementInterventions titre="Stats" />;

  return (
    <Page className="max-w-6xl">
      <h1 className="text-4xl font-bold leading-tight">Stats</h1>

      <div role="tablist" aria-label="Vue des statistiques" className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl border-2 border-primary bg-card p-1.5">
        <button type="button" role="tab" aria-selected={!vueClient} className={ONGLET + (!vueClient ? "tap-primary" : "text-primary hover:bg-secondary")} onClick={() => regler({ vue: undefined })}>
          Vue globale (parc)
        </button>
        <button type="button" role="tab" aria-selected={vueClient} className={ONGLET + (vueClient ? "tap-primary" : "text-primary hover:bg-secondary")} onClick={() => regler({ vue: "client" })}>
          {admin ? "Par client (bilan contrat)" : "Par client"}
        </button>
      </div>

      <div className="panel mt-4 flex flex-col gap-3 p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:items-end">
          <label className="flex flex-col gap-1.5 font-semibold">
            Période
            <select className="field font-normal" value={periode} onChange={(e) => regler(e.target.value === "perso" ? { periode: "perso", du: search.du ?? duDefaut, au: search.au ?? jour } : { periode: e.target.value })}>
              {PERIODES_BILAN.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {periode === "perso" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 font-semibold">
                Du
                <ChampDateBorne valeur={search.du ?? duDefaut} max={search.au ?? jour} onValide={(du) => regler({ du, au: search.au ?? jour })} />
              </label>
              <label className="flex flex-col gap-1.5 font-semibold">
                Au
                <ChampDateBorne valeur={search.au ?? jour} min={search.du ?? duDefaut} max={jour} onValide={(au) => regler({ au, du: search.du ?? duDefaut })} />
              </label>
            </div>
          ) : (
            <p className="text-lg text-muted-foreground md:pb-3">
              Du {formatDateCourte(bornes.debut)} au {formatDateCourte(bornes.fin)}
            </p>
          )}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Interrupteur
            libelle="Inclure les archives Excel"
            aide="Anciennes fiches importées. Coupez pour ne voir que les interventions saisies dans l'application."
            actif={archives}
            onChange={(actif) => regler({ archives: actif ? undefined : 0 })}
          />
          {admin && (
          <Interrupteur
            libelle="Comparer à la période précédente / N-1"
            aide={
              periode === "tout"
                ? "Sans objet sur tout l'historique."
                : precedente
                  ? `Comparée au ${formatDateCourte(precedente.debut)} – ${formatDateCourte(precedente.fin)}.`
                  : "Évolutions en % et courbes de la période précédente."
            }
            actif={comparer && periode !== "tout"}
            onChange={(actif) => regler({ comparer: actif ? undefined : 0 })}
          />
          )}
        </div>
      </div>

      {manque ? (
        <div className="panel mt-4 flex flex-col items-center gap-3 p-8 text-center" role="status" aria-live="polite">
          {chargementHistorique || !tente ? (
            <>
              <Loader2 className="size-10 animate-spin text-primary-text" aria-hidden />
              <p className="text-xl font-semibold">Chargement de tout l'historique…</p>
              <p className="text-muted-foreground">Les interventions et leurs pièces sont lues par lots. Elles restent ensuite en mémoire : changer de client ou de période est immédiat.</p>
            </>
          ) : (
            <>
              <p className="text-xl font-semibold">Cette période demande tout l'historique.</p>
              <p className="text-muted-foreground">Il n'a pas pu être chargé. Vérifiez le réseau.</p>
              <button type="button" className="tap tap-primary" onClick={chargerTout}>
                <RefreshCw className="size-6" aria-hidden />
                Réessayer
              </button>
            </>
          )}
        </div>
      ) : !admin ? (
        vueClient ? (
          <>
            <ChoixFerme fermeId={search.ferme ?? null} onFerme={(id) => regler({ ferme: id ?? undefined })} />
            {search.ferme && fermes.some((f) => f.id === search.ferme) && <ValeurPiecesClient contexte={contexte} fermeId={search.ferme} />}
          </>
        ) : (
          <ValeurPiecesParc contexte={contexte} onFerme={(id) => regler({ vue: "client", ferme: id })} />
        )
      ) : vueClient ? (
        <VueClient contexte={contexte} fermeId={search.ferme ?? null} onFerme={(id) => regler({ ferme: id ?? undefined })} />
      ) : (
        <VueParc contexte={contexte} onFerme={(id) => regler({ vue: "client", ferme: id })} />
      )}
    </Page>
  );
}
