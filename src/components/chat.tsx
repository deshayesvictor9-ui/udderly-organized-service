import { Link } from "@tanstack/react-router";
import { ArrowLeft, Bell, BellOff, BellRing, SendHorizontal, UserRound, UsersRound } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { useChat, useFil } from "@/lib/chat";
import { heureMessage, jourMessage, libelleNonLus, LONGUEUR_MAX_MESSAGE, type SalonChat } from "@/lib/traite";
import { cn } from "@/lib/utils";

/** Pastille rouge des messages non lus ; rien s'il n'y en a pas. */
export function PastilleNonLus({ nombre, className }: { nombre: number; className?: string }) {
  if (nombre <= 0) return null;
  return (
    <span
      aria-label={`${nombre} en attente`}
      className={cn("inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-sm font-bold leading-none text-white", className)}
    >
      {libelleNonLus(nombre)}
    </span>
  );
}

/** Proposée une seule fois à l'ouverture de l'application, tant qu'aucune réponse n'a été donnée. */
export function InviteNotifications() {
  const { inviteVisible, activerNotifications, refuserNotifications } = useChat();
  const [enCours, setEnCours] = useState(false);
  if (!inviteVisible) return null;
  return (
    <div role="dialog" aria-label="Activer les notifications" className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md lg:bottom-3">
      <div className="panel flex flex-col gap-3 border-2 border-primary p-4 shadow-xl">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <BellRing className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold">Activer les notifications ?</h2>
            <p className="text-muted-foreground">Soyez prévenu quand un collègue vous écrit pendant que l'application est ouverte.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="tap tap-outline" onClick={refuserNotifications} disabled={enCours}>
            Non merci
          </button>
          <button
            type="button"
            className="tap tap-action"
            disabled={enCours}
            onClick={() => {
              setEnCours(true);
              void activerNotifications().finally(() => setEnCours(false));
            }}
          >
            Activer
          </button>
        </div>
      </div>
    </div>
  );
}

/** Réglage discret des Paramètres : état des notifications et bouton pour les (ré)activer à la main. */
export function ReglageNotifications() {
  const { notifications, activerNotifications } = useChat();
  const [enCours, setEnCours] = useState(false);
  const texte = {
    granted: "Activées sur cet appareil : vous êtes prévenu des nouveaux messages quand l'application est ouverte.",
    denied: "Bloquées par le navigateur. Autorisez-les pour ce site dans les réglages du navigateur (icône à gauche de l'adresse), puis rechargez la page.",
    default: "Désactivées sur cet appareil.",
    indisponible: "Ce navigateur ne propose pas les notifications. La pastille des messages non lus reste visible.",
  }[notifications];
  const Icone = notifications === "granted" ? BellRing : notifications === "default" ? Bell : BellOff;
  return (
    <div className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border-2 border-border bg-background p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <Icone className="size-6 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-lg font-semibold">Notifications des messages</p>
        <p className="text-sm text-muted-foreground">{texte}</p>
      </div>
      {notifications === "default" && (
        <button
          type="button"
          className="col-span-2 min-h-12 rounded-lg border-2 border-primary px-4 font-semibold text-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring sm:col-span-1"
          disabled={enCours}
          onClick={() => {
            setEnCours(true);
            void activerNotifications()
              .then((etat) => {
                if (etat === "granted") toast.success("Notifications activées");
                else if (etat === "denied") toast.error("Le navigateur a refusé les notifications.");
              })
              .finally(() => setEnCours(false));
          }}
        >
          Activer
        </button>
      )}
    </div>
  );
}

/** Ligne d'une conversation dans la liste. */
export function LigneConversation({
  titre,
  sousTitre,
  canal,
  nonLus,
  actif,
  onClick,
  occupe,
}: {
  titre: string;
  sousTitre: string;
  canal?: boolean;
  nonLus: number;
  actif: boolean;
  onClick: () => void;
  occupe?: boolean;
}) {
  const Icone = canal ? UsersRound : UserRound;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={occupe}
      aria-current={actif ? "true" : undefined}
      className={cn(
        "grid min-h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 p-3 text-left focus-visible:outline-3 focus-visible:outline-ring",
        actif ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary",
      )}
    >
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", canal ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
        <Icone className="size-6" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-lg font-semibold">{titre}</span>
        <span className={cn("block truncate text-sm", nonLus > 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>{sousTitre}</span>
      </span>
      <PastilleNonLus nombre={nonLus} />
    </button>
  );
}

/** Conversation ouverte : messages, séparateurs de jour et zone d'écriture. */
export function FilDiscussion({ salon, sousTitre }: { salon: SalonChat; sousTitre: string }) {
  const { userId, envoyer } = useChat();
  const { messages, charge, erreur } = useFil(salon.id);
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const bas = useRef<HTMLDivElement>(null);
  const canal = salon.type !== "direct";

  // Le fil reste calé sur le dernier message, à l'ouverture comme à chaque arrivée.
  const dernierId = messages[messages.length - 1]?.id;
  useEffect(() => {
    bas.current?.scrollIntoView({ block: "end" });
  }, [dernierId, salon.id]);

  async function valider(e?: FormEvent) {
    e?.preventDefault();
    const corps = texte.trim();
    if (!corps || envoi) return;
    setEnvoi(true);
    try {
      await envoyer(salon.id, corps);
      setTexte("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Le message n'a pas pu être envoyé. Réessayez.");
    } finally {
      setEnvoi(false);
    }
  }

  function touche(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Entrée envoie, Maj+Entrée passe à la ligne.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void valider();
    }
  }

  return (
    <section aria-label={salon.titre} className="panel flex h-[calc(100dvh-13rem)] min-h-80 lg:h-[calc(100dvh-7.5rem)] lg:min-h-96 flex-col overflow-hidden">
      <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 border-b border-border bg-secondary px-2 py-2 lg:px-4">
        <Link
          to="/messages"
          aria-label="Retour aux conversations"
          className="flex size-12 items-center justify-center rounded-lg text-primary hover:bg-background focus-visible:outline-3 focus-visible:outline-ring lg:hidden"
        >
          <ArrowLeft className="size-7" aria-hidden />
        </Link>
        <div className="min-w-0 lg:col-span-2">
          <h2 className="truncate text-xl font-bold">{salon.titre}</h2>
          <p className="truncate text-sm text-muted-foreground">{sousTitre}</p>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-3 py-4" aria-live="polite">
        {!charge && <p className="text-center text-muted-foreground">Chargement…</p>}
        {erreur && <p className="text-center font-semibold text-destructive">{erreur}</p>}
        {charge && !erreur && messages.length === 0 && (
          <p className="mt-8 text-center text-muted-foreground">{salon.type === "technicians" ? "Aucun message pour l'instant. Lancez la discussion entre techniciens." : salon.type === "general" ? "Aucun message pour l'instant. Lancez la discussion avec toute l'équipe." : "Aucun message pour l'instant. Écrivez le premier."}</p>
        )}
        <ol className="flex flex-col gap-2">
          {messages.map((m, i) => {
            const moi = m.auteurId === userId;
            const jour = jourMessage(m.date);
            const precedent = messages[i - 1];
            const nouveauJour = !precedent || jourMessage(precedent.date) !== jour;
            const memeAuteur = !nouveauJour && precedent?.auteurId === m.auteurId;
            return (
              <Fragment key={m.id}>
                {nouveauJour && (
                  <li className="my-2 text-center text-sm font-semibold text-muted-foreground first-letter:uppercase" aria-label={jour}>
                    {jour}
                  </li>
                )}
                <li className={cn("flex", moi ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 sm:max-w-[70%]", moi ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-secondary text-foreground")}>
                    {canal && !moi && !memeAuteur && <p className="text-sm font-bold text-primary">{m.auteurNom}</p>}
                    <p className="whitespace-pre-wrap text-lg leading-snug wrap-anywhere">{m.corps}</p>
                    <p className={cn("mt-0.5 text-right text-xs", moi ? "text-primary-foreground/75" : "text-muted-foreground")}>{heureMessage(m.date)}</p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ol>
        <div ref={bas} />
      </div>

      <form onSubmit={(e) => void valider(e)} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 border-t border-border bg-card p-2">
        <label className="sr-only" htmlFor="message-chat">
          Votre message
        </label>
        <textarea
          id="message-chat"
          className="field max-h-40 resize-none"
          rows={1}
          placeholder="Écrire un message…"
          value={texte}
          maxLength={LONGUEUR_MAX_MESSAGE}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={touche}
        />
        <button type="submit" className="tap tap-action px-4" disabled={envoi || !texte.trim()} aria-label="Envoyer">
          <SendHorizontal className="size-7" aria-hidden />
        </button>
      </form>
    </section>
  );
}
