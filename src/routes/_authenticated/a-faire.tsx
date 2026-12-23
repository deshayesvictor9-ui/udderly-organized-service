import { createFileRoute } from "@tanstack/react-router";
import { Check, ChevronDown, ClipboardPlus, Hand, Link2, Lock, MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { NouvelleInterventionDialog, useOuvrirIntervention } from "@/components/barre-basse";
import { styleTeinte } from "@/components/couleur-liste";
import { Page } from "@/components/page";
import { ApercuRappels, EncartTantQueTuYEs } from "@/components/tant-que-tu-y-es";
import { BoutonTournee } from "@/components/tournee";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BoutonYAller } from "@/components/y-aller";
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
import { actionPrise, clesFermes, detecterFermes, fermeCorrespond, fermeReconnue, FILTRE_TECH, LONGUEUR_MAX_A_FAIRE, preneursListe, prenomDe, tantQueTuYEs, teinteDe, tourneeDe, vueListe, aujourdhui, type LigneAFaire, type TantQueTuYEs } from "@/lib/traite";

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
const PASTILLE = "inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border-2 px-2.5 text-xs font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring ";

function ListeDepannage() {
  const { profil, fermes, equipements, rappels } = useStore();
  const { charge, disponible, ecriture, lignes, couleurs, ajouter, modifier, cocher, prendre, lierFerme, supprimer, effacerCochees } = useAFaire();
  const { vue = "tout" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [texte, setTexte] = useState("");
  const [menage, setMenage] = useState(false);
  const [faitsOuverts, setFaitsOuverts] = useState(false);
  // Confirmations : remettre à faire une ligne cochée, reprendre le dépannage d'un collègue.
  const [aRemettre, setARemettre] = useState<LigneAFaire | null>(null);
  const [aReprendre, setAReprendre] = useState<LigneAFaire | null>(null);
  const [aSupprimer, setASupprimer] = useState<LigneAFaire | null>(null);
  const [aModifier, setAModifier] = useState<LigneAFaire | null>(null);
  const [texteModification, setTexteModification] = useState("");
  // Case « Fait » : question « créer une fiche d'intervention ? », puis choix de la ferme / de l'équipement si besoin.
  const [aValider, setAValider] = useState<LigneAFaire | null>(null);
  const [fiche, setFiche] = useState<{ texte: string } | null>(null);
  const ouvrirIntervention = useOuvrirIntervention();
  // Ferme reconnue dans le texte tapé : `ignorees` = écartées avec la croix, `choisie` = pastille cliquée parmi plusieurs.
  const [ignorees, setIgnorees] = useState<string[]>([]);
  const [choisie, setChoisie] = useState<string | null>(null);
  // Fenêtre « associer / changer la ferme » d'une ligne.
  const [aLier, setALier] = useState<LigneAFaire | null>(null);
  const [rechercheFerme, setRechercheFerme] = useState("");

  const cles = useMemo(() => clesFermes(fermes), [fermes]);
  const fermeParId = useMemo(() => new Map(fermes.map((f) => [f.id, f])), [fermes]);
  const detectees = useMemo(() => detecterFermes(texte, cles.filter((c) => !ignorees.includes(c.id))), [texte, cles, ignorees]);
  const reconnue = fermeReconnue(detectees);
  const retenue = detectees.find((d) => d.id === choisie) ?? reconnue;
  // Lignes déjà dans la liste et sans ferme : la ferme reconnue dans leur texte est proposée, à lier en un clic.
  const suggestions = useMemo(() => {
    const parLigne = new Map<string, { id: string; nom: string }>();
    for (const l of lignes) {
      if (l.fait || l.fermeId) continue;
      const trouvee = fermeReconnue(detecterFermes(l.contenu, cles));
      if (trouvee) parLigne.set(l.id, trouvee);
    }
    return parLigne;
  }, [lignes, cles]);
  // « Tant que tu y es » : lu en direct sur les robots de chaque ferme de la liste (liée ou reconnue), jamais recopié dans les lignes.
  const aPenser = useMemo(() => {
    const jour = aujourdhui();
    const parFerme = new Map<string, TantQueTuYEs>();
    const ids = new Set<string>();
    for (const l of lignes) {
      const id = l.fait ? null : (l.fermeId ?? suggestions.get(l.id)?.id);
      if (id) ids.add(id);
    }
    if (retenue) ids.add(retenue.id);
    for (const id of ids) {
      const ferme = fermeParId.get(id);
      if (ferme) parFerme.set(id, tantQueTuYEs(ferme, equipements, rappels, jour));
    }
    return parFerme;
  }, [lignes, suggestions, retenue, fermeParId, equipements, rappels]);
  const tournee = useMemo(() => tourneeDe(lignes, profil.id, fermes), [lignes, profil.id, fermes]);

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
    setIgnorees([]);
    setChoisie(null);
    // La ferme reconnue (ou cliquée) accompagne la ligne ; sans ferme, la ligne est ajoutée telle quelle.
    ajouter(contenu, retenue?.id ?? null).catch((err: unknown) => {
      // Le texte revient dans le champ : rien n'est perdu si l'envoi a échoué.
      setTexte((actuel) => actuel || contenu);
      signaler(err);
    });
  }

  function enregistrerModification(e: FormEvent) {
    e.preventDefault();
    if (!aModifier || !ecriture) return;
    const ligne = aModifier;
    const contenu = texteModification.trim();
    if (!contenu) return;
    setAModifier(null);
    if (contenu === ligne.contenu) return;
    modifier(ligne.id, contenu).catch((err: unknown) => {
      // En cas d'échec, la fenêtre rouvre avec le texte tenté : rien n'est perdu.
      setAModifier(ligne);
      setTexteModification(contenu);
      signaler(err);
    });
  }

  const lier = (l: LigneAFaire, fermeId: string | null) => void lierFerme(l.id, fermeId).catch(signaler);

  /** Ferme d'une ligne : celle qui est liée, sinon celle reconnue dans son texte. */
  const fermeDeLigne = (l: LigneAFaire) => fermeParId.get(l.fermeId ?? suggestions.get(l.id)?.id ?? "");

  /** « Oui, créer la fiche » : la ligne est cochée (et prise à mon nom si elle était libre), puis le formulaire s'ouvre pré-rempli. */
  function creerFiche(l: LigneAFaire) {
    setAValider(null);
    void cocher(l.id, true, true).catch(signaler);
    const ferme = fermeDeLigne(l);
    // Ferme connue : le formulaire s'ouvre directement sur son premier robot (les autres s'y cochent). Sinon, choix de la ferme.
    if (!ferme) return setFiche({ texte: l.contenu });
    ouvrirIntervention(ferme.id, l.contenu);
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
    const ferme = l.fermeId ? fermeParId.get(l.fermeId) : undefined;
    const suggeree = ferme ? undefined : suggestions.get(l.id);
    const repere = ecriture && !l.fait;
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
        className={"panel grid items-stretch overflow-hidden " + (repere ? "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] " : ecriture ? "grid-cols-[auto_minmax(0,1fr)_auto] " : "grid-cols-[auto_minmax(0,1fr)] ") + (prise ? "teinte teinte-ligne" : "")}
      >
        {/* Action B : la case « Fait ». Décocher passe toujours par une confirmation. */}
        <button
          type="button"
          role="checkbox"
          aria-checked={l.fait}
          aria-label={l.fait ? `Remettre à faire « ${l.contenu} »` : `Marquer fait « ${l.contenu} »`}
          disabled={fige}
          onClick={() => (l.fait ? setARemettre(l) : setAValider(l))}
          className={"flex min-h-14 w-14 items-center justify-center hover:bg-secondary/60 disabled:cursor-default disabled:hover:bg-transparent " + ZONE}
        >
          <span aria-hidden className={"flex size-7 items-center justify-center rounded-md border-2 " + (l.fait ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}>
            {l.fait && <Check className="size-5" strokeWidth={3} />}
          </span>
        </button>
        {l.fait ? (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 py-1 pr-2">
            <span className="min-w-0">
              {texteLigne}
              {ferme && <span className="block truncate text-xs text-muted-foreground">{ferme.nom}</span>}
            </span>
            {l.faitPar && badge(l.faitParId, l.faitPar, "Fait · ")}
          </div>
        ) : (
          <div className="flex min-w-0 flex-col">
          {/* Action A : « Je prends », libérer le mien, ou reprendre celui d'un collègue (avec confirmation). */}
          <button
            type="button"
            disabled={fige}
            onClick={() => clicPrise(l)}
            aria-label={action === "prendre" ? `Je prends « ${l.contenu} »` : action === "liberer" ? `Libérer « ${l.contenu} » (pris par vous)` : `Reprendre « ${l.contenu} », pris par ${l.prisPar}`}
            className={"grid min-w-0 grow grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 py-1 pr-1 text-left hover:bg-secondary/40 disabled:cursor-default disabled:hover:bg-transparent " + ZONE}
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
          {/* Ferme liée : nom officiel et itinéraire. Sinon, la ferme reconnue dans le texte se lie en un clic. */}
          {ferme ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 pb-1.5 pr-1">
              <span className={PASTILLE + "min-w-0 border-input bg-secondary text-secondary-foreground"}>
                <MapPin className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{ferme.nom}</span>
              </span>
              <BoutonYAller ferme={ferme} icone="size-4" className={PASTILLE + "border-primary bg-card text-primary-text hover:bg-secondary"} />
            </div>
          ) : (
            suggeree &&
            !fige && (
              <div className="pb-1.5 pr-1">
                <button type="button" onClick={() => lier(l, suggeree.id)} aria-label={`Lier « ${l.contenu} » à la ferme ${suggeree.nom}`} className={PASTILLE + "border-dashed border-primary bg-card text-primary-text hover:bg-secondary"}>
                  <Link2 className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">Lier : {suggeree.nom}</span>
                </button>
              </div>
            )
          )}
          <EncartTantQueTuYEs infos={aPenser.get(ferme?.id ?? suggeree?.id ?? "")} className="mb-1.5 mr-1" />
          </div>
        )}
        {repere && (
          <button
            type="button"
            aria-label={`Modifier « ${l.contenu} »`}
            title="Modifier le dépannage"
            disabled={provisoire}
            onClick={() => {
              setAModifier(l);
              setTexteModification(l.contenu);
            }}
            className={"flex w-9 items-center justify-center text-muted-foreground hover:bg-secondary/60 hover:text-primary-text disabled:opacity-40 " + ZONE}
          >
            <Pencil className="size-4" aria-hidden />
          </button>
        )}
        {repere && (
          <button
            type="button"
            aria-label={ferme ? `Changer la ferme de « ${l.contenu} »` : `Associer une ferme à « ${l.contenu} »`}
            title={ferme ? "Changer la ferme" : "Associer une ferme"}
            disabled={provisoire}
            onClick={() => {
              setRechercheFerme("");
              setALier(l);
            }}
            className={"flex w-9 items-center justify-center hover:bg-secondary/60 disabled:opacity-40 " + (ferme ? "text-primary-text " : "text-muted-foreground ") + ZONE}
          >
            <MapPin className="size-5" aria-hidden />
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
              {/* Ferme reconnue pendant la frappe : discret, jamais bloquant. */}
              {detectees.length > 0 && (
                <div role="status" className="col-span-2 flex flex-wrap items-center gap-1.5 text-sm">
                  {reconnue && detectees.length === 1 ? (
                    <span className={PASTILLE + "border-primary bg-secondary text-secondary-foreground"}>
                      <MapPin className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">Ferme détectée : {reconnue.nom}</span>
                    </span>
                  ) : (
                    <>
                      <span className="font-semibold text-muted-foreground">{retenue ? "Ferme détectée :" : "Quelle ferme ?"}</span>
                      {detectees.map((d) => (
                        <button key={d.id} type="button" aria-pressed={retenue?.id === d.id} onClick={() => setChoisie(d.id)} className={PASTILLE + (retenue?.id === d.id ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-foreground hover:bg-secondary")}>
                          <MapPin className="size-4 shrink-0" aria-hidden />
                          <span className="truncate">{d.nom}</span>
                        </button>
                      ))}
                    </>
                  )}
                  <button
                    type="button"
                    aria-label="Ignorer la ferme détectée"
                    title="Ignorer"
                    onClick={() => {
                      setIgnorees((avant) => [...avant, ...detectees.map((d) => d.id)]);
                      setChoisie(null);
                    }}
                    className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                </div>
              )}
              {retenue && <ApercuRappels infos={aPenser.get(retenue.id)} />}
            </form>
          )}

          {!charge ? (
            <p className="mt-5 text-muted-foreground">Chargement de la liste…</p>
          ) : (
            <>
              <BoutonTournee tournee={tournee} couleur={teinteDe(profil.id, couleurs).hex} />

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

      <Dialog open={aModifier !== null} onOpenChange={(o) => !o && setAModifier(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Modifier le dépannage</DialogTitle>
            <DialogDescription className="text-base">Ajoutez une précision ou corrigez le texte pour toute l’équipe.</DialogDescription>
          </DialogHeader>
          <form onSubmit={enregistrerModification} className="flex flex-col gap-3">
            <label className="font-semibold">
              <span className="mb-1.5 block">Texte du dépannage</span>
              <textarea
                autoFocus
                rows={4}
                className="field min-h-28 resize-y"
                value={texteModification}
                maxLength={LONGUEUR_MAX_A_FAIRE}
                onChange={(e) => setTexteModification(e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="tap tap-outline" onClick={() => setAModifier(null)}>
                Annuler
              </button>
              <button type="submit" className="tap tap-primary" disabled={!texteModification.trim()}>
                Enregistrer
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={aLier !== null} onOpenChange={(o) => !o && setALier(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">{aLier?.fermeId ? "Changer la ferme" : "Associer une ferme"}</DialogTitle>
            <DialogDescription className="break-words text-base">« {aLier?.contenu} » — simple repère pour le GPS : aucune intervention n'est créée.</DialogDescription>
          </DialogHeader>
          <label>
            <span className="sr-only">Chercher une ferme</span>
            <input type="search" className="field" placeholder="Chercher une ferme…" value={rechercheFerme} onChange={(e) => setRechercheFerme(e.target.value)} autoComplete="off" />
          </label>
          <ul className="flex max-h-[45dvh] flex-col gap-1 overflow-y-auto">
            {fermes
              .filter((f) => fermeCorrespond(f, [], rechercheFerme))
              .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
              .slice(0, 40)
              .map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    aria-pressed={aLier?.fermeId === f.id}
                    onClick={() => {
                      if (aLier && ecriture) lier(aLier, f.id);
                      setALier(null);
                    }}
                    className={"flex min-h-12 w-full items-center gap-2 rounded-lg border-2 px-3 py-1.5 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring " + (aLier?.fermeId === f.id ? "border-primary bg-secondary" : "border-input")}
                  >
                    <MapPin className="size-5 shrink-0 text-primary-text" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate font-display text-lg font-bold leading-tight">{f.nom}</span>
                      {f.commune && <span className="block truncate text-sm text-muted-foreground">{f.commune}</span>}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
          {aLier?.fermeId && (
            <button
              type="button"
              className="tap tap-outline w-full text-lg"
              onClick={() => {
                if (ecriture) lier(aLier, null);
                setALier(null);
              }}
            >
              Retirer la ferme
            </button>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={aValider !== null} onOpenChange={(o) => !o && setAValider(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Voulez-vous créer une fiche d'intervention ?</DialogTitle>
            <DialogDescription asChild>
              <div className="text-left text-base text-foreground">
                {aValider && fermeDeLigne(aValider) && (
                  <span className="mb-1 flex min-w-0 items-center gap-1.5 font-display font-bold text-primary-text">
                    <MapPin className="size-5 shrink-0" aria-hidden />
                    <span className="truncate">{fermeDeLigne(aValider)?.nom}</span>
                  </span>
                )}
                <span className="line-clamp-4 break-words">« {aValider?.contenu} »</span>
              </div>
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <button type="button" className="tap tap-primary w-full text-lg" onClick={() => aValider && ecriture && creerFiche(aValider)}>
              <ClipboardPlus className="size-6" aria-hidden />
              Oui, créer la fiche
            </button>
            <button
              type="button"
              className="tap tap-outline w-full text-lg"
              onClick={() => {
                if (aValider && ecriture) void cocher(aValider.id, true).catch(signaler);
                setAValider(null);
              }}
            >
              Non, juste marquer fait
            </button>
            <button type="button" className="tap min-h-12 w-full text-muted-foreground underline-offset-4 hover:underline" onClick={() => setAValider(null)}>
              Annuler
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {fiche && <NouvelleInterventionDialog open onOpenChange={(o) => !o && setFiche(null)} prerempli={fiche.texte} />}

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
