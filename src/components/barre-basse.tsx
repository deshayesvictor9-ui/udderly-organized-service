import { Link, useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeftRight, BarChart3, Bot, CalendarClock, CalendarDays, ChevronRight, ClipboardList, Fan, Gauge, History, ListChecks, MessagesSquare, MoonStar, Plus, ScanBarcode, Search, Sprout, Tractor, Truck, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PastilleNonLus } from "@/components/pastille-non-lus";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useARedonner } from "@/lib/a-redonner";
import { useChat } from "@/lib/chat";
import { useMenu } from "@/lib/menu";
import { usePreferences } from "@/lib/preferences";
import { useStockCamion } from "@/lib/stock-camion";
import { cibleFerme, deposerDepannage, deposerIa } from "@/lib/brouillon";
import { useStore } from "@/lib/store";
import { ONGLETS_BARRE, positionPlus, reglageBarre, robotParDefaut, sansAccents, technicienParDefaut, type OngletBarre } from "@/lib/traite";

const ONGLET =
  "relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 font-semibold leading-none text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring data-[status=active]:text-primary-text";
const MAX_FERMES = 40;

/** Où mène chaque onglet ; « Pièces » ouvre le catalogue des Paramètres. */
const DESTINATION = {
  fermes: { to: "/", icon: Tractor },
  preventifs: { to: "/preventifs", icon: CalendarClock },
  "a-faire": { to: "/a-faire", icon: ListChecks },
  assistant: { to: "/assistant", icon: Bot },
  "a-redonner": { to: "/a-redonner", icon: ArrowLeftRight },
  "stock-camion": { to: "/stock-camion", icon: Truck },
  chronologie: { to: "/chronologie", icon: History },
  "conseil-performance": { to: "/conseil-performance", icon: Sprout },
  messages: { to: "/messages", icon: MessagesSquare },
  agenda: { to: "/agenda", icon: CalendarDays },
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
export function OngletsBarre({ onglets, plus, nonLus = 0, aRendre = 0, aRecevoir = 0, apercu = false, onPlus, libellePlus = "Nouvelle intervention" }: { onglets: OngletBarre[]; plus: boolean; nonLus?: number; /** Pièces que je dois redonner à un collègue. */ aRendre?: number; /** Pièces commandées que j'attends. */ aRecevoir?: number; apercu?: boolean; onPlus?: () => void; libellePlus?: string }) {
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
          {id === "a-redonner" && <PastilleNonLus nombre={aRendre} className="absolute -right-3 -top-2 h-5 min-w-5 px-1 text-xs ring-2 ring-card" />}
          {id === "stock-camion" && <PastilleNonLus nombre={aRecevoir} className="absolute -right-3 -top-2 h-5 min-w-5 px-1 text-xs ring-2 ring-card" />}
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
  // Un onglet masqué dans « Mes onglets & menu » quitte aussi la barre.
  const { visibles } = useMenu();
  const reglage = reglageBarre(preferences.barre, profil, visibles);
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
  const { aRendre } = useARedonner();
  const { aRecevoir } = useStockCamion();
  const listeDepannage = useLocation({ select: (location) => location.pathname }) === "/a-faire";
  const [nouvelle, setNouvelle] = useState(false);
  const { tousEquipements } = useStore();
  const params = useParams({ strict: false });
  const ouvrirIntervention = useOuvrirIntervention();

  const ouvrirAjout = () => {
    if (!listeDepannage) {
      // Sur une fiche ferme ou la fiche d'un de ses équipements : le formulaire s'ouvre tout de suite. Ailleurs : choix de la ferme.
      const fermeEcran = params["fermeId"] ?? tousEquipements.find((e) => e.id === params["equipementId"])?.fermeId;
      return fermeEcran ? ouvrirIntervention(fermeEcran, undefined, params["equipementId"]) : setNouvelle(true);
    }
    const champ = document.getElementById("ajout-depannage");
    // Focus dans le geste du clic : le clavier du téléphone s'ouvre directement.
    champ?.focus({ preventScroll: true });
    champ?.scrollIntoView({ block: "center", behavior: "instant" });
  };

  return (
    <>
      <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_49_102/0.14)] lg:hidden print:hidden">
        <OngletsBarre onglets={onglets} plus={plusAffiche} nonLus={totalNonLus} aRendre={aRendre} aRecevoir={aRecevoir} onPlus={ouvrirAjout} libellePlus={listeDepannage ? "Ajouter un dépannage" : "Nouvelle intervention"} />
      </nav>
      {plusAffiche && !listeDepannage && <NouvelleInterventionDialog open={nouvelle} onOpenChange={setNouvelle} />}
    </>
  );
}

/**
 * Ouvre « Nouvelle intervention » sur une ferme sans demander le robot : le robot affiché à l'écran s'il y en a un,
 * sinon le premier robot de la ferme, sinon la fiche « hors robot ». Les autres robots se cochent dans le formulaire.
 * `prerempli` (Liste dépannage) : texte du dépannage repris comme compte-rendu.
 */
export function useOuvrirIntervention(): (fermeId: string, prerempli?: string, equipementId?: string) => void {
  const { equipements, equipe, profil } = useStore();
  const navigate = useNavigate();
  return (fermeId, prerempli, equipementId) => {
    const robot = equipements.find((e) => e.id === equipementId && e.fermeId === fermeId) ?? robotParDefaut(equipements, fermeId);
    // Le formulaire s'ouvre de toute façon : si le texte n'a pas pu être déposé sur l'appareil, le technicien en est prévenu.
    if (prerempli && !deposerDepannage(robot ? robot.id : cibleFerme(fermeId), prerempli, technicienParDefaut(profil, equipe))) toast.warning("Le texte du dépannage n'a pas pu être repris : recopiez-le dans le compte-rendu.");
    if (robot) void navigate({ to: "/equipements/$equipementId/intervention", params: { equipementId: robot.id } });
    else void navigate({ to: "/fermes/$fermeId/intervention", params: { fermeId } });
  };
}

/** Choix de la ferme d'une nouvelle intervention ; le formulaire s'ouvre ensuite directement, robots à cocher dedans. */
export function NouvelleInterventionDialog({ open, onOpenChange, prerempli, ia }: { open: boolean; onOpenChange: (o: boolean) => void; prerempli?: string; /** Brouillon tiré d'une réponse de l'assistant. */ ia?: { resume: string; pieces: { reference: string; designation: string }[] } }) {
  const { fermes } = useStore();
  const ouvrirIntervention = useOuvrirIntervention();
  const [recherche, setRecherche] = useState("");

  useEffect(() => {
    if (open) setRecherche("");
  }, [open]);

  const { equipements, equipe, profil } = useStore();
  const choisir = (id: string) => {
    onOpenChange(false);
    if (ia) {
      const robot = robotParDefaut(equipements, id);
      if (!deposerIa(robot ? robot.id : cibleFerme(id), ia.resume, ia.pieces, technicienParDefaut(profil, equipe))) toast.warning("La réponse n'a pas pu être reprise sur cet appareil.");
      ouvrirIntervention(id, undefined, robot?.id);
      return;
    }
    ouvrirIntervention(id, prerempli);
  };

  const q = sansAccents(recherche.trim());
  const trouvees = q ? fermes.filter((f) => sansAccents(`${f.nom} ${f.commune}`).includes(q)) : fermes;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Nouvelle intervention</DialogTitle>
          <DialogDescription className="break-words text-base">{prerempli ? `« ${prerempli} » — ` : ""}Sur quelle ferme ?</DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}
