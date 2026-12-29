import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { Toaster } from "../components/ui/sonner";
import { supabase } from "../integrations/supabase/client";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { fermerCompteHorsLigne } from "../lib/cache-hors-ligne";
import { compteSurAppareil } from "../lib/session-locale";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cette page n'existe pas ou a été déplacée.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Cette page ne s'est pas chargée
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Un problème est survenu. Réessayez ou revenez à l'accueil.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Réessayer
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Retour à l'accueil
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Lait's Track" },
      { name: "description", content: "Suivi des interventions techniques sur robots de traite et matériel d'élevage." },
      { name: "theme-color", content: "#003166" },
      { name: "apple-mobile-web-app-title", content: "Lait's Track" },
      { property: "og:title", content: "Lait's Track" },
      { property: "og:description", content: "Suivi des interventions techniques sur robots de traite et matériel d'élevage." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const utilisateur = useRef<string | null | undefined>(undefined);

  // Seul abonnement aux changements de session : il relance la garde d'accès et le cache.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Changement de personne (y compris depuis un autre onglet) : on jette tout ce qui est en cache.
      const id = session?.user.id ?? null;
      const precedent = utilisateur.current;
      const change = precedent !== undefined && precedent !== id;
      if (change) {
        void queryClient.cancelQueries();
        queryClient.clear();
        // Les données gardées pour l'ouverture sans réseau partent avec le compte.
        if (precedent) void fermerCompteHorsLigne(precedent);
      }
      utilisateur.current = id;
      // Ouverture sans réseau avec un jeton à renouveler : la session est annoncée vide alors qu'elle est toujours
      // sur l'appareil. Son retour ne doit pas passer pour un changement de personne.
      if (event === "INITIAL_SESSION" && !session) {
        void compteSurAppareil().then((compte) => {
          if (compte && utilisateur.current === null) utilisateur.current = compte.id;
        });
      }
      // Revenir sur l'application redéclenche « SIGNED_IN » pour le même compte : rien n'est alors relu.
      // La garde d'accès et les données ne repartent que pour un vrai changement de compte (ou du compte lui-même).
      if (!change && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      void router.invalidate();
      if (change && id !== null) void queryClient.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <div className="min-h-screen bg-background">
        <Outlet />
      </div>
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  );
}
