// Messagerie dans le navigateur : fils, non lus (par appareil), signal temps réel et notifications.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { chargerChat, envoyerMessage, listerMessages, marquerInviteNotifications, ouvrirContactSupport, ouvrirDirect as ouvrirDirectServeur, preparerEnvoiPhoto, type EtatChat, type ResultatFil } from "./chat.functions";
import { BUCKET_CHAT_PHOTOS, erreurPhotoChat, MAX_PHOTOS_CHAT, TYPES_PHOTOS_CHAT } from "./chat-photos";
import { useStore } from "./store";
import { usePreferences } from "./preferences";
import { iphoneHorsEcranAccueil, useAppareilPush } from "./push";
import { preparerSon, sonnerMessage } from "./son";
import type { ResultatPush } from "./push.functions";
import { AIDE_IPHONE, alerteDansAppli, etatPush, filDuLien, type EtatPush } from "./push-regles";
import { doitProposerNotifications, lireLusChat, relanceTechnicien, type MessageChat, type RelanceNotifications, type SalonChat } from "./traite";

/** Nom imposé de la marque « invitation déjà vue » sur l'appareil. */
const CLE_INVITE = "lf_notif_prompt_done";
/** Relance des techniciens déjà répondue sur cet appareil ; changer la date en relance une nouvelle. */
const cleRelance = (userId: string) => `lf_notif_relance_tech_2026-12-30:${userId}`;
const cleLus = (userId: string) => `laitsfix:chat-lus:${userId}`;

export type EtatNotifications = "indisponible" | "default" | "granted" | "denied";

type Valeur = {
  userId: string;
  /** false tant que la base refuse l'accès aux tables de chat. */
  disponible: boolean;
  charge: boolean;
  salons: SalonChat[];
  totalNonLus: number;
  /** Fil affiché à l'écran : ses messages ne déclenchent pas de notification. */
  definirFilActif: (salonId: string | null) => void;
  marquerLu: (salonId: string, date: string) => void;
  envoyer: (salonId: string, corps: string, photos?: Blob[]) => Promise<void>;
  /** Renvoie l'identifiant du fil privé avec ce membre. */
  ouvrirDirect: (membreId: string) => Promise<string>;
  ouvrirSupport: () => Promise<string>;
  notifications: EtatNotifications;
  inviteVisible: boolean;
  /** Relance d'un technicien non activé, sinon null. */
  relance: RelanceNotifications | null;
  /** Ferme la relance ; `repondue` : ne plus la proposer sur cet appareil. */
  clorreRelance: (repondue: boolean) => void;
  /** Demande l'autorisation au navigateur ; l'invitation est close quelle que soit la réponse. */
  activerNotifications: () => Promise<EtatNotifications>;
  refuserNotifications: () => void;
  /** État réel des notifications push sur cet appareil. */
  push: EtatPush;
  /** Demande la permission si besoin, puis (ré)inscrit cet appareil avec un abonnement neuf. */
  activerAppareil: () => Promise<ResultatPush>;
  /** Vraie notification push vers cet appareil, affichée 5 secondes après l'appui. */
  testerPush: () => Promise<ResultatPush>;
};

const Contexte = createContext<Valeur | null>(null);

function lireLus(userId: string): Record<string, string> {
  try {
    return lireLusChat(window.localStorage.getItem(cleLus(userId)));
  } catch {
    return {};
  }
}

const cleFil = (userId: string, salonId: string) => ["chat-messages", userId, salonId] as const;

/** Monté sous le StoreProvider, sur les pages connectées (rendues dans le navigateur). */
export function ChatProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const charger = useServerFn(chargerChat);
  const envoyerServeur = useServerFn(envoyerMessage);
  const preparerEnvoi = useServerFn(preparerEnvoiPhoto);
  const ouvrirServeur = useServerFn(ouvrirDirectServeur);
  const ouvrirSupportServeur = useServerFn(ouvrirContactSupport);
  const marquerInvite = useServerFn(marquerInviteNotifications);
  const cle = useMemo(() => ["chat", userId, profil.concessionId] as const, [userId, profil.concessionId]);
  // Le signal temps réel rafraîchit la liste ; la relecture périodique rattrape un signal manqué (réseau coupé).
  const chat = useQuery({ queryKey: cle, queryFn: () => charger({ data: { lus: lireLus(userId) } }), refetchInterval: 5 * 60_000 });
  const filActif = useRef<string | null>(null);
  const [notifications, setNotifications] = useState<EtatNotifications>("indisponible");
  const [inviteVisible, setInviteVisible] = useState(false);
  const { preferences } = usePreferences();
  const appareil = useAppareilPush(userId, preferences.notifications);
  const { inscrire } = appareil;
  const push = etatPush({ supporte: notifications !== "indisponible" && typeof window !== "undefined" && "PushManager" in window, permission: notifications === "indisponible" ? null : notifications, inscrit: appareil.inscrit, coupe: !preferences.notifications });
  // Lus au moment où un message arrive, sans relancer l'écoute temps réel.
  const reglages = useRef({ son: preferences.sonMessages, pushActif: push === "actives" });
  reglages.current = { son: preferences.sonMessages, pushActif: push === "actives" };

  // Le navigateur n'autorise le son qu'après un premier appui sur l'écran.
  useEffect(() => {
    window.addEventListener("pointerdown", preparerSon, { once: true });
    return () => window.removeEventListener("pointerdown", preparerSon);
  }, []);

  useEffect(() => {
    if (typeof Notification === "undefined") return;
    setNotifications(Notification.permission);
    let fait = false;
    try {
      fait = window.localStorage.getItem(CLE_INVITE) === "true";
    } catch {
      // Stockage indisponible : la marque du compte fait foi.
    }
    setInviteVisible(doitProposerNotifications(Notification.permission, fait, profil.inviteNotificationsVue));
  }, [profil.inviteNotificationsVue]);

  // Décidée à l'ouverture de l'application : couper les notifications ensuite dans Paramètres ne fait rien surgir.
  const [relance, setRelance] = useState<RelanceNotifications | null>(null);
  const coupeesALOuverture = useRef(!preferences.notifications);
  useEffect(() => {
    let faite = false;
    try {
      faite = window.localStorage.getItem(cleRelance(userId)) === "true";
    } catch {
      // Sans stockage, la relance revient à la prochaine ouverture.
    }
    const permission = typeof Notification === "undefined" ? null : Notification.permission;
    setRelance(relanceTechnicien({ role: profil.role, permission, coupe: coupeesALOuverture.current, iphoneHorsEcran: iphoneHorsEcranAccueil(), faite }));
  }, [userId, profil.role]);

  const clorreRelance = useCallback(
    (repondue: boolean) => {
      setRelance(null);
      if (!repondue) return;
      try {
        window.localStorage.setItem(cleRelance(userId), "true");
      } catch {
        // Sans stockage, la relance reviendra.
      }
    },
    [userId],
  );

  const cloreInvite = useCallback(() => {
    try {
      window.localStorage.setItem(CLE_INVITE, "true");
    } catch {
      // La marque du compte suffira.
    }
    setInviteVisible(false);
    void marquerInvite().catch(() => undefined);
  }, [marquerInvite]);

  const activerNotifications = useCallback(async (): Promise<EtatNotifications> => {
    let reponse: EtatNotifications = "indisponible";
    if (typeof Notification !== "undefined") {
      reponse = Notification.permission;
      try {
        reponse = await Notification.requestPermission();
      } catch {
        // Le navigateur refuse la demande (aperçu intégré, réglage d'entreprise) : on garde l'état actuel.
      }
    }
    setNotifications(reponse);
    cloreInvite();
    // Autorisation accordée : l'appareil est inscrit tout de suite pour recevoir les messages application fermée.
    if (reponse === "granted") void inscrire(false);
    return reponse;
  }, [cloreInvite, inscrire]);

  const activerAppareil = useCallback(async (): Promise<ResultatPush> => {
    if (typeof Notification === "undefined") return { ok: false, erreur: /iPhone|iPad|iPod/.test(navigator.userAgent) ? AIDE_IPHONE : "Ce navigateur ne propose pas les notifications." };
    let reponse: NotificationPermission = Notification.permission;
    if (reponse === "default") {
      try {
        reponse = await Notification.requestPermission();
      } catch {
        // Demande refusée par le navigateur : l'état actuel fait foi.
      }
      cloreInvite();
    }
    setNotifications(reponse);
    if (reponse === "denied") return { ok: false, erreur: "Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur ou du téléphone, puis réessayez." };
    if (reponse !== "granted") return { ok: false, erreur: "Les notifications n'ont pas été autorisées." };
    return inscrire(true);
  }, [cloreInvite, inscrire]);

  const definirFilActif = useCallback((salonId: string | null) => {
    filActif.current = salonId;
  }, []);

  const marquerLu = useCallback(
    (salonId: string, date: string) => {
      const lus = lireLus(userId);
      const deja = lus[salonId];
      if (!deja || Date.parse(deja) < Date.parse(date)) {
        try {
          window.localStorage.setItem(cleLus(userId), JSON.stringify({ ...lus, [salonId]: date }));
        } catch {
          // Sans stockage, la pastille reviendra au prochain chargement.
        }
      }
      qc.setQueryData<EtatChat>(cle, (avant) => (avant?.disponible ? { ...avant, salons: avant.salons.map((s) => (s.id === salonId ? { ...s, nonLus: 0 } : s)) } : avant));
    },
    [qc, cle, userId],
  );

  const ouvrirFil = useCallback((salonId: string) => void navigate({ to: "/messages", search: { fil: salonId } }), [navigate]);

  // Un message vient d'arriver dans ce fil : on relit la liste, puis on notifie si ce fil n'est pas à l'écran.
  const arrivee = useCallback(
    async (salonId: string) => {
      const dernierAvant = (etat: EtatChat | undefined) => (etat?.disponible ? etat.salons.find((s) => s.id === salonId) : undefined);
      const avant = dernierAvant(qc.getQueryData<EtatChat>(cle))?.dernier?.date;
      await Promise.all([qc.refetchQueries({ queryKey: cle }), qc.invalidateQueries({ queryKey: cleFil(userId, salonId) })]);
      const salon = dernierAvant(qc.getQueryData<EtatChat>(cle));
      const dernier = salon?.dernier;
      if (!salon || !dernier || dernier.date === avant) return;
      // Application à l'écran : elle sonne et vibre elle-même ; la vraie notification (muette dans ce cas) vient du serveur.
      const alerte = alerteDansAppli({ auteurId: dernier.auteurId, moi: userId, salonId, filOuvert: filActif.current, pageVisible: document.visibilityState === "visible", ...reglages.current });
      if (alerte.son) sonnerMessage();
      // Le bandeau ne remplace la notification que sur un appareil qui n'en reçoit pas.
      if (!alerte.bandeau) return;
      const titre = salon.type === "direct" ? dernier.auteurNom : `${salon.titre} · ${dernier.auteurNom}`;
      toast(titre, { description: dernier.corps, action: { label: "Ouvrir", onClick: () => ouvrirFil(salonId) } });
    },
    [qc, cle, userId, ouvrirFil],
  );
  const arriveeRef = useRef(arrivee);
  arriveeRef.current = arrivee;

  // Clic sur une notification alors que l'application est déjà ouverte : on va au fil sans recharger la page.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const ecoute = (evenement: MessageEvent) => {
      const d: unknown = evenement.data;
      if (typeof d !== "object" || d === null) return;
      const charge = d as Record<string, unknown>;
      if (charge["type"] !== "laits-track:ouvrir" || typeof charge["url"] !== "string") return;
      const fil = filDuLien(charge["url"]);
      void navigate({ to: "/messages", search: fil ? { fil } : {} });
    };
    navigator.serviceWorker.addEventListener("message", ecoute);
    return () => navigator.serviceWorker.removeEventListener("message", ecoute);
  }, [navigate]);

  const canal = chat.data?.disponible ? chat.data.canal : "";
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "message" }, (evenement: { payload?: unknown }) => {
        const charge = evenement.payload;
        const salonId = typeof charge === "object" && charge !== null ? (charge as Record<string, unknown>)["salonId"] : null;
        if (typeof salonId === "string") void arriveeRef.current(salonId);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal]);

  const envoyer = useCallback(
    async (salonId: string, corps: string, photos: Blob[] = []) => {
      if (photos.length > MAX_PHOTOS_CHAT) throw new Error("3 photos maximum par message.");
      const chemins: string[] = [];
      for (const photo of photos) {
        const erreur = erreurPhotoChat(photo);
        if (erreur) throw new Error(erreur);
        const type = TYPES_PHOTOS_CHAT.find((t) => t === photo.type)!;
        const autorisation = await preparerEnvoi({ data: { salonId, type } });
        if (!autorisation.ok) throw new Error(autorisation.erreur);
        const transfert = await supabase.storage.from(BUCKET_CHAT_PHOTOS).uploadToSignedUrl(autorisation.chemin, autorisation.token, photo, { contentType: type });
        if (transfert.error) throw new Error("La photo n'a pas pu être envoyée. Votre sélection est conservée, réessayez.");
        chemins.push(autorisation.chemin);
      }
      const r = await envoyerServeur({ data: { salonId, corps, photos: chemins } });
      if (!r.ok) throw new Error(r.erreur);
      qc.setQueryData<ResultatFil>(cleFil(userId, salonId), (avant) => (avant?.ok && !avant.messages.some((m) => m.id === r.message.id) ? { ok: true, messages: [...avant.messages, r.message] } : avant));
      marquerLu(salonId, r.message.date);
      void qc.invalidateQueries({ queryKey: cle });
    },
    [envoyerServeur, preparerEnvoi, qc, cle, userId, marquerLu],
  );

  const ouvrirDirect = useCallback(
    async (membreId: string) => {
      const r = await ouvrirServeur({ data: { membreId } });
      if (!r.ok) throw new Error(r.erreur);
      await qc.invalidateQueries({ queryKey: cle });
      return r.salonId;
    },
    [ouvrirServeur, qc, cle],
  );

  const ouvrirSupport = useCallback(async () => {
    const r = await ouvrirSupportServeur();
    if (!r.ok) throw new Error(r.erreur);
    await qc.invalidateQueries({ queryKey: cle });
    return r.salonId;
  }, [ouvrirSupportServeur, qc, cle]);

  const salons = chat.data?.disponible ? chat.data.salons : undefined;
  const valeur = useMemo<Valeur>(
    () => ({
      userId,
      disponible: chat.data?.disponible === true,
      charge: chat.isSuccess || chat.isError,
      salons: salons ?? [],
      totalNonLus: (salons ?? []).reduce((total, s) => total + s.nonLus, 0),
      definirFilActif,
      marquerLu,
      envoyer,
      ouvrirDirect,
      ouvrirSupport,
      notifications,
      inviteVisible,
      relance: push === "actives" ? null : relance,
      clorreRelance,
      activerNotifications,
      refuserNotifications: cloreInvite,
      push,
      activerAppareil,
      testerPush: appareil.tester,
    }),
    [userId, chat.data?.disponible, chat.isSuccess, chat.isError, salons, definirFilActif, marquerLu, envoyer, ouvrirDirect, ouvrirSupport, notifications, inviteVisible, relance, clorreRelance, activerNotifications, cloreInvite, push, activerAppareil, appareil.tester],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useChat(): Valeur {
  const valeur = useContext(Contexte);
  if (!valeur) throw new Error("useChat doit être utilisé sous ChatProvider");
  return valeur;
}

/** Messages d'un fil ouvert à l'écran : marqué comme lu à chaque nouveau message affiché. */
export function useFil(salonId: string | null): { messages: MessageChat[]; charge: boolean; erreur: string | null } {
  const { userId, definirFilActif, marquerLu } = useChat();
  const lister = useServerFn(listerMessages);
  const fil = useQuery({
    queryKey: cleFil(userId, salonId ?? ""),
    queryFn: () => lister({ data: { salonId: salonId ?? "" } }),
    enabled: Boolean(salonId),
    refetchInterval: 30 * 60_000,
  });

  useEffect(() => {
    definirFilActif(salonId);
    return () => definirFilActif(null);
  }, [salonId, definirFilActif]);

  const messages = fil.data?.ok ? fil.data.messages : undefined;
  const derniere = messages?.[messages.length - 1]?.date;
  useEffect(() => {
    if (!salonId || !derniere) return;
    const lire = () => {
      if (document.visibilityState === "visible") marquerLu(salonId, derniere);
    };
    lire();
    document.addEventListener("visibilitychange", lire);
    return () => document.removeEventListener("visibilitychange", lire);
  }, [salonId, derniere, marquerLu]);

  return {
    messages: messages ?? [],
    charge: !salonId || fil.isSuccess || fil.isError,
    erreur: fil.isError ? "La conversation n'a pas pu être chargée. Vérifiez le réseau." : fil.data && !fil.data.ok ? fil.data.erreur : null,
  };
}
