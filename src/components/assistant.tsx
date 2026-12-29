// Écran « IA Dépannage » : question, réponse sourcée, historique personnel et quota du jour.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bot, History, Loader2, Plus, SendHorizontal, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AvisReponse } from "@/components/avis-reponse";
import { useOuvertureDocument } from "@/components/ligne-document";
import { ReponseIa } from "@/components/reponse-ia";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MODELES_IA, QUESTION_MAX, type MessageIa, type ModeleIa, type SourceDoc } from "@/lib/assistant-regles";
import { lireMesAvisIa, type MonAvis } from "@/lib/avis-ia.functions";
import { etatAssistant, lireConversationIa, poserQuestion, supprimerConversationIa, type EtatAssistant } from "@/lib/assistant.functions";
import { useStore } from "@/lib/store";

const jourHeure = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

export function Assistant({ conversationId, ouvrir }: { conversationId: string | null; ouvrir: (id: string | null) => void }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(etatAssistant);
  const lire = useServerFn(lireConversationIa);
  const demander = useServerFn(poserQuestion);
  const supprimer = useServerFn(supprimerConversationIa);
  const lireAvis = useServerFn(lireMesAvisIa);
  const cleEtat = ["assistant", profil.id, profil.concessionId] as const;
  const cleFil = (id: string) => ["assistant-conversation", profil.id, profil.concessionId, id] as const;
  const etat = useQuery({ queryKey: cleEtat, queryFn: () => charger() });
  const fil = useQuery({ queryKey: cleFil(conversationId ?? ""), queryFn: () => lire({ data: { id: conversationId! } }), enabled: conversationId !== null, staleTime: 60_000 });
  const [texte, setTexte] = useState("");
  const [modele, setModele] = useState<ModeleIa | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState("");
  /** Réponses obtenues mais non gardées dans l'historique : elles restent à l'écran. */
  const [local, setLocal] = useState<MessageIa[]>([]);
  const [historique, setHistorique] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const documents = useOuvertureDocument();

  const messages = conversationId ? (fil.data?.ok ? fil.data.messages : []) : local;
  const idsReponses = messages.filter((m) => m.role === "reponse" && /^[0-9a-f-]{36}$/i.test(m.id)).map((m) => m.id);
  const cleAvis = ["assistant-avis", profil.id, profil.concessionId, ...idsReponses] as const;
  const avis = useQuery({ queryKey: cleAvis, queryFn: () => lireAvis({ data: { messageIds: idsReponses } }), enabled: idsReponses.length > 0, staleTime: 5 * 60_000 });
  const derniereQuestion = useRef<HTMLLIElement>(null);
  const idDerniere = [...messages].reverse().find((m) => m.role === "question")?.id;
  // Pendant l'attente, l'indicateur est amené à l'écran ; ensuite la réponse se lit depuis son début.
  useEffect(() => {
    if (enCours) fin.current?.scrollIntoView({ block: "end" });
    else if (idDerniere) derniereQuestion.current?.scrollIntoView({ block: "start" });
  }, [enCours, idDerniere]);

  const quota = etat.data?.etat === "ok" ? etat.data.quota : null;
  const reste = quota ? Math.max(quota.limite - quota.utilisees, 0) : 0;
  const conversations = etat.data?.etat === "ok" ? etat.data.conversations : [];

  const ouvrirDoc = (d: SourceDoc) => void documents.ouvrir({ cle: d.chemin, chemin: d.chemin, nom: `${d.nom}.pdf`, taille: 0, date: null }, `#page=${d.page}`);

  function nouvelle() {
    setLocal([]);
    setErreur("");
    setTexte("");
    ouvrir(null);
  }

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    const question = texte.trim();
    if (question.length < 2 || enCours || reste === 0) return;
    setEnCours(question);
    setErreur("");
    setTexte("");
    try {
      const r = await demander({ data: { question, modele, conversationId } });
      if (r.quota) qc.setQueryData<EtatAssistant>(cleEtat, (avant) => (avant?.etat === "ok" ? { ...avant, quota: r.quota! } : avant));
      if (!r.ok) {
        setErreur(r.erreur);
        setTexte(question);
        return;
      }
      const posee: MessageIa = { id: `q-${r.reponse.id}`, role: "question", contenu: question, sources: null, date: r.reponse.date };
      const suite = { ok: true as const, messages: [...messages, posee, r.reponse] };
      if (r.nonGardee || !r.conversationId) {
        toast.warning("La réponse n'a pas pu être gardée dans l'historique.");
        setLocal(suite.messages);
        if (conversationId) qc.setQueryData(cleFil(conversationId), suite);
        return;
      }
      qc.setQueryData(cleFil(r.conversationId), suite);
      setLocal([]);
      if (r.conversationId !== conversationId) ouvrir(r.conversationId);
      void qc.invalidateQueries({ queryKey: cleEtat });
    } catch {
      setErreur("La question n'a pas pu être envoyée. Vérifiez le réseau et réessayez.");
      setTexte(question);
      void qc.invalidateQueries({ queryKey: cleEtat });
    } finally {
      setEnCours(null);
    }
  }

  async function retirer(id: string) {
    const r = await supprimer({ data: { id } }).catch(() => ({ ok: false }));
    if (!r.ok) return void toast.error("La conversation n'a pas pu être supprimée.");
    if (id === conversationId) nouvelle();
    await qc.invalidateQueries({ queryKey: cleEtat });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <h1 className="flex min-w-0 items-center gap-2 text-3xl font-bold leading-tight">
          <Bot className="size-8 shrink-0 text-primary-text" aria-hidden />
          IA Dépannage
        </h1>
        {quota && (
          <span className={"shrink-0 rounded-full border-2 px-3 py-1 text-sm font-bold " + (reste === 0 ? "border-destructive text-destructive-text" : "border-border text-muted-foreground")} title="Questions posées aujourd'hui">
            {quota.utilisees}/{quota.limite} aujourd'hui
          </span>
        )}
      </div>

      {etat.data?.etat === "base-absente" && (
        <p role="alert" className="panel border-2 border-destructive p-4 font-semibold">
          L'assistant n'est pas encore activé : le script SQL « assistant-ia-depannage » doit être exécuté dans Supabase.
        </p>
      )}
      {(etat.data?.etat === "erreur" || etat.isError) && (
        <div role="alert" className="panel flex flex-col gap-2 p-4">
          <p className="font-semibold">L'assistant n'a pas pu être chargé. Vérifiez le réseau.</p>
          <button type="button" className="tap tap-outline" onClick={() => void etat.refetch()}>
            Réessayer
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="tap tap-outline min-h-12 whitespace-nowrap px-2 text-base" onClick={nouvelle} disabled={enCours !== null}>
          <Plus className="size-5 shrink-0" aria-hidden />
          Nouvelle question
        </button>
        <button type="button" className="tap tap-outline min-h-12 text-base" onClick={() => setHistorique(true)} disabled={enCours !== null}>
          <History className="size-5 shrink-0" aria-hidden />
          Historique{conversations.length > 0 && ` (${conversations.length})`}
        </button>
      </div>

      <div role="radiogroup" aria-label="Modèle de robot" className="grid grid-cols-4 gap-1 rounded-2xl border-2 border-border bg-card p-1">
        {([null, ...MODELES_IA] as const).map((m) => (
          <button key={m ?? "tous"} type="button" role="radio" aria-checked={modele === m} onClick={() => setModele(m)} className={"tap min-h-12 px-1 text-base " + (modele === m ? "tap-primary" : "text-primary-text hover:bg-secondary")}>
            {m ?? "Tous"}
          </button>
        ))}
      </div>

      {messages.length === 0 && !enCours && !conversationId && (
        <p className="panel p-4 text-lg text-muted-foreground">Décrivez la panne : l'assistant cherche dans vos documents techniques indexés, dans tout l'historique des dépannages de la concession, et complète si besoin. Vérifiez toujours avant d'intervenir.</p>
      )}
      {conversationId && fil.isPending && <p role="status" className="panel p-4 text-muted-foreground">Chargement de la conversation…</p>}
      {conversationId && (fil.isError || (fil.data && !fil.data.ok)) && (
        <p role="alert" className="panel p-4 font-semibold text-destructive-text">
          {fil.data && !fil.data.ok ? fil.data.erreur : "La conversation n'a pas pu être chargée."}
        </p>
      )}

      <ol className="flex flex-col gap-3" aria-live="polite">
        {messages.map((m) =>
          m.role === "question" ? (
            <li key={m.id} ref={m.id === idDerniere ? derniereQuestion : undefined} className="ml-8 scroll-mt-20 rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-lg text-primary-foreground">
              <p className="whitespace-pre-wrap wrap-anywhere">{m.contenu}</p>
            </li>
          ) : (
            <li key={m.id} className="panel rounded-bl-sm p-3.5">
              <ReponseIa contenu={m.contenu} sources={m.sources} ouvrirDoc={ouvrirDoc} />
              <AvisReponse
                messageId={m.id}
                contenu={m.contenu}
                avis={avis.data?.find((a) => a.messageId === m.id)}
                onVote={(a) => qc.setQueryData<MonAvis[]>(cleAvis, (avant) => [...(avant ?? []).filter((x) => x.messageId !== a.messageId), a])}
              />
            </li>
          ),
        )}
        {enCours && (
          <>
            <li className="ml-8 rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-lg text-primary-foreground">
              <p className="whitespace-pre-wrap wrap-anywhere">{enCours}</p>
            </li>
            <li role="status" className="panel flex items-center gap-3 p-4 text-lg font-semibold">
              <Loader2 className="size-7 shrink-0 animate-spin text-primary-text motion-reduce:animate-none" aria-hidden />
              Recherche dans les docs et les dépannages...
            </li>
          </>
        )}
      </ol>
      <div ref={fin} className="scroll-mb-44" />

      <form onSubmit={(e) => void envoyer(e)} className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex flex-col gap-1 rounded-2xl border-2 border-primary bg-card p-2 shadow-lg lg:bottom-4">
        {erreur && (
          <p role="alert" className="px-1 font-semibold text-destructive-text">
            {erreur}
          </p>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <label className="sr-only" htmlFor="question-ia">
            Votre question
          </label>
          <textarea
            id="question-ia"
            className="field max-h-40 min-h-14 resize-none field-sizing-content"
            rows={2}
            placeholder={quota && reste === 0 ? "Quota du jour atteint" : "Ex. : le bras ne monte plus…"}
            value={texte}
            maxLength={QUESTION_MAX}
            disabled={enCours !== null}
            onChange={(e) => setTexte(e.target.value)}
          />
          <button type="submit" className="tap tap-action px-3" disabled={enCours !== null || texte.trim().length < 2 || !quota || reste === 0} aria-label="Envoyer la question">
            <SendHorizontal className="size-7" aria-hidden />
          </button>
        </div>
      </form>

      <Dialog open={historique} onOpenChange={setHistorique}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Mes conversations</DialogTitle>
            <DialogDescription>Visibles seulement avec votre compte.</DialogDescription>
          </DialogHeader>
          {conversations.length === 0 ? (
            <p className="text-muted-foreground">Aucune conversation pour l'instant.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {conversations.map((c) => (
                <li key={c.id} className="panel flex items-center gap-1 p-1">
                  <button
                    type="button"
                    className="min-h-14 min-w-0 flex-1 rounded-lg p-2 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
                    onClick={() => {
                      setHistorique(false);
                      setLocal([]);
                      setErreur("");
                      ouvrir(c.id);
                    }}
                  >
                    <span className="line-clamp-2 font-semibold leading-tight">{c.titre}</span>
                    <span className="block text-sm text-muted-foreground">{jourHeure(c.majLe)}</span>
                  </button>
                  <button type="button" aria-label={`Supprimer la conversation ${c.titre}`} title="Supprimer" className="flex size-14 shrink-0 items-center justify-center rounded-lg text-destructive-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" onClick={() => void retirer(c.id)}>
                    <Trash2 className="size-6" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      {documents.dialogue}
    </div>
  );
}
