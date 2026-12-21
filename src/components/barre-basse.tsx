import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, ChevronRight, ClipboardList, History, MessagesSquare, Plus, Search, Tractor } from "lucide-react";
import { useEffect, useState } from "react";
import { PastilleNonLus } from "@/components/chat";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useChat } from "@/lib/chat";
import { useStore } from "@/lib/store";
import { AUTRE_EQUIPEMENT, libelleModele, sansAccents } from "@/lib/traite";

const ONGLET =
  "relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[0.7rem] font-semibold leading-none text-muted-foreground hover:text-foreground focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring data-[status=active]:text-primary-text";
const MAX_FERMES = 40;

/**
 * Barre de navigation basse (téléphone et tablette, sous 1024 px) : 4 onglets principaux et, au centre, le « + »
 * qui ouvre « Nouvelle intervention » depuis n'importe quel écran. Les autres pages restent dans le menu.
 */
export function BarreBasse() {
  const { profil } = useStore();
  const { totalNonLus } = useChat();
  const [nouvelle, setNouvelle] = useState(false);
  // Le Super-Admin qui consulte une concession cliente ne saisit pas d'intervention.
  const saisie = !profil.inspection;
  // La secrétaire a son espace à portée de pouce, à la place des Préventifs (qui restent dans le menu).
  const secretaire = profil.role === "secretaire" && !profil.superAdmin;

  return (
    <>
      <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_49_102/0.14)] lg:hidden print:hidden">
        <div className={"mx-auto grid h-16 max-w-xl items-stretch " + (saisie ? "grid-cols-5" : "grid-cols-4")}>
          <Link to="/" activeOptions={{ exact: true }} className={ONGLET}>
            <Tractor className="size-6" aria-hidden />
            Fermes
          </Link>
          {secretaire ? (
            <Link to="/secretariat" className={ONGLET}>
              <ClipboardList className="size-6" aria-hidden />
              Secrétariat
            </Link>
          ) : (
            <Link to="/preventifs" className={ONGLET}>
              <CalendarClock className="size-6" aria-hidden />
              Préventifs
            </Link>
          )}
          {saisie && (
            <button
              type="button"
              aria-label="Nouvelle intervention"
              title="Nouvelle intervention"
              onClick={() => setNouvelle(true)}
              className="-mt-5 flex size-16 items-center justify-center self-start justify-self-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_18px_rgb(0_49_102/0.45)] ring-4 ring-card hover:bg-primary-strong focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Plus className="size-9" aria-hidden />
            </button>
          )}
          <Link to="/chronologie" className={ONGLET}>
            <History className="size-6" aria-hidden />
            Chronologie
          </Link>
          <Link to="/messages" className={ONGLET}>
            <span className="relative">
              <MessagesSquare className="size-6" aria-hidden />
              <PastilleNonLus nombre={totalNonLus} className="absolute -right-3 -top-2 h-5 min-w-5 px-1 text-xs ring-2 ring-card" />
            </span>
            Messages
          </Link>
        </div>
      </nav>
      {saisie && <NouvelleInterventionDialog open={nouvelle} onOpenChange={setNouvelle} />}
    </>
  );
}

/** Choix rapide ferme → équipement ; la ferme de l'écran en cours est proposée d'office, puis un robot ou « Autre (hors robot) ». */
function NouvelleInterventionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { fermes, equipements } = useStore();
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const [fermeId, setFermeId] = useState("");
  const [recherche, setRecherche] = useState("");

  // À l'ouverture : on part de la ferme affichée (fiche ferme ou fiche d'un de ses équipements), sinon de la liste.
  const fermeEcran = params.fermeId ?? equipements.find((e) => e.id === params.equipementId)?.fermeId ?? "";
  useEffect(() => {
    if (!open) return;
    setRecherche("");
    setFermeId(fermeEcran);
  }, [open, fermeEcran]);

  const ouvrir = (equipementId: string) => {
    onOpenChange(false);
    void navigate({ to: "/equipements/$equipementId/intervention", params: { equipementId } });
  };
  // Hors robot (tank, compresseur, lavage…) : l'intervention est rattachée à la ferme.
  const ouvrirAutre = (id: string) => {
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
          <DialogDescription className="text-base">{ferme ? `${ferme.nom} — sur quel équipement ?` : "Sur quelle ferme ?"}</DialogDescription>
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
