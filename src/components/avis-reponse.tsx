// Sous une réponse de l'assistant : « Cette réponse a aidé / Pas utile » et « Pré-remplir un rapport ».
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { NouvelleInterventionDialog } from "@/components/barre-basse";
import { voterReponseIa, type MonAvis } from "@/lib/avis-ia.functions";
import { referencesMentionnees, resumeDiagnostic } from "@/lib/assistant-regles";
import { useStore } from "@/lib/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POUCE = "flex min-h-12 items-center justify-center gap-2 rounded-lg border-2 px-3 font-semibold focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60";

export function AvisReponse({ messageId, contenu, avis, onVote }: { messageId: string; contenu: string; avis: MonAvis | undefined; onVote: (avis: MonAvis) => void }) {
  const { catalogue, profil } = useStore({ catalogue: true });
  const voterServeur = useServerFn(voterReponseIa);
  const [envoi, setEnvoi] = useState(false);
  const [commenter, setCommenter] = useState(false);
  const [commentaire, setCommentaire] = useState("");
  const [rapport, setRapport] = useState(false);
  // Une réponse non gardée dans l'historique n'a pas d'identifiant : elle ne peut pas être notée.
  const notable = UUID.test(messageId) && !profil.inspection;

  async function voter(vote: 1 | -1, texte = "") {
    setEnvoi(true);
    try {
      const r = await voterServeur({ data: { messageId, vote, commentaire: texte } });
      if (!r.ok) return void toast.error(r.erreur);
      onVote({ messageId, vote, commentaire: texte });
      toast.success("Merci pour votre avis.");
      if (vote === 1 || texte) setCommenter(false);
    } catch {
      toast.error("Votre avis n'a pas pu être envoyé. Vérifiez le réseau.");
    } finally {
      setEnvoi(false);
    }
  }

  function envoyerCommentaire(e: FormEvent) {
    e.preventDefault();
    void voter(-1, commentaire.trim()).then(() => setCommenter(false));
  }

  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3 text-base">
      {notable && (
        <div role="group" aria-label="Votre avis sur cette réponse" className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={avis?.vote === 1} disabled={envoi} onClick={() => void voter(1)} className={POUCE + (avis?.vote === 1 ? " border-success bg-success text-success-foreground" : " border-border hover:bg-secondary")}>
            <ThumbsUp className="size-5 shrink-0" aria-hidden />
            Cette réponse a aidé
          </button>
          <button
            type="button"
            aria-pressed={avis?.vote === -1}
            disabled={envoi}
            onClick={() => {
              setCommentaire(avis?.commentaire ?? "");
              setCommenter(true);
              if (avis?.vote !== -1) void voter(-1);
            }}
            className={POUCE + (avis?.vote === -1 ? " border-destructive bg-destructive text-destructive-foreground" : " border-border hover:bg-secondary")}
          >
            <ThumbsDown className="size-5 shrink-0" aria-hidden />
            Pas utile
          </button>
        </div>
      )}
      {notable && commenter && (
        <form onSubmit={envoyerCommentaire} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 font-semibold">
            Qu'est-ce qui n'allait pas ? (facultatif)
            <textarea className="field-sm min-h-16 font-normal" value={commentaire} maxLength={1000} onChange={(e) => setCommentaire(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="tap-sm tap-outline" onClick={() => setCommenter(false)}>
              Fermer
            </button>
            <button type="submit" className="tap-sm tap-primary" disabled={envoi || !commentaire.trim()}>
              Envoyer le commentaire
            </button>
          </div>
        </form>
      )}
      {!profil.inspection && (
        <button type="button" className="tap tap-outline min-h-12 w-full text-base" onClick={() => setRapport(true)}>
          <FilePlus2 className="size-5 shrink-0" aria-hidden />
          Pré-remplir un rapport
        </button>
      )}
      <NouvelleInterventionDialog open={rapport} onOpenChange={setRapport} ia={{ resume: resumeDiagnostic(contenu), pieces: referencesMentionnees(contenu, catalogue) }} />
    </div>
  );
}
