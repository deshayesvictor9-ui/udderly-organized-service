import { createFileRoute } from "@tanstack/react-router";
import { Check, Lock, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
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
import { LONGUEUR_MAX_A_FAIRE, partagerAFaire, type LigneAFaire } from "@/lib/traite";

const DESCRIPTION = "Liste de dépannage partagée par toute l'équipe : ajouter, cocher, faire le ménage.";

export const Route = createFileRoute("/_authenticated/a-faire")({
  head: () => ({
    meta: [
      { title: "Liste de dépannage — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Liste de dépannage — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AFaire,
});

const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (e: unknown) => void toast.error(e instanceof Error && e.message ? e.message : ECHEC, { id: "a-faire" });

function AFaire() {
  const { charge, disponible, ecriture, lignes, ajouter, cocher, supprimer, effacerCochees } = useAFaire();
  const [texte, setTexte] = useState("");
  const [menage, setMenage] = useState(false);
  const { aFaire, faites } = partagerAFaire(lignes);

  function valider(e: FormEvent) {
    e.preventDefault();
    const contenu = texte.trim();
    if (!contenu || !ecriture) return;
    setTexte("");
    ajouter(contenu).catch((err: unknown) => {
      // Le texte revient dans le champ : rien n'est perdu si l'envoi a échoué.
      setTexte((actuel) => actuel || contenu);
      signaler(err);
    });
  }

  const ligne = (l: LigneAFaire) => {
    // Une ligne tout juste ajoutée n'a pas encore son identifiant : elle se coche dès que la base l'a confirmée.
    const provisoire = l.id.startsWith("provisoire-");
    const fige = !ecriture || provisoire;
    return (
      <li key={l.id} className="panel grid grid-cols-[minmax(0,1fr)_auto] items-stretch overflow-hidden">
        <button
          type="button"
          role="checkbox"
          aria-checked={l.fait}
          disabled={fige}
          onClick={() => void cocher(l.id, !l.fait).catch(signaler)}
          className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 p-3 text-left hover:bg-secondary/60 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring disabled:cursor-default disabled:hover:bg-transparent"
        >
          <span
            aria-hidden
            className={"flex size-9 shrink-0 items-center justify-center rounded-lg border-2 " + (l.fait ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background")}
          >
            {l.fait && <Check className="size-6" strokeWidth={3} />}
          </span>
          <span className="min-w-0">
            <span className={"block break-words text-lg leading-snug " + (l.fait ? "text-muted-foreground line-through" : "font-semibold")}>{l.contenu}</span>
            {(l.fait ? l.faitPar : l.creePar) && (
              <span className="block truncate text-sm text-muted-foreground">{l.fait ? `Fait par ${l.faitPar}` : `Ajouté par ${l.creePar}`}</span>
            )}
          </span>
        </button>
        {ecriture && (
          <button
            type="button"
            aria-label={`Supprimer « ${l.contenu} »`}
            title="Supprimer"
            disabled={provisoire}
            onClick={() => void supprimer(l.id).catch(signaler)}
            className="flex w-12 items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring disabled:opacity-40"
          >
            <X className="size-5" aria-hidden />
          </button>
        )}
      </li>
    );
  };

  return (
    <Page>
      <h1 className="text-4xl font-bold">Liste de dépannage</h1>

      {charge && !disponible ? (
        <p className="panel mt-4 p-5 text-center text-lg" role="alert">
          La liste de dépannage est indisponible pour le moment. Vérifiez le réseau, elle se recharge toute seule.
        </p>
      ) : (
        <>
          {disponible && !ecriture ? (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
              <Lock className="size-5 shrink-0" aria-hidden />
              Mode Super-Admin : lecture seule. La liste se modifie depuis un compte de la concession.
            </p>
          ) : (
            <form onSubmit={valider} className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <label className="min-w-0">
                <span className="sr-only">Dépannage à faire</span>
                <input
                  type="text"
                  className="field"
                  placeholder="Ajouter un dépannage à faire... ex. Ferme Martin — bras bloqué"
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
            </form>
          )}

          {!charge ? (
            <p className="mt-5 text-muted-foreground">Chargement de la liste…</p>
          ) : (
            <>
              {aFaire.length > 0 ? (
                <ul aria-label="À faire" className="mt-5 flex flex-col gap-2">
                  {aFaire.map(ligne)}
                </ul>
              ) : (
                <p className="panel mt-5 p-5 text-center text-lg">{faites.length ? "Tout est fait." : "Rien à faire pour le moment."}</p>
              )}

              {faites.length > 0 && (
                <section aria-label="Faits" className="mt-6 border-t border-border pt-4">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <h2 className="text-lg font-semibold text-muted-foreground">
                      {faites.length} fait{faites.length > 1 ? "s" : ""}
                    </h2>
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
                  <ul className="mt-2 flex flex-col gap-2 opacity-80">{faites.map(ligne)}</ul>
                </section>
              )}
            </>
          )}
        </>
      )}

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
    </Page>
  );
}
