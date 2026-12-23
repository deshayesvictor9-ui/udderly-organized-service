import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HISTORIQUE_MISES_A_JOUR, lireVersionVue, marquerVersionVue, MISE_A_JOUR, nouveautesAVoir, titreMiseAJour } from "@/lib/nouveautes";
import { useStore } from "@/lib/store";
import { formatDateCourte, type Role } from "@/lib/traite";

/** Un point « Thème : détail » montre son thème en gras ; sans « : », la phrase est affichée telle quelle. */
function Point({ texte }: { texte: string }) {
  const coupe = texte.indexOf(" : ");
  if (coupe < 0) return <li>{texte}</li>;
  return (
    <li>
      <strong className="font-semibold">{texte.slice(0, coupe)} :</strong>
      {texte.slice(coupe + 2)}
    </li>
  );
}

/** Contenu de la fenêtre « Dernière mise à jour », rouvert aussi depuis Paramètres → À propos. */
export function DialogueNouveautes({ ouverte, onFermer, role }: { ouverte: boolean; onFermer: () => void; role: Role }) {
  const [historique, setHistorique] = useState(false);
  if (historique) return <DialogueHistoriqueNouveautes ouverte={ouverte} onFermer={() => setHistorique(false)} role={role} />;
  return (
    <Dialog open={ouverte} onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <Sparkles className="size-5 shrink-0 text-accent" aria-hidden />
            Dernière mise à jour
          </DialogTitle>
          <DialogDescription>
            Mise à jour : <span className="font-mono font-bold text-foreground">{MISE_A_JOUR.version}</span> — {formatDateCourte(MISE_A_JOUR.date)}
          </DialogDescription>
        </DialogHeader>
        <h2 className="text-lg font-bold text-primary-text">{titreMiseAJour(role)}</h2>
        {role === "tech" && <p className="text-xs text-muted-foreground">Titre choisi par le créateur ; aucun émulateur PS5 n’est ajouté à l’application.</p>}
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-snug marker:text-accent">
          {MISE_A_JOUR.points.map((point) => (
            <Point key={point} texte={point} />
          ))}
        </ul>
        <button type="button" className="tap-sm text-primary-text" onClick={() => setHistorique(true)}>Voir les 10 dernières mises à jour</button>
        <button type="button" className="tap tap-primary w-full" onClick={onFermer}>
          OK, compris
        </button>
      </DialogContent>
    </Dialog>
  );
}

export function DialogueHistoriqueNouveautes({ ouverte, onFermer, role }: { ouverte: boolean; onFermer: () => void; role: Role }) {
  return (
    <Dialog open={ouverte} onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Les 10 dernières mises à jour</DialogTitle>
          <DialogDescription>De la plus récente à la plus ancienne : un résumé rapide de nos derniers ajouts.</DialogDescription>
        </DialogHeader>
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm marker:font-bold marker:text-primary-text">
          {HISTORIQUE_MISES_A_JOUR.map((maj, index) => <li key={maj.titre}><h3 className="font-semibold">{index === 0 ? titreMiseAJour(role) : maj.titre}</h3><p className="mt-0.5 leading-snug text-muted-foreground">{maj.resume}</p></li>)}
        </ol>
        <button type="button" className="tap tap-primary" onClick={onFermer}>Fermer l’historique</button>
      </DialogContent>
    </Dialog>
  );
}

/** Petite fenêtre « Dernière mise à jour », une seule fois par version, à l'ouverture de l'application. */
export function FenetreNouveautes({ userId }: { userId: string }) {
  const { profil } = useStore();
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => setOuverte(nouveautesAVoir(lireVersionVue(userId))), [userId]);

  function fermer() {
    marquerVersionVue(userId);
    setOuverte(false);
  }

  return <DialogueNouveautes ouverte={ouverte} onFermer={fermer} role={profil.role} />;
}
