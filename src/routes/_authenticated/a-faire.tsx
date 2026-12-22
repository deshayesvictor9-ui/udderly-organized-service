import { createFileRoute } from "@tanstack/react-router";
import { Check, ChevronDown, Hand, Lock, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { styleTeinte } from "@/components/couleur-liste";
import { Page } from "@/components/page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAFaire } from "@/lib/a-faire";
import { useStore } from "@/lib/store";
import { actionPrise, FILTRE_TECH, LONGUEUR_MAX_A_FAIRE, preneursListe, prenomDe, teinteDe, vueListe, type LigneAFaire } from "@/lib/traite";

const DESCRIPTION = "Liste dépannage partagée par toute l'équipe : ajouter, prendre, cocher, faire le ménage.";

export const Route = createFileRoute("/_authenticated/a-faire")({
  // `vue` : « libres » (à prendre), « miens », « t:<id> » (un technicien) ; absent = tout.
  validateSearch: (s: Record<string, unknown>): { vue?: string } => (typeof s["vue"] === "string" && s["vue"] && s["vue"] !== "tout" ? { vue: s["vue"] } : {}),
  head: () => ({
    meta: [
      { title: "Liste dépannage — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Liste dépannage — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ListeDepannage,
});

const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "a-faire" });
const PUCE = "flex min-h-11 items-center gap-1.5 rounded-full border-2 px-3 py-1 font-display text-sm font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring ";
const ZONE = "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring";

function ListeDepannage() {
  const { profil } = useStore();
  const { charge, disponible, ecriture, lignes, couleurs, ajouter, cocher, prendre, supprimer, effacerCochees } = useAFaire();
  const { vue = "tout" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [texte, setTexte] = useState("");
  const [menage, setMenage] = useState(false);
  const [faitsOuverts, setFaitsOuverts] = useState(false);
  // Confirmations : remettre à faire une ligne cochée, reprendre le dépannage d'un collègue.
  const [aRemettre, setARemettre] = useState<LigneAFaire | null>(null);
  const [aReprendre, setAReprendre] = useState<LigneAFaire | null>(null);
  const [aSupprimer, setASupprimer] = useState<LigneAFaire | null>(null);

  const preneurs = preneursListe(lignes);
  // Un filtre sur un technicien qui n'a plus rien de pris retombe sur « Tout ».
  const filtre = vue.startsWith(FILTRE_TECH) && !preneurs.some((p) => FILTRE_TECH + p.id === vue) ? "tout" : vue;
  const { libres, groupes, faites } = vueListe(lignes, filtre, profil.id);
  const restantes = lignes.filter((l) => !l.fait);
  const choisir = (v: string) => void navigate({ to: ".", search: v === "tout" ? {} : { vue: v }, replace: true });

  function valider(e: FormEvent) {
    e.preventDefault();
    const contenu = texte.trim();
    if (!contenu || !ecriture) return;
    setTexte("");
    ajouter(contenu).catch((err: unknown) => {
      // Le texte revient dans le champ : rien n'est perdu si l'envoi a échoué.
      setTexte((actuel) => actuel || contenu);
      signaler(err);
    });
  }

  function clicPrise(l: LigneAFaire) {
    const action = actionPrise(l, profil.id);
    if (action === "reprendre") return setAReprendre(l);
    void prendre(l, action === "prendre").catch(signaler);
  }

  const badge = (id: string | null, nom: string, prefixe = "") => (
    <span style={styleTeinte(teinteDe(id, couleurs))} className="teinte teinte-badge inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-bold">
      <span aria-hidden className="teinte-point size-2.5 shrink-0 rounded-full" />
      <span className="truncate">
        {prefixe}
        {prenomDe(nom) || "Technicien"}
      </span>
    </span>
  );

  const ligne = (l: LigneAFaire) => {
    // Une ligne tout juste ajoutée n'a pas encore son identifiant : elle s'utilise dès que la base l'a confirmée.
    const provisoire = l.id.startsWith("provisoire-");
    const fige = !ecriture || provisoire;
    const prise = !l.fait && l.prisParId !== null;
    const action = actionPrise(l, profil.id);
    const texteLigne = (
      <span className="min-w-0">
        <span className={"block break-words text-base leading-tight " + (l.fait ? "text-muted-foreground line-through" : "font-semibold")}>{l.contenu}</span>
        {!l.fait && l.creePar && <span className="block truncate text-xs text-muted-foreground">Ajouté par {l.creePar}</span>}
      </span>
    );
    return (
      <li
        key={l.id}
        style={prise ? styleTeinte(teinteDe(l.prisParId, couleurs)) : undefined}
        className={"panel grid items-stretch overflow-hidden " + (ecriture ? "grid-cols-[auto_minmax(0,1fr)_auto] " : "grid-cols-[auto_minmax(0,1fr)] ") + (prise ? "teinte teinte-ligne" : "")}
      >
        {/* Action B : la case « Fait ». Décocher passe toujours par une confirmation. */}
        <button
          type="button"
          role="checkbox"
          aria-checked={l.fait}
          aria-label={l.fait ? `Remettre à faire « ${l.contenu} »` : `Marquer fait « ${l.contenu} »`}
          disabled={fige}
          onClick={() => (l.fait ? setARemettre(l) : void cocher(l.id, true).catch(signaler))}
          className={"flex min-h-14 w-14 items-center justify-center hover:bg-secondary/60 disabled:cursor-default disabled:hover:bg-transparent " + ZONE}
        >
          <span aria-hidden className={"flex size-7 items-center justify-center rounded-md border-2 " + (l.fait ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}>
            {l.fait && <Check className="size-5" strokeWidth={3} />}
          </span>
        </button>
        {l.fait ? (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 py-1 pr-2">
            {texteLigne}
            {l.faitPar && badge(l.faitParId, l.faitPar, "Fait · ")}
          </div>
        ) : (
          /* Action A : « Je prends », libérer le mien, ou reprendre celui d'un collègue (avec confirmation). */
          <button
            type="button"
            disabled={fige}
            onClick={() => clicPrise(l)}
            aria-label={action === "prendre" ? `Je prends « ${l.contenu} »` : action === "liberer" ? `Libérer « ${l.contenu} » (pris par vous)` : `Reprendre « ${l.contenu} », pris par ${l.prisPar}`}
            className={"grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 py-1 pr-1 text-left hover:bg-secondary/40 disabled:cursor-default disabled:hover:bg-transparent " + ZONE}
          >
            {texteLigne}
            {prise ? (
              badge(l.prisParId, l.prisPar)
            ) : (
              !fige && (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-primary px-2 py-0.5 text-xs font-bold text-primary-text">
                  <Hand className="size-4" aria-hidden />
                  <span className="max-sm:sr-only">Je prends</span>
                </span>
              )
            )}
          </button>
        )}
        {ecriture && (
          <button
            type="button"
            aria-label={`Supprimer « ${l.contenu} »`}
            title="Supprimer"
            disabled={provisoire}
            onClick={() => setASupprimer(l)}
            className={"flex w-11 items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text disabled:opacity-40 " + ZONE}
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </li>
    );
  };

  const puce = (id: string, libelle: string, nombre: number) => (
    <button key={id} type="button" aria-pressed={filtre === id} onClick={() => choisir(id)} className={PUCE + (filtre === id ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-secondary")}>
      {libelle}
      <span className="font-sans text-xs font-semibold tabular-nums opacity-80">{nombre}</span>
    </button>
  );
  const rienAffiche = libres.length === 0 && groupes.length === 0;

  return (
    <Page>
      <h1 className="text-2xl font-bold lg:text-3xl">Liste dépannage</h1>

      {charge && !disponible ? (
        <p className="panel mt-4 p-5 text-center text-lg" role="alert">
          La liste dépannage est indisponible pour le moment. Vérifiez le réseau, elle se recharge toute seule.
        </p>
      ) : (
        <>
          {disponible && !ecriture ? (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
              <Lock className="size-5 shrink-0" aria-hidden />
              Mode Super-Admin : lecture seule. La liste se modifie depuis un compte de la concession.
            </p>
          ) : (
            <form onSubmit={valider} className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <label className="min-w-0">
                <span className="sr-only">Dépannage à faire</span>
                <input
                  id="ajout-depannage"
                  type="text"
                  className="field"
                  placeholder="Ajouter une ligne de dépannage…"
                  value={texte}
                  maxLength={LONGUEUR_MAX_A_FAIRE}
                  enterKeyHint="done"
                  autoComplete="off"
                  onChange={(e) => setTexte(e.target.value)}
                  disabled={!disponible}
                />
              </label>
              <button type="submit" className="tap tap-primary px-4" disabled={!disponible || !texte.trim()}>
                <Plus className="size-7" aria-hidden />
                <span className="max-sm:sr-only">Ajouter</span>
              </button>
            </form>
          )}

          {!charge ? (
            <p className="mt-5 text-muted-foreground">Chargement de la liste…</p>
          ) : (
            <>
              <div role="group" aria-label="Filtrer la liste" className="mt-3 flex flex-wrap gap-1.5">
                {puce("tout", "Tout", restantes.length)}
                {puce("libres", "À prendre", restantes.filter((l) => !l.prisParId).length)}
                {puce("miens", "Mes dépannages", restantes.filter((l) => l.prisParId === profil.id).length)}
                {preneurs.map((p) => {
                  const id = FILTRE_TECH + p.id;
                  const actif = filtre === id;
                  return (
                    <button key={id} type="button" aria-pressed={actif} onClick={() => choisir(actif ? "tout" : id)} style={styleTeinte(teinteDe(p.id, couleurs))} className={PUCE + "teinte teinte-badge " + (actif ? "ring-4 ring-ring" : "hover:brightness-95")}>
                      <span aria-hidden className="teinte-point size-3 shrink-0 rounded-full" />
                      {p.nom} ({p.nombre})
                    </button>
                  );
                })}
              </div>

              {rienAffiche ? (
                <p className="panel mt-5 p-5 text-center text-lg">
                  {filtre === "libres" ? "Aucun dépannage à prendre." : filtre === "miens" ? "Vous n'avez pris aucun dépannage." : filtre !== "tout" ? "Plus aucun dépannage pris." : lignes.length ? "Tout est fait." : "Rien à faire pour le moment."}
                </p>
              ) : (
                <>
                  {libres.length > 0 && (
                    <section aria-label="À prendre" className="mt-3">
                      {groupes.length > 0 && <h2 className="mb-1 text-sm font-semibold text-muted-foreground">À prendre ({libres.length})</h2>}
                      <ul className="flex flex-col gap-1">{libres.map(ligne)}</ul>
                    </section>
                  )}
                  {groupes.map((g) => (
                    <section key={g.id} aria-label={`Pris par ${g.nom}`} className="mt-3">
                      <h2 style={styleTeinte(teinteDe(g.id, couleurs))} className="teinte mb-1 flex items-center gap-1.5 text-sm font-semibold">
                        <span aria-hidden className="teinte-point size-3.5 shrink-0 rounded-full" />
                        {g.id === profil.id ? "Mes dépannages" : g.nom} ({g.lignes.length})
                      </h2>
                      <ul className="flex flex-col gap-1">{g.lignes.map(ligne)}</ul>
                    </section>
                  ))}
                </>
              )}

              {faites.length > 0 && (
                <section aria-label="Faits" className="mt-6 border-t border-border pt-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <button
                      type="button"
                      aria-expanded={faitsOuverts}
                      aria-controls="liste-faits"
                      onClick={() => setFaitsOuverts((o) => !o)}
                      className="flex min-h-12 items-center gap-2 rounded-lg text-left text-lg font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring"
                    >
                      <ChevronDown className={"size-6 shrink-0 transition-transform " + (faitsOuverts ? "" : "-rotate-90")} aria-hidden />
                      Faits ({faites.length})
                    </button>
                    {ecriture && (
                      <button
                        type="button"
                        onClick={() => setMenage(true)}
                        className="flex min-h-12 items-center gap-2 rounded-lg px-3 font-semibold text-muted-foreground underline-offset-4 hover:text-destructive-text hover:underline focus-visible:outline-3 focus-visible:outline-ring"
                      >
                        <Trash2 className="size-5" aria-hidden />
                        Effacer les cochés
                      </button>
                    )}
                  </div>
                  {faitsOuverts && (
                    <ul id="liste-faits" className="mt-2 flex flex-col gap-1 opacity-80">
                      {faites.map(ligne)}
                    </ul>
                  )}
                </section>
              )}
            </>
          )}
        </>
      )}

      <AlertDialog open={aSupprimer !== null} onOpenChange={(o) => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Supprimer ce dépannage ?</AlertDialogTitle>
            <AlertDialogDescription className="break-words text-base">
              « {aSupprimer?.contenu} » sera supprimé pour toute l’équipe. Cette action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction className="tap bg-destructive text-white hover:bg-destructive/90" onClick={() => aSupprimer && ecriture && void supprimer(aSupprimer.id).catch(signaler)}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={menage} onOpenChange={setMenage}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Effacer les cochés ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              {faites.length > 1 ? `Les ${faites.length} lignes cochées seront retirées` : "La ligne cochée sera retirée"} de la liste pour toute l'équipe.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction className="tap bg-destructive text-white hover:bg-destructive/90" onClick={() => void effacerCochees().catch(signaler)}>
              Effacer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aRemettre !== null} onOpenChange={(o) => !o && setARemettre(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Remettre ce dépannage dans la liste ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              « {aRemettre?.contenu} »{aRemettre?.faitPar ? ` — coché par ${aRemettre.faitPar}` : ""}. Il repassera dans les dépannages à faire pour toute l'équipe.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction className="tap tap-primary" onClick={() => aRemettre && void cocher(aRemettre.id, false).catch(signaler)}>
              Remettre à faire
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={aReprendre !== null} onOpenChange={(o) => !o && setAReprendre(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Reprendre ce dépannage ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              « {aReprendre?.contenu} » est pris par {aReprendre?.prisPar || "un collègue"}. Il passera à votre nom.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction className="tap tap-primary" onClick={() => aReprendre && void prendre(aReprendre, true).catch(signaler)}>
              Je le reprends
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
