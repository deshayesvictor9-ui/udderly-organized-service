import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import { useAFaire } from "@/lib/a-faire";
import { choisirCouleurTechnicien } from "@/lib/a-faire.functions";
import { useStore } from "@/lib/store";
import { PALETTE_LISTE, teinteDe, type TeinteListe } from "@/lib/traite";

/** Variables de couleur d'un membre, à poser avec la classe `teinte` (clair et sombre). */
export const styleTeinte = (t: TeinteListe): CSSProperties => ({ "--teinte": t.hex, "--teinte-sombre": t.sombre }) as CSSProperties;

/** « Ma couleur dans la Liste dépannage » : réglage discret, enregistré sur le compte (visible par toute l'équipe). */
export function ChoixCouleurListe() {
  const { profil } = useStore();
  const { disponible, couleurs, maCouleur, choisirCouleur } = useAFaire();
  const [enCours, setEnCours] = useState(false);
  if (!disponible) return null;
  const actuelle = teinteDe(profil.id, couleurs);

  async function choisir(couleur: string | null) {
    setEnCours(true);
    try {
      await choisirCouleur(couleur);
      toast.success(couleur ? "Couleur enregistrée" : "Couleur automatique rétablie");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "La couleur n'a pas pu être enregistrée. Réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="panel flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-2xl font-bold">Ma couleur dans la Liste dépannage</h2>
        <p className="text-muted-foreground">
          Les dépannages que vous prenez s'affichent dans cette couleur pour toute l'équipe.{" "}
          {maCouleur ? "Couleur choisie par vous." : `Couleur attribuée automatiquement : ${actuelle.nom}.`}
        </p>
      </div>
      <div role="radiogroup" aria-label="Ma couleur" className="flex flex-wrap gap-2">
        {PALETTE_LISTE.map((c) => {
          const choisie = actuelle.hex === c.hex;
          return (
            <button
              key={c.hex}
              type="button"
              role="radio"
              aria-checked={choisie}
              aria-label={c.nom}
              title={c.nom}
              disabled={enCours}
              onClick={() => void choisir(c.hex)}
              style={styleTeinte(c)}
              className={"teinte teinte-point flex size-12 items-center justify-center rounded-full text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 " + (choisie ? "ring-4 ring-ring ring-offset-2 ring-offset-card" : "")}
            >
              {choisie && <Check className="size-6" strokeWidth={3} aria-hidden />}
            </button>
          );
        })}
      </div>
      {maCouleur && (
        <button type="button" className="self-start rounded-lg px-1 py-2 font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring" disabled={enCours} onClick={() => void choisir(null)}>
          Revenir à la couleur automatique
        </button>
      )}
    </div>
  );
}

/** Réglage réservé au Super-Admin : la même couleur est utilisée dans la Liste dépannage pour toute l'équipe. */
export function CouleursTechniciensSuperAdmin() {
  const { profil, equipe: membres } = useStore();
  const { charge, disponible, couleurs, equipe } = useAFaire();
  const qc = useQueryClient();
  const choisirServeur = useServerFn(choisirCouleurTechnicien);
  const [enCours, setEnCours] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (v: { technicienId: string; couleur: string | null }) => choisirServeur({ data: v }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["a-faire", profil.id, profil.concessionId] }),
  });

  if (!profil.superAdmin) return null;
  const techniciens = equipe.filter((m) => membres.find((x) => x.id === m.id)?.role === "tech");

  async function choisir(technicienId: string, couleur: string | null) {
    setEnCours(technicienId);
    try {
      const r = await mutation.mutateAsync({ technicienId, couleur });
      if (!r.ok) throw new Error(r.erreur);
      toast.success(couleur ? "Couleur enregistrée" : "Couleur automatique rétablie");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "La couleur n'a pas pu être enregistrée. Réessayez.");
    } finally {
      setEnCours(null);
    }
  }

  return (
    <section aria-label="Couleurs des techniciens" className="panel flex flex-col gap-4 border-2 border-primary p-4">
      <div>
        <h2 className="text-2xl font-bold">Couleurs des techniciens</h2>
        <p className="text-muted-foreground">Choisissez la couleur de chaque technicien dans la Liste dépannage. Le réglage est visible par toute l'équipe.</p>
      </div>
      {!charge ? (
        <p className="text-muted-foreground">Chargement de l'équipe…</p>
      ) : !disponible ? (
        <p role="alert" className="text-destructive-text">La liste des techniciens est indisponible. Réessayez dans un instant.</p>
      ) : equipe.length > 0 && membres.length === 0 ? (
        <p className="text-muted-foreground">Chargement des rôles…</p>
      ) : techniciens.length === 0 ? (
        <p className="text-muted-foreground">Aucun technicien dans cette concession.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {techniciens.map((t) => {
            const actuelle = teinteDe(t.id, couleurs);
            return (
              <div key={t.id} className="rounded-xl border-2 border-border bg-background p-3">
                <div className="mb-3">
                  <h3 className="text-lg font-semibold">{t.nom}</h3>
                  <p className="text-sm text-muted-foreground">{t.couleur ? `Couleur choisie : ${actuelle.nom}.` : `Couleur automatique : ${actuelle.nom}.`}</p>
                </div>
                <div role="radiogroup" aria-label={`Couleur de ${t.nom}`} className="flex flex-wrap gap-2">
                  {PALETTE_LISTE.map((c) => {
                    const choisie = actuelle.hex === c.hex;
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        role="radio"
                        aria-checked={choisie}
                        aria-label={`${t.nom} : ${c.nom}`}
                        title={c.nom}
                        disabled={enCours === t.id}
                        onClick={() => void choisir(t.id, c.hex)}
                        style={styleTeinte(c)}
                        className={"teinte teinte-point flex size-12 items-center justify-center rounded-full text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 " + (choisie ? "ring-4 ring-ring ring-offset-2 ring-offset-card" : "")}
                      >
                        {choisie && <Check className="size-6" strokeWidth={3} aria-hidden />}
                      </button>
                    );
                  })}
                </div>
                {t.couleur && (
                  <button type="button" className="mt-2 rounded-lg px-1 py-2 text-sm font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-3 focus-visible:outline-ring" aria-label={`Revenir à la couleur automatique pour ${t.nom}`} disabled={enCours === t.id} onClick={() => void choisir(t.id, null)}>
                    Couleur automatique
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
