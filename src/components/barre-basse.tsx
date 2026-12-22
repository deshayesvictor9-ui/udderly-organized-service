import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, BarChart3, CalendarClock, ChevronRight, ClipboardList, Fan, Gauge, History, ListChecks, MessagesSquare, MoonStar, Plus, ScanBarcode, Search, Tractor, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { PastilleNonLus } from "@/components/chat";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useChat } from "@/lib/chat";
import { usePreferences } from "@/lib/preferences";
import { cibleFerme, deposerDepannage } from "@/lib/brouillon";
import { useStore } from "@/lib/store";
import { AUTRE_EQUIPEMENT, libelleModele, ONGLETS_BARRE, positionPlus, reglageBarre, sansAccents, type OngletBarre } from "@/lib/traite";

const ONGLET =
  "relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 font-semibold leading-none text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring data-[status=active]:text-primary-text";
const MAX_FERMES = 40;

/** Où mène chaque onglet ; « Pièces » ouvre le catalogue des Paramètres. */
const DESTINATION = {
  fermes: { to: "/", icon: Tractor },
  preventifs: { to: "/preventifs", icon: CalendarClock },
  "a-faire": { to: "/a-faire", icon: ListChecks },
  chronologie: { to: "/chronologie", icon: History },
  messages: { to: "/messages", icon: MessagesSquare },
  astreinte: { to: "/astreinte", icon: MoonStar },
  optitraite: { to: "/optitraite", icon: Gauge },
  compresseurs: { to: "/compresseurs", icon: Fan },
  pieces: { to: "/parametres", icon: ScanBarcode },
  secretariat: { to: "/secretariat", icon: ClipboardList },
  stats: { to: "/stats", icon: BarChart3 },
} as const satisfies Record<OngletBarre, { to: string; icon: LucideIcon }>;

const COLONNES: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6", 7: "grid-cols-7" };

/**
 * Les onglets et, au milieu, le « + ». De 3 à 7 cases : au-delà de 5, les libellés passent en version courte et
 * les icônes rétrécissent pour rester lisibles. `apercu` : même rendu, sans rien de cliquable (page Paramètres).
 */
export function OngletsBarre({ onglets, plus, nonLus = 0, apercu = false, onPlus, libellePlus = "Nouvelle intervention" }: { onglets: OngletBarre[]; plus: boolean; nonLus?: number; apercu?: boolean; onPlus?: () => void; libellePlus?: string }) {
  const cases = onglets.length + (plus ? 1 : 0);
  const dense = cases >= 6;
  const taille = dense ? "text-[0.62rem]" : "text-[0.7rem]";
  const icone = dense ? "size-5" : "size-6";
  const rond =
    "-mt-5 flex items-center justify-center self-start justify-self-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_18px_rgb(0_49_102/0.45)] ring-4 ring-card " + (dense ? "size-13" : "size-16");
  const milieu = positionPlus(onglets.length);

  const onglet = (id: OngletBarre) => {
    const def = ONGLETS_BARRE.find((o) => o.id === id);
    if (!def) return null;
    const { to, icon: Icone } = DESTINATION[id];
    const contenu = (
      <>
        <span className="relative">
          <Icone className={icone} aria-hidden />
          {id === "messages" && <PastilleNonLus nombre={nonLus} className="absolute -right-3 -top-2 h-5 min-w-5 px-1 text-xs ring-2 ring-card" />}
        </span>
        {/* Un libellé long (« Liste dépannage ») passe en version courte dès 5 cases, pour ne jamais être coupé. */}
        <span className="max-w-full truncate">{dense || (cases >= 5 && def.label.length > 12) ? def.court : def.label}</span>
      </>
    );
    const classe = `${ONGLET} ${taille}`;
    if (apercu) return <span key={id} className={classe}>{contenu}</span>;
    if (id === "pieces")
      return (
        <Link key={id} to="/parametres" search={{ onglet: "pieces" }} aria-label={def.label} className={classe}>
          {contenu}
        </Link>
      );
    return (
      <Link key={id} to={to} activeOptions={{ exact: to === "/" }} aria-label={def.label} className={classe}>
        {contenu}
      </Link>
    );
  };

  return (
    <div className={"mx-auto grid h-16 max-w-xl items-stretch " + (COLONNES[cases] ?? "grid-cols-5")}>
      {onglets.slice(0, milieu).map(onglet)}
      {plus &&
        (apercu ? (
          <span className={rond}>
            <Plus className={dense ? "size-7" : "size-9"} aria-hidden />
          </span>
        ) : (
          <button type="button" aria-label={libellePlus} title={libellePlus} onClick={onPlus} className={rond + " hover:bg-primary-strong focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"}>
            <Plus className={dense ? "size-7" : "size-9"} aria-hidden />
          </button>
        ))}
      {onglets.slice(milieu).map(onglet)}
    </div>
  );
}

/** Réglage de la barre de ce compte sur cet appareil, toujours filtré par ses droits réels. */
export function useBarre() {
  const { profil } = useStore();
  const { preferences } = usePreferences();
  const reglage = reglageBarre(preferences.barre, profil);
  // Le Super-Admin qui consulte une concession cliente ne saisit pas d'intervention.
  return { ...reglage, plusAffiche: reglage.plus && !profil.inspection };
}

/**
 * Barre de navigation basse (téléphone et tablette, sous 1024 px) : les onglets choisis par l'utilisateur dans Paramètres
 * (3 à 6) et, au centre, le « + » : saisie d'un dépannage sur la liste, nouvelle intervention ailleurs.
 */
export function BarreBasse() {
  const { onglets, plusAffiche } = useBarre();
  const { totalNonLus } = useChat();
  const listeDepannage = useLocation({ select: (location) => location.pathname }) === "/a-faire";
  const [nouvelle, setNouvelle] = useState(false);

  const ouvrirAjout = () => {
    if (!listeDepannage) return setNouvelle(true);
    const champ = document.getElementById("ajout-depannage");
    // Focus dans le geste du clic : le clavier du téléphone s'ouvre directement.
    champ?.focus({ preventScroll: true });
    champ?.scrollIntoView({ block: "center", behavior: "instant" });
  };

  return (
    <>
      <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_49_102/0.14)] lg:hidden print:hidden">
        <OngletsBarre onglets={onglets} plus={plusAffiche} nonLus={totalNonLus} onPlus={ouvrirAjout} libellePlus={listeDepannage ? "Ajouter un dépannage" : "Nouvelle intervention"} />
      </nav>
      {plusAffiche && !listeDepannage && <NouvelleInterventionDialog open={nouvelle} onOpenChange={setNouvelle} />}
    </>
  );
}

/**
 * Choix rapide ferme → équipement ; la ferme de l'écran en cours est proposée d'office, puis un robot ou « Autre (hors robot) ».
 * Depuis la Liste dépannage : `fermeDepart` est la ferme du dépannage et `prerempli` son texte, repris comme compte-rendu.
 */
export function NouvelleInterventionDialog({ open, onOpenChange, fermeDepart, prerempli }: { open: boolean; onOpenChange: (o: boolean) => void; fermeDepart?: string; prerempli?: string }) {
  const { fermes, equipements, profil } = useStore();
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const [fermeId, setFermeId] = useState("");
  const [recherche, setRecherche] = useState("");

  // À l'ouverture : on part de la ferme affichée (fiche ferme ou fiche d'un de ses équipements), sinon de la liste.
  const fermeEcran = fermeDepart ?? params.fermeId ?? equipements.find((e) => e.id === params.equipementId)?.fermeId ?? "";
  useEffect(() => {
    if (!open) return;
    setRecherche("");
    setFermeId(fermeEcran);
  }, [open, fermeEcran]);

  const ouvrir = (equipementId: string) => {
    if (prerempli) deposerDepannage(equipementId, prerempli, profil.nomComplet);
    onOpenChange(false);
    void navigate({ to: "/equipements/$equipementId/intervention", params: { equipementId } });
  };
  // Hors robot (tank, compresseur, lavage…) : l'intervention est rattachée à la ferme.
  const ouvrirAutre = (id: string) => {
    if (prerempli) deposerDepannage(cibleFerme(id), prerempli, profil.nomComplet);
    onOpenChange(false);
    void navigate({ to: "/fermes/$fermeId/intervention", params: { fermeId: id } });
  };
  // Le choix de l'équipement est toujours proposé : un robot de la ferme ou « Autre (hors robot) ».
  const choisir = (id: string) => setFermeId(id);

  const ferme = fermes.find((f) => f.id === fermeId);
  const eqs = ferme ? equipements.filter((e) => e.fermeId === ferme.id) : [];
  const q = sansAccents(recherche.trim());
  const trouvees = q ? fermes.filter((f) => sansAccents(`${f.nom} ${f.commune}`).includes(q)) : fermes;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Nouvelle intervention</DialogTitle>
          <DialogDescription className="break-words text-base">{prerempli ? `« ${prerempli} » — ` : ""}{ferme ? `${ferme.nom} — sur quel équipement ?` : "Sur quelle ferme ?"}</DialogDescription>
        </DialogHeader>
        {ferme ? (
          <div className="flex flex-col gap-3">
            {eqs.map((e) => (
              <button key={e.id} type="button" className="tap tap-outline min-h-16 w-full justify-between text-xl" onClick={() => ouvrir(e.id)}>
                <span className="min-w-0 truncate">{e.nom}</span>
                <span className="shrink-0 text-base font-normal text-muted-foreground">{libelleModele(e) || e.categorie}</span>
              </button>
            ))}
            <button type="button" className="tap tap-outline min-h-16 w-full justify-between border-dashed text-xl" onClick={() => ouvrirAutre(ferme.id)}>
              <span className="min-w-0 truncate">{AUTRE_EQUIPEMENT}</span>
              <span className="shrink-0 text-base font-normal text-muted-foreground">Tank, compresseur…</span>
            </button>
            <button type="button" className="tap min-h-12 justify-start px-2 text-primary-text underline underline-offset-4" onClick={() => setFermeId("")}>
              <ArrowLeft className="size-5" aria-hidden />
              Choisir une autre ferme
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <label className="relative block">
              <span className="sr-only">Rechercher une ferme</span>
              <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input type="search" className="field pl-13" placeholder="Rechercher une ferme" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
            </label>
            <ul className="flex flex-col gap-2">
              {trouvees.slice(0, MAX_FERMES).map((f) => (
                <li key={f.id}>
                  <button type="button" className="tap tap-outline min-h-14 w-full justify-between text-left text-lg" onClick={() => choisir(f.id)}>
                    <span className="min-w-0">
                      <span className="block truncate">{f.nom}</span>
                      {f.commune && <span className="block truncate text-sm font-normal text-muted-foreground">{f.commune}</span>}
                    </span>
                    <ChevronRight className="size-6 shrink-0 text-primary-text" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {trouvees.length === 0 && <p className="panel p-4 text-center">Aucune ferme ne correspond.</p>}
            {trouvees.length > MAX_FERMES && <p className="text-sm text-muted-foreground">{trouvees.length - MAX_FERMES} autres fermes : précisez la recherche.</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
