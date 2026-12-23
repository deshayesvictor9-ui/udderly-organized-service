import { ArrowDown, ArrowUp, Minus, Plus, RotateCcw } from "lucide-react";
import { OngletsBarre } from "@/components/barre-basse";
import { Interrupteur } from "@/components/parametres/onglet-alertes";
import { useMenu } from "@/lib/menu";
import { usePreferences } from "@/lib/preferences";
import { useStore } from "@/lib/store";
import { BARRE_MAX, BARRE_MIN, basculerOngletBarre, deplacerOngletBarre, ONGLETS_BARRE, ongletsAutorises, positionPlus, reglageBarre, type OngletBarre as IdOnglet } from "@/lib/traite";

const BOUTON = "flex size-12 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-background text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-35 disabled:hover:bg-background";
const libelle = (id: IdOnglet) => ONGLETS_BARRE.find((o) => o.id === id)?.label ?? id;

/** « Ma barre de navigation mobile » : réglage personnel, ouvert à tous les rôles, gardé sur l'appareil. */
export function OngletBarre() {
  const { profil } = useStore();
  const { preferences, regler } = usePreferences();
  // Seuls les onglets affichés dans « Mes onglets & menu » sont proposés, dans le même ordre.
  const { visibles } = useMenu();
  const reglage = reglageBarre(preferences.barre, profil, visibles);
  const { onglets, plus } = reglage;
  const disponibles = ongletsAutorises(profil, visibles).filter((id) => !onglets.includes(id));
  const plusAffiche = plus && !profil.inspection;
  const defaut = reglageBarre(null, profil, visibles);
  const dorigine = preferences.barre === null || (plus === defaut.plus && onglets.join() === defaut.onglets.join());
  const changer = (suivants: IdOnglet[]) => regler({ barre: { onglets: suivants, plus } });
  const milieu = positionPlus(onglets.length);

  return (
    <section aria-label="Ma barre de navigation mobile" className="flex flex-col gap-4">
      <div className="panel flex flex-col gap-4 p-4">
        <div>
          <h2 className="text-2xl font-bold">Ma barre de navigation mobile</h2>
          <p className="text-muted-foreground">
            Choisissez les onglets du bas de l'écran sur téléphone et tablette. Réglage propre à votre compte sur cet appareil ; les autres pages restent dans le menu ☰ en haut. Un onglet masqué dans « Mes onglets & menu » n'est pas proposé ici.
          </p>
        </div>

        <div>
          <h3 className="text-lg font-semibold">
            Dans la barre : {onglets.length} onglet{onglets.length > 1 ? "s" : ""} <span className="font-normal text-muted-foreground">({BARRE_MIN} à {BARRE_MAX}, de gauche à droite)</span>
          </h3>
          <ol className="mt-2 flex flex-col gap-2">
            {onglets.map((id, i) => (
              <li key={id} className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-border bg-background p-2 pl-3">
                <span className="min-w-0 truncate text-lg font-semibold">
                  <span className="mr-2 text-muted-foreground">{i + 1}.</span>
                  {libelle(id)}
                </span>
                <span className="flex gap-1.5">
                  <button type="button" className={BOUTON} aria-label={`Monter ${libelle(id)}`} title="Monter" disabled={i === 0} onClick={() => changer(deplacerOngletBarre(onglets, id, -1))}>
                    <ArrowUp className="size-6" aria-hidden />
                  </button>
                  <button type="button" className={BOUTON} aria-label={`Descendre ${libelle(id)}`} title="Descendre" disabled={i === onglets.length - 1} onClick={() => changer(deplacerOngletBarre(onglets, id, 1))}>
                    <ArrowDown className="size-6" aria-hidden />
                  </button>
                  <button type="button" className={BOUTON} aria-label={`Retirer ${libelle(id)} de la barre`} title="Retirer de la barre" disabled={onglets.length <= BARRE_MIN} onClick={() => changer(basculerOngletBarre(onglets, id))}>
                    <Minus className="size-6" aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ol>
          {onglets.length <= BARRE_MIN && <p className="mt-2 text-sm text-muted-foreground">Il faut au moins {BARRE_MIN} onglets : ajoutez-en un autre avant d'en retirer un.</p>}
        </div>

        {disponibles.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold">Autres onglets disponibles</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {disponibles.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    className="tap tap-outline min-h-14 w-full justify-between text-lg"
                    disabled={onglets.length >= BARRE_MAX}
                    onClick={() => changer(basculerOngletBarre(onglets, id))}
                  >
                    <span className="min-w-0 truncate">{libelle(id)}</span>
                    <Plus className="size-6 shrink-0" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            {onglets.length >= BARRE_MAX && <p className="mt-2 text-sm text-muted-foreground">La barre est pleine ({BARRE_MAX} onglets) : retirez-en un pour en ajouter un autre.</p>}
          </div>
        )}

        {profil.inspection ? (
          <p className="rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">Mode Super-Admin : le bouton « + » est masqué tant que vous consultez cette concession en lecture seule.</p>
        ) : (
          <Interrupteur
            libelle="Afficher le bouton rapide + (Nouvelle intervention) dans la barre du bas"
            aide="Au milieu de la barre, depuis n'importe quel écran."
            actif={plus}
            onChange={(actif) => regler({ barre: { onglets, plus: actif } })}
          />
        )}

        <div>
          <h3 className="text-lg font-semibold">Aperçu</h3>
          <div
            role="img"
            aria-label={`Aperçu de la barre : ${[...onglets.slice(0, milieu).map(libelle), ...(plusAffiche ? ["+"] : []), ...onglets.slice(milieu).map(libelle)].join(", ")}`}
            className="mx-auto mt-2 max-w-md rounded-2xl border-2 border-border bg-background px-2 pb-1 pt-7"
          >
            <div className="rounded-xl border-t border-border bg-card shadow-[0_-4px_16px_rgb(0_49_102/0.14)]" aria-hidden>
              <OngletsBarre onglets={onglets} plus={plusAffiche} apercu />
            </div>
          </div>
        </div>

        <button type="button" className="tap tap-outline w-full" disabled={dorigine} onClick={() => regler({ barre: null })}>
          <RotateCcw className="size-6" aria-hidden />
          Réinitialiser par défaut
        </button>
      </div>
    </section>
  );
}
