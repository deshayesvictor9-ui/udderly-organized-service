import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lireVersionVue, marquerVersionVue, MISE_A_JOUR, nouveautesAVoir } from "@/lib/nouveautes";
import { formatDateCourte } from "@/lib/traite";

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
export function DialogueNouveautes({ ouverte, onFermer }: { ouverte: boolean; onFermer: () => void }) {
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
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-snug marker:text-accent">
          {MISE_A_JOUR.points.map((point) => (
            <Point key={point} texte={point} />
          ))}
        </ul>
        <button type="button" className="tap tap-primary w-full" onClick={onFermer}>
          OK, compris
        </button>
      </DialogContent>
    </Dialog>
  );
}

/** Petite fenêtre « Dernière mise à jour », une seule fois par version, à l'ouverture de l'application. */
export function FenetreNouveautes({ userId }: { userId: string }) {
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => setOuverte(nouveautesAVoir(lireVersionVue(userId))), [userId]);

  function fermer() {
    marquerVersionVue(userId);
    setOuverte(false);
  }

  return <DialogueNouveautes ouverte={ouverte} onFermer={fermer} />;
}
