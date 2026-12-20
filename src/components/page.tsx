import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn("mx-auto w-full max-w-3xl px-4 pb-44 pt-5 lg:pb-32", className)}>{children}</main>;
}

export function Retour({ label, ...link }: { label: string } & Pick<LinkProps, "to" | "params">) {
  return (
    <Link
      {...link}
      className="mb-3 inline-flex min-h-12 items-center gap-2 rounded-lg pr-3 font-display text-lg font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring"
    >
      <ArrowLeft className="size-6" aria-hidden />
      {label}
    </Link>
  );
}

export function Introuvable({ quoi }: { quoi: string }) {
  return (
    <Page>
      <div className="panel p-6 text-center">
        <h1 className="text-3xl font-bold">{quoi} introuvable</h1>
        <p className="mt-2 text-muted-foreground">Cet élément n'existe pas ou n'existe plus.</p>
        <Link to="/" className="tap tap-primary mt-5">
          Retour aux fermes
        </Link>
      </div>
    </Page>
  );
}
