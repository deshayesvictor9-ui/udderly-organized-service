import { Link } from "@tanstack/react-router";
import { ArrowLeft, Bell, BellOff, BellRing, ImagePlus, Lightbulb, SendHorizontal, UserRound, UsersRound, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { useChat, useFil } from "@/lib/chat";
import { heureMessage, jourMessage, LONGUEUR_MAX_MESSAGE, type SalonChat } from "@/lib/traite";
import { cn } from "@/lib/utils";
import { preparerPhoto } from "@/lib/images";
import { erreurPhotoChat, MAX_PHOTOS_CHAT } from "@/lib/chat-photos";
import { usePreferences } from "@/lib/preferences";
import { iphoneHorsEcranAccueil } from "@/lib/push";
import { AIDE_IPHONE, LIBELLE_ETAT_PUSH, type EtatPush } from "@/lib/push-regles";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PastilleNonLus } from "@/components/pastille-non-lus";

export { PastilleNonLus };

const AIDE_BLOQUEES = "Les notifications sont bloquées sur cet appareil. Autorisez-les pour Lait's Track dans les réglages du téléphone ou du navigateur, puis rouvrez l'application.";

/**
 * Proposée à l'ouverture de l'application : une seule fois à tout le monde tant qu'aucune réponse n'a été donnée, et de
 * nouveau aux techniciens dont l'appareil n'est pas activé (relance).
 */
export function InviteNotifications() {
  const { inviteVisible, activerNotifications, refuserNotifications, relance, clorreRelance, activerAppareil } = useChat();
  const { regler } = usePreferences();
  const [enCours, setEnCours] = useState(false);
  if (!inviteVisible && !relance) return null;
  const aide = relance === "bloquees" ? AIDE_BLOQUEES : relance === "iphone" ? AIDE_IPHONE : null;

  const fermer = () => {
    if (relance) clorreRelance(true);
    if (inviteVisible) refuserNotifications();
  };
  const activer = () => {
    setEnCours(true);
    if (!relance) {
      void activerNotifications().finally(() => setEnCours(false));
      return;
    }
    regler({ notifications: true });
    // Appelé dans le geste d'appui : le navigateur refuse une demande d'autorisation différée.
    void activerAppareil()
      .then((r) => {
        // En cas d'échec, la relance reviendra à la prochaine ouverture.
        clorreRelance(r.ok);
        if (r.ok) toast.success("Cet appareil est inscrit aux notifications.");
        else toast.error(r.erreur);
      })
      .finally(() => setEnCours(false));
  };

  return (
    <div role="dialog" aria-label="Activer les notifications" className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md lg:bottom-3">
      <div className="panel flex flex-col gap-3 border-2 border-primary p-4 shadow-xl">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <BellRing className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-bold">Activer les notifications ?</h2>
            <p className="text-muted-foreground">{aide ?? "Soyez prévenu quand un collègue vous écrit, même application fermée ou écran verrouillé."}</p>
          </div>
        </div>
        {aide ? (
          <button type="button" className="tap tap-action" onClick={fermer}>
            J'ai compris
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className="tap tap-outline" onClick={fermer} disabled={enCours}>
              {relance ? "Plus tard" : "Non merci"}
            </button>
            <button type="button" className="tap tap-action" disabled={enCours} onClick={activer}>
              Activer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Paramètres : état réel des notifications push sur cet appareil, (ré)inscription et essai écran verrouillé. */
export function ReglageNotifications() {
  const { push, activerAppareil, testerPush } = useChat();
  const { regler } = usePreferences();
  const [action, setAction] = useState<"inscription" | "test" | null>(null);
  const detail: Record<EtatPush, string> = {
    actives: "Cet appareil reçoit chaque nouveau message, application ouverte, fermée ou écran verrouillé.",
    coupees: "Vous avez coupé les notifications sur cet appareil. Réactivez-les avec l'interrupteur ci-dessus.",
    "non-inscrit": "Les notifications sont autorisées, mais cet appareil n'est pas encore enregistré. Appuyez sur « Activer / Réinscrire cet appareil ».",
    "non-activees": "Appuyez sur « Activer / Réinscrire cet appareil » pour être prévenu des nouveaux messages.",
    bloquees: "Autorisez les notifications pour Lait's Track dans les réglages du navigateur ou du téléphone, puis revenez ici.",
    indisponible: iphoneHorsEcranAccueil() ? AIDE_IPHONE : "Ce navigateur ne propose pas les notifications push. La pastille des messages non lus reste visible.",
  };
  const Icone = push === "actives" ? BellRing : push === "bloquees" || push === "indisponible" ? BellOff : Bell;
  const bouton = "min-h-12 rounded-lg border-2 px-4 font-semibold focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60";
  return (
    <div className="flex flex-col gap-3 rounded-xl border-2 border-border bg-background p-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <Icone className={cn("mt-1 size-6 shrink-0", push === "actives" ? "text-primary" : push === "bloquees" ? "text-destructive" : "text-muted-foreground")} aria-hidden />
        <div className="min-w-0">
          <p className="text-lg font-semibold">Notifications des messages</p>
          <p role="status" className={cn("font-bold", push === "actives" ? "text-primary" : push === "bloquees" ? "text-destructive" : "text-foreground")}>
            {LIBELLE_ETAT_PUSH[push]}
          </p>
          <p className="text-sm text-muted-foreground">{detail[push]}</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          className={cn(bouton, "border-primary text-primary hover:bg-secondary")}
          disabled={action !== null}
          onClick={() => {
            setAction("inscription");
            regler({ notifications: true });
            void activerAppareil()
              .then((r) => (r.ok ? toast.success("Cet appareil est inscrit aux notifications.") : toast.error(r.erreur)))
              .finally(() => setAction(null));
          }}
        >
          {action === "inscription" ? "Inscription…" : "Activer / Réinscrire cet appareil"}
        </button>
        <button
          type="button"
          className={cn(bouton, "border-border text-foreground hover:bg-secondary")}
          disabled={action !== null || push !== "actives"}
          onClick={() => {
            setAction("test");
            void testerPush()
              .then((r) => {
                if (r.ok) toast("Notification dans 5 secondes", { description: "Verrouillez l'écran ou fermez l'application maintenant." });
                else toast.error(r.erreur);
              })
              .finally(() => setAction(null));
          }}
        >
          {action === "test" ? "Envoi…" : "Tester une notif (délai 5 s)"}
        </button>
      </div>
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
  support,
}: {
  titre: string;
  sousTitre: string;
  canal?: boolean;
  support?: boolean;
  nonLus: number;
  actif: boolean;
  onClick: () => void;
  occupe?: boolean;
}) {
  const Icone = support ? Lightbulb : canal ? UsersRound : UserRound;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={occupe}
      aria-current={actif ? "true" : undefined}
      className={cn(
        "grid min-h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 p-3 text-left focus-visible:outline-3 focus-visible:outline-ring",
        actif || support ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary",
      )}
    >
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full", canal ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
        <Icone className="size-6" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className={cn("block text-lg font-semibold", support ? "break-words" : "truncate")}>{titre}</span>
        <span className={cn("block text-sm", support ? "break-words" : "truncate", nonLus > 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>{sousTitre}</span>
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
  const [photos, setPhotos] = useState<Blob[]>([]);
  const [compression, setCompression] = useState("");
  const [agrandie, setAgrandie] = useState<string | null>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const occupe = useRef(false);
  const [apercus, setApercus] = useState<string[]>([]);
  useEffect(() => {
    const urls = photos.map((p) => URL.createObjectURL(p));
    setApercus(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);

  async function ajouterPhotos(fichiers: File[]) {
    if (occupe.current || envoi) return;
    occupe.current = true;
    const places = MAX_PHOTOS_CHAT - photos.length;
    if (fichiers.length > places) toast.info("3 photos maximum par message.");
    const selection = fichiers.slice(0, places);
    const nouvelles: Blob[] = [];
    try {
      for (const [i, photo] of selection.entries()) {
        setCompression(`Compression ${i + 1} / ${selection.length}…`);
        const allegee = await preparerPhoto(photo);
        const erreur = erreurPhotoChat(allegee);
        if (erreur) toast.error(erreur);
        else nouvelles.push(allegee);
      }
      setPhotos((avant) => [...avant, ...nouvelles]);
    } finally {
      setCompression("");
      occupe.current = false;
    }
  }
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
    if ((!corps && !photos.length) || envoi || occupe.current) return;
    setEnvoi(true);
    try {
      await envoyer(salon.id, corps, photos);
      setTexte("");
      setPhotos([]);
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
                    {Boolean(m.photos?.length) && <div className="grid gap-2 mb-1">
                      {m.photos?.map((p, index) => p.url ? <button key={p.chemin} type="button" aria-label={`Ouvrir la photo ${index + 1} du message`} onClick={() => setAgrandie(p.url)} className="overflow-hidden rounded-lg focus-visible:outline-3 focus-visible:outline-ring">
                        <img src={p.url} alt={`Photo ${index + 1} envoyée par ${m.auteurNom}`} loading="lazy" width={256} height={192} className="aspect-[4/3] w-64 max-w-full object-contain bg-background/10" />
                      </button> : <p key={p.chemin} className="text-sm">Photo indisponible — rechargez la conversation.</p>)}
                    </div>}
                    {m.corps && <p className="whitespace-pre-wrap text-lg leading-snug wrap-anywhere">{m.corps}</p>}
                    <p className={cn("mt-0.5 text-right text-xs", moi ? "text-primary-foreground/75" : "text-muted-foreground")}>{heureMessage(m.date)}</p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ol>
        <div ref={bas} />
      </div>

      <form onSubmit={(e) => void valider(e)} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-end gap-2 border-t border-border bg-card p-2">
        {(photos.length > 0 || compression) && <div className="col-span-3 flex flex-wrap items-center gap-2">
          {apercus.map((url, i) => <div key={url} className="relative">
            <img src={url} alt={`Photo jointe ${i + 1}`} width={72} height={72} className="size-18 rounded-lg object-cover" />
            <button type="button" aria-label={`Retirer la photo ${i + 1}`} disabled={envoi || Boolean(compression)} onClick={() => setPhotos((avant) => avant.filter((_, index) => i !== index))} className="absolute -top-1 -right-1 flex size-8 items-center justify-center rounded-full bg-card border border-border"><X className="size-5" aria-hidden /></button>
          </div>)}
          {compression && <p role="status" className="text-sm text-muted-foreground">{compression}</p>}
        </div>}
        <input ref={fichier} type="file" accept="image/*" multiple className="hidden" aria-label="Photos à joindre" onChange={(e) => { const selection = Array.from(e.target.files ?? []); e.target.value = ""; void ajouterPhotos(selection); }} />
        <button type="button" aria-label="Ajouter des photos" className="tap tap-outline px-3" disabled={envoi || Boolean(compression) || photos.length >= MAX_PHOTOS_CHAT} onClick={() => fichier.current?.click()}><ImagePlus className="size-6" aria-hidden /></button>
        <label className="sr-only" htmlFor="message-chat">
          Votre message
        </label>
        <textarea
          id="message-chat"
          className="field max-h-40 resize-none"
          rows={1}
          placeholder="Écrire un message…"
          value={texte}
          disabled={envoi}
          maxLength={LONGUEUR_MAX_MESSAGE}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={touche}
        />
        <button type="submit" className="tap tap-action px-3" disabled={envoi || Boolean(compression) || (!texte.trim() && !photos.length)} aria-label="Envoyer">
          <SendHorizontal className="size-7" aria-hidden />
        </button>
      </form>
      <Dialog open={Boolean(agrandie)} onOpenChange={(ouvert) => { if (!ouvert) setAgrandie(null); }}>
        <DialogContent className="max-w-3xl"><DialogTitle>Photo du message</DialogTitle>{agrandie && <img src={agrandie} alt="Photo du message agrandie" width={1280} height={1280} className="max-h-[75dvh] w-full object-contain" />}</DialogContent>
      </Dialog>
    </section>
  );
}
