import { ArrowDown, ArrowUp, CloudOff, Lock, RotateCcw } from "lucide-react";
import { useMenu } from "@/lib/menu";
import { basculerMenu, deplacerMenu, MENU_MASQUES_DEFAUT } from "@/lib/traite";

const BOUTON = "flex size-12 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-background text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-35 disabled:hover:bg-background";

/** « Mes onglets & menu » : chaque utilisateur choisit, pour son propre compte, les onglets affichés et leur ordre. */
export function OngletMenu() {
  const { lignes, changer, reinitialiser, personnalise, enAttente } = useMenu();

  return (
    <section aria-label="Mes onglets et menu" className="flex flex-col gap-4">
      <div className="panel flex flex-col gap-4 p-4">
        <div>
          <h2 className="text-2xl font-bold">Mes onglets & menu</h2>
          <p className="text-muted-foreground">
            Choisissez les onglets affichés dans le menu et leur ordre. Réglage propre à votre compte, repris sur tous vos appareils. Un onglet masqué n'est plus proposé pour la barre du bas.
          </p>
        </div>

        <ol className="flex flex-col gap-2">
          {lignes.map((l, i) => (
            <li key={l.id} className={"grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-border bg-background p-2 pl-3 " + (l.visible ? "" : "opacity-75")}>
              <span className="min-w-0">
                <span className={"block break-words text-lg font-semibold leading-tight " + (l.visible ? "" : "text-muted-foreground")}>
                  <span className="mr-2 font-normal text-muted-foreground">{i + 1}.</span>
                  {l.label}
                </span>
                {l.verrouille ? (
                  <span className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                    <Lock className="size-3.5 shrink-0" aria-hidden />
                    Toujours affiché
                  </span>
                ) : (
                  MENU_MASQUES_DEFAUT.includes(l.id) && !l.visible && <span className="mt-0.5 block text-sm text-muted-foreground">Désactivé d'origine : activez-le pour l'utiliser.</span>
                )}
              </span>
              <span className="flex items-center gap-1.5">
                <button type="button" className={BOUTON} aria-label={`Monter ${l.label}`} title="Monter" disabled={i === 0} onClick={() => changer(deplacerMenu(lignes, l.id, -1))}>
                  <ArrowUp className="size-6" aria-hidden />
                </button>
                <button type="button" className={BOUTON} aria-label={`Descendre ${l.label}`} title="Descendre" disabled={i === lignes.length - 1} onClick={() => changer(deplacerMenu(lignes, l.id, 1))}>
                  <ArrowDown className="size-6" aria-hidden />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={l.visible}
                  aria-label={`Afficher ${l.label}`}
                  title={l.verrouille ? "Toujours affiché" : l.visible ? "Masquer" : "Afficher"}
                  disabled={l.verrouille}
                  onClick={() => changer(basculerMenu(lignes, l.id))}
                  className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-50"
                >
                  <span aria-hidden className={"relative h-9 w-16 rounded-full border-2 transition-colors " + (l.visible ? "border-action bg-action" : "border-input bg-muted")}>
                    <span className={"absolute top-0.5 size-7 rounded-full bg-white shadow transition-transform " + (l.visible ? "translate-x-7.5" : "translate-x-0.5")} />
                  </span>
                </button>
              </span>
            </li>
          ))}
        </ol>

        {enAttente && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <CloudOff className="size-4 shrink-0" aria-hidden />
            Réglage gardé sur cet appareil ; il sera enregistré sur votre compte dès que le réseau le permet.
          </p>
        )}

        <button
          type="button"
          className="flex min-h-11 items-center gap-1.5 self-start rounded-lg px-2 text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-40 disabled:hover:no-underline"
          disabled={!personnalise}
          onClick={reinitialiser}
        >
          <RotateCcw className="size-4 shrink-0" aria-hidden />
          Réinitialiser par défaut
        </button>
      </div>
    </section>
  );
}
