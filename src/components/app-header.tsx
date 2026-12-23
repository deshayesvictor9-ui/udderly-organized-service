import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, BarChart3, CalendarClock, Fan, ClipboardList, Gauge, History, ListChecks, LogOut, MessagesSquare, MoonStar, Menu, Settings, ShieldCheck, Tractor } from "lucide-react";
import { useState } from "react";
import { PastilleNonLus } from "@/components/chat";
import { BadgeReseau, BandeReseau } from "@/components/compresseurs";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { useARedonner } from "@/lib/a-redonner";
import { useChat } from "@/lib/chat";
import { useStore } from "@/lib/store";
import { estAdminConcession, voitSecretariat } from "@/lib/traite";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const LIENS = [
  { to: "/", label: "Fermes", icon: Tractor },
  { to: "/preventifs", label: "Préventifs", icon: CalendarClock },
  { to: "/a-faire", label: "Liste dépannage", icon: ListChecks },
  { to: "/a-redonner", label: "Pièces à redonner", icon: ArrowLeftRight, icone: true },
  { to: "/compresseurs", label: "Compresseurs", icon: Fan, menu: true },
  { to: "/optitraite", label: "Optitraite", icon: Gauge },
  { to: "/chronologie", label: "Chronologie", icon: History },
  { to: "/astreinte", label: "Astreinte", icon: MoonStar },
  { to: "/messages", label: "Messages", icon: MessagesSquare },
  { to: "/secretariat", label: "Secrétariat", icon: ClipboardList, bureau: true },
  { to: "/stats", label: "Stats", icon: BarChart3, admin: true },
  { to: "/parametres", label: "Paramètres", icon: Settings },
  { to: "/super-admin", label: "Super-Admin", icon: ShieldCheck, superAdmin: true },
] as const;

export function AppHeader() {
  const [ouvert, setOuvert] = useState(false);
  const { profil } = useStore();
  const { totalNonLus } = useChat();
  // Pastille : messages non lus.
  const { aRendre } = useARedonner();
  // Pastilles : messages non lus, et pièces que je dois redonner à un collègue.
  const pastille = (to: string) => (to === "/messages" ? totalNonLus : to === "/a-redonner" ? aRendre : 0);
  const deconnexion = useDeconnexion();
  // "Stats" : admin et Super-Admin ; "Secrétariat" : masqué pour le technicien standard ; "Super-Admin" : propriétaire de l'application.
  const visibles = LIENS.filter((l) => (!("admin" in l) || estAdminConcession(profil)) && (!("bureau" in l) || voitSecretariat(profil)) && (!("superAdmin" in l) || profil.superAdmin));
  // Pour la secrétaire, son espace passe en tête du menu.
  const secretaire = profil.role === "secretaire" && !profil.superAdmin;
  const liens = secretaire ? [...visibles.filter((l) => "bureau" in l), ...visibles.filter((l) => !("bureau" in l))] : visibles;
  return (
    <header className="bg-primary-strong text-primary-foreground shadow-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
        <Link to="/" className="flex items-center gap-3 rounded-md focus-visible:outline-3 focus-visible:outline-ring">
          <img src="/favicon.svg" alt="" width={36} height={36} className="size-9 rounded-lg ring-1 ring-primary-foreground/30" />
          <span className="font-display text-2xl font-bold tracking-wide">
            Lait's <span className="text-action">Track</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 xl:flex" aria-label="Navigation principale">
          <BadgeReseau />
          {/* "Compresseurs" s'ouvre depuis les onglets de la page Préventifs sur PC : la barre reste lisible. */}
          {liens.filter((l) => !("menu" in l)).map(({ to, label, icon: Icon, ...lien }) => "icone" in lien ? (
            // Barre déjà pleine sur PC : cet onglet reste une icône, avec sa pastille.
            <Link
              key={to}
              to={to}
              aria-label={label}
              title={label}
              className="relative flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground data-[status=active]:bg-primary-foreground/15 data-[status=active]:text-primary-foreground"
            >
              <Icon className="size-5" aria-hidden />
              <PastilleNonLus nombre={pastille(to)} className="absolute -right-0.5 -top-0.5 h-5 min-w-5 px-1 text-xs" />
            </Link>
          ) : (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/" }}
              className="flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 font-display text-base font-semibold xl:max-2xl:px-1.5 xl:max-2xl:text-[0.9rem] text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground data-[status=active]:bg-primary-foreground/15 data-[status=active]:text-primary-foreground"
            >
              {/* Sur un écran de PC étroit, les icônes laissent la place aux libellés. */}
              <Icon className="size-5 xl:max-2xl:hidden" aria-hidden />
              {label}
              <PastilleNonLus nombre={pastille(to)} />
            </Link>
          ))}
          <button
            type="button"
            onClick={() => void deconnexion()}
            aria-label="Déconnexion"
            title="Déconnexion"
            className="flex size-11 items-center justify-center rounded-lg text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:outline-3 focus-visible:outline-ring"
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
    </header>
  );
}
