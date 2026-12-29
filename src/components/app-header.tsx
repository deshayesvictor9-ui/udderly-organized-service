import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, BarChart3, Bot, CalendarClock, CalendarDays, ChevronDown, Fan, ClipboardList, Gauge, History, ListChecks, LogOut, MessagesSquare, MoonStar, Menu, Settings, ShieldCheck, Sprout, Tractor, Truck, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { PastilleNonLus } from "@/components/pastille-non-lus";
import { ActionsEnEchec, BadgeReseau, BandeReseau } from "@/components/compresseurs";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { useARedonner } from "@/lib/a-redonner";
import { useChat } from "@/lib/chat";
import { useMenu } from "@/lib/menu";
import { useStockCamion } from "@/lib/stock-camion";
import { useStore } from "@/lib/store";
import { ongletsQuiTiennent, type OngletMenu } from "@/lib/traite";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** Où mène chaque onglet du menu. `icone` : simple icône dans la barre du PC. */
const LIENS = {
  fermes: { to: "/", icon: Tractor },
  preventifs: { to: "/preventifs", icon: CalendarClock },
  "a-faire": { to: "/a-faire", icon: ListChecks },
  assistant: { to: "/assistant", icon: Bot },
  "a-redonner": { to: "/a-redonner", icon: ArrowLeftRight, icone: true },
  "stock-camion": { to: "/stock-camion", icon: Truck, icone: true },
  compresseurs: { to: "/compresseurs", icon: Fan },
  optitraite: { to: "/optitraite", icon: Gauge },
  chronologie: { to: "/chronologie", icon: History },
  "conseil-performance": { to: "/conseil-performance", icon: Sprout },
  agenda: { to: "/agenda", icon: CalendarDays, icone: true },
  astreinte: { to: "/astreinte", icon: MoonStar },
  messages: { to: "/messages", icon: MessagesSquare },
  secretariat: { to: "/secretariat", icon: ClipboardList },
  stats: { to: "/stats", icon: BarChart3 },
  parametres: { to: "/parametres", icon: Settings },
  "super-admin": { to: "/super-admin", icon: ShieldCheck },
} as const satisfies Record<OngletMenu, { to: string; icon: LucideIcon; icone?: true }>;

type LienMenu = { label: string; to: (typeof LIENS)[OngletMenu]["to"]; icon: LucideIcon; icone?: true };
const ECART = 4;
const ICONE = "relative flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground data-[status=active]:bg-primary-foreground/15 data-[status=active]:text-primary-foreground";
const TEXTE =
  "flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 font-display text-base font-semibold xl:max-[1920px]:px-1.5 xl:max-[1920px]:text-[0.9rem] text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground data-[status=active]:bg-primary-foreground/15 data-[status=active]:text-primary-foreground";

/** Contenu d'un onglet de la barre : simple icône avec pastille, ou libellé (l'icône laisse la place au texte sur un PC étroit). */
function ContenuOnglet({ lien, nombre }: { lien: LienMenu; nombre: number }) {
  const Icon = lien.icon;
  return lien.icone ? (
    <>
      <Icon className="size-5" aria-hidden />
      <PastilleNonLus nombre={nombre} className="absolute -right-0.5 -top-0.5 h-5 min-w-5 px-1 text-xs" />
    </>
  ) : (
    <>
      <Icon className="size-5 xl:max-[1920px]:hidden" aria-hidden />
      {lien.label}
      <PastilleNonLus nombre={nombre} />
    </>
  );
}

/**
 * Barre du PC : les onglets tiennent toujours sur une seule ligne. Ceux qui ne rentrent pas dans la largeur disponible
 * passent, dans l'ordre, dans le menu déroulant « Plus » ; rien ne déborde ni ne se coupe.
 */
function BarreBureau({ liens, pastille }: { liens: LienMenu[]; pastille: (to: string) => number }) {
  const zone = useRef<HTMLDivElement>(null);
  const mesure = useRef<HTMLDivElement>(null);
  const [tient, setTient] = useState(liens.length);
  const nombre = liens.length;
  useLayoutEffect(() => {
    const z = zone.current;
    const m = mesure.current;
    if (!z || !m) return;
    const calculer = () => {
      // La rangée de mesure porte tous les onglets, puis le bouton « Plus ».
      const largeurs = Array.from(m.children, (e) => (e as HTMLElement).offsetWidth);
      const plus = largeurs.pop() ?? 0;
      if (z.clientWidth > 0) setTient(ongletsQuiTiennent(largeurs, plus, z.clientWidth, ECART));
    };
    calculer();
    if (typeof ResizeObserver === "undefined") return;
    const observateur = new ResizeObserver(calculer);
    observateur.observe(z);
    observateur.observe(m);
    return () => observateur.disconnect();
  }, [nombre]);

  const visibles = liens.slice(0, tient);
  const suite = liens.slice(tient);
  const enAttente = suite.reduce((total, l) => total + pastille(l.to), 0);
  return (
    <div ref={zone} className="relative flex h-16 min-w-0 flex-1 items-center justify-end gap-1 overflow-hidden">
      {/* Copie invisible de tous les onglets : elle donne leur largeur réelle, pastilles comprises. */}
      <div ref={mesure} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 flex gap-1">
        {liens.map((l) => (
          <span key={l.to} className={l.icone ? ICONE : TEXTE}>
            <ContenuOnglet lien={l} nombre={pastille(l.to)} />
          </span>
        ))}
        <span className={TEXTE}>
          Plus
          <ChevronDown className="size-4" aria-hidden />
          <PastilleNonLus nombre={enAttente} />
        </span>
      </div>
      {visibles.map((l) => (
        <Link key={l.to} to={l.to} activeOptions={{ exact: l.to === "/" }} className={l.icone ? ICONE : TEXTE} {...(l.icone ? { "aria-label": l.label, title: l.label } : {})}>
          <ContenuOnglet lien={l} nombre={pastille(l.to)} />
        </Link>
      ))}
      {suite.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger className={TEXTE + " focus-visible:outline-3 focus-visible:outline-ring data-[state=open]:bg-primary-foreground/15"} aria-label={`Plus d'onglets (${suite.length})`}>
            Plus
            <ChevronDown className="size-4" aria-hidden />
            <PastilleNonLus nombre={enAttente} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {suite.map((l) => (
              <DropdownMenuItem key={l.to} asChild>
                <Link to={l.to} activeOptions={{ exact: l.to === "/" }} className="flex min-h-11 cursor-pointer items-center gap-2 text-base font-semibold data-[status=active]:bg-secondary">
                  <l.icon className="size-5" aria-hidden />
                  {l.label}
                  <PastilleNonLus nombre={pastille(l.to)} className="ml-auto" />
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export function AppHeader() {
  const [ouvert, setOuvert] = useState(false);
  const { profil, nonAJour } = useStore();
  const qc = useQueryClient();
  const { totalNonLus } = useChat();
  // Pastille : messages non lus.
  const { aRendre } = useARedonner();
  // Pastilles : messages non lus, pièces que je dois redonner à un collègue, pièces commandées que j'attends.
  const pastille = (to: string) => (to === "/messages" ? totalNonLus : to === "/a-redonner" ? aRendre : to === "/stock-camion" ? aRecevoir : 0);
  const deconnexion = useDeconnexion();
  const { aRecevoir } = useStockCamion();
  // Onglets, droits et ordre : « Mes onglets & menu » des Paramètres (Stats, Secrétariat et Super-Admin suivent toujours le rôle).
  const { lignes } = useMenu();
  const liens: LienMenu[] = lignes.filter((l) => l.visible).map((l) => ({ label: l.label, ...LIENS[l.id] }));
  return (
    <header className="bg-primary-strong text-primary-foreground shadow-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 2xl:max-w-[110rem]">
        <Link to="/" className="flex shrink-0 items-center gap-3 rounded-md focus-visible:outline-3 focus-visible:outline-ring">
          <img src="/favicon.svg" alt="" width={36} height={36} className="size-9 rounded-lg ring-1 ring-primary-foreground/30" />
          <span className="font-display text-2xl font-bold tracking-wide">
            Lait's <span className="text-action">Track</span>
          </span>
        </Link>

        <nav className="hidden min-w-0 flex-1 items-center justify-end gap-1 xl:flex" aria-label="Navigation principale">
          <BadgeReseau />
          <BarreBureau liens={liens} pastille={pastille} />
          <button
            type="button"
            onClick={() => void deconnexion()}
            aria-label="Déconnexion"
            title="Déconnexion"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:outline-3 focus-visible:outline-ring"
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </nav>

        <div className="flex items-center gap-1 xl:hidden">
          <Link
            to="/messages"
            aria-label="Messages"
            className="relative hidden size-12 items-center justify-center rounded-lg hover:bg-primary-foreground/10 focus-visible:outline-3 focus-visible:outline-ring data-[status=active]:bg-primary-foreground/15 lg:flex"
          >
            <MessagesSquare className="size-7" aria-hidden />
            <PastilleNonLus nombre={totalNonLus} className="absolute -right-0.5 -top-0.5 h-5 min-w-5 px-1 text-xs ring-2 ring-primary-strong" />
          </Link>
          <Link
            to="/parametres"
            aria-label="Paramètres"
            className="flex size-12 items-center justify-center rounded-lg hover:bg-primary-foreground/10 focus-visible:outline-3 focus-visible:outline-ring data-[status=active]:bg-primary-foreground/15"
          >
            <Settings className="size-7" aria-hidden />
          </Link>
        <Sheet open={ouvert} onOpenChange={setOuvert}>
          <SheetTrigger asChild>
            <button
              type="button"
              className="flex size-12 items-center justify-center rounded-lg hover:bg-primary-foreground/10 focus-visible:outline-3 focus-visible:outline-ring"
              aria-label="Ouvrir le menu"
            >
              <Menu className="size-8" aria-hidden />
            </button>
          </SheetTrigger>
          <SheetContent side="right" className="w-72 overflow-y-auto">
            <SheetHeader>
              <SheetTitle className="font-display text-2xl">Menu</SheetTitle>
              <SheetDescription>
                {profil.nomComplet} · {profil.concessionNom}
              </SheetDescription>
            </SheetHeader>
            <div className="px-4">
              <BadgeReseau complet />
            </div>
            <nav className="mt-2 flex flex-col gap-3 px-4" aria-label="Menu">
              {liens.map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  activeOptions={{ exact: to === "/" }}
                  onClick={() => setOuvert(false)}
                  className="tap tap-outline justify-start data-[status=active]:bg-primary data-[status=active]:text-primary-foreground"
                >
                  <Icon className="size-6" aria-hidden />
                  {label}
                  <PastilleNonLus nombre={pastille(to)} className="ml-auto" />
                </Link>
              ))}
              <button type="button" className="tap justify-start text-destructive" onClick={() => void deconnexion()}>
                <LogOut className="size-6" aria-hidden />
                Déconnexion
              </button>
            </nav>
          </SheetContent>
        </Sheet>
        </div>
      </div>
      {/* Sur téléphone et tablette, l'état du réseau s'affiche sous la barre dès qu'il y a quelque chose à savoir. */}
      <div className="xl:hidden">
        <BandeReseau />
      </div>
      {/* Une relecture a échoué : l'écran garde les dernières données connues, signalées comme telles. */}
      {nonAJour && (
        <button type="button" role="status" onClick={() => void qc.invalidateQueries()} className="block w-full bg-warning px-4 py-1 text-center text-sm font-bold text-warning-foreground focus-visible:outline-3 focus-visible:outline-ring">
          Données non à jour — appuyez pour réessayer
        </button>
      )}
      <ActionsEnEchec />
    </header>
  );
}
