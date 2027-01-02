import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, TriangleAlert, Check, PhoneCall, PhoneForwarded, RotateCcw, Settings2, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { chargerJournalRelais, chargerRelais, forcerBasculeRelais, reglerRelais, testerRelaisAstreinte, transfererAppelsAstreinte, type EtatRelais, type ResultatRelais, type ResultatTestRelais } from "@/lib/relais.functions";
import { type DureeTransfert, libelleConfirmation, nomRelais, telephoneLisible, voyantRelais, webhookValide } from "@/lib/relais-regles";
import { useStore } from "@/lib/store";

const finLisible = (fin: string) => { const [date, heure] = fin.split(" "); return `${date?.split("-").reverse().join("/")} à ${heure} (heure de Paris)`; };
const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const VOYANT = { attente: "bg-muted-foreground/40", vert: "bg-success", orange: "bg-warning" } as const;

type RelaisOk = Extract<EtatRelais, { etat: "ok" }>;

/**
 * Carte « Transfert d'appel », tout en haut d'Astreintes : qui reçoit les appels maintenant, et changement en un clic
 * (moi-même, un autre technicien, ou retour au planning). Le choix vaut pour la journée et prime sur le planning.
 */
export function CarteTransfert({ titre = "Transfert d'appel", entete, secours = null }: { titre?: string; /** Affiché sous le titre (équipe de la semaine). */ entete?: ReactNode; /** Affiché à la place tant que le relais n'est pas lu. */ secours?: ReactNode }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerRelais);
  const transferer = useServerFn(transfererAppelsAstreinte);
  const cle = ["agenda", profil.id, profil.concessionId, "relais"];
  const lecture = useQuery({ queryKey: cle, queryFn: () => charger(), staleTime: 30_000, refetchInterval: 5 * 60_000 });
  const [choix, setChoix] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const recu: EtatRelais | undefined = lecture.data;
  const etat = recu && recu.etat === "ok" ? recu : null;

  // Un collègue vient de changer le transfert : la carte se met à jour sans recharger la page.
  const canal = etat?.canal ?? "";
  const cleTexte = cle.join("|");
  useEffect(() => {
    if (!canal) return;
    const abonnement = supabase
      .channel(canal)
      .on("broadcast", { event: "transfert" }, () => void qc.invalidateQueries({ queryKey: cleTexte.split("|") }))
      .subscribe();
    return () => {
      void supabase.removeChannel(abonnement);
    };
  }, [canal, qc, cleTexte]);

  if (!etat?.appels) return secours;
  const { appels } = etat;
  const modifiable = etat.ecriture && etat.transfertPossible;
  const voyant = voyantRelais(etat.configure, etat.confirmation, new Date(), etat.numero, etat.appels?.personne?.telephone);
  const badge = !etat.configure
    ? "Mode manuel — relais mobile en attente"
    : voyant === "vert"
      ? `Relais synchronisé — ${libelleConfirmation(etat.confirmation)}`
      : etat.confirmation
        ? `Alerte : dernier renvoi confirmé vers ${etat.nom || "numéro inconnu"} ${telephoneLisible(etat.numero)} (${libelleConfirmation(etat.confirmation)})`
        : "Relais réglé — en attente de confirmation";

  async function choisir(userId: string | null, nom: string, duree: DureeTransfert) {
    if (envoi) return;
    setEnvoi(true);
    // L'écran change tout de suite ; la relecture qui suit rétablit toujours ce que contient la base.
    await qc.cancelQueries({ queryKey: cle });
    const avant = qc.getQueryData<EtatRelais>(cle);
    if (userId)
      qc.setQueryData<EtatRelais>(cle, (e) => (e?.etat === "ok" && e.appels ? { ...e, appels: { ...e.appels, manuel: true, personne: { id: userId, nom, court: nomRelais(nom), telephone: "" } } } : e));
    setChoix(false);
    try {
      const r = await transferer({ data: { userId, duree } });
      if (!r.ok) {
        qc.setQueryData(cle, avant);
        toast.error(r.erreur, { id: "transfert" });
      } else toast.success(userId ? `Appels transférés à ${nomRelais(nom)}.` : "Retour au planning automatique.", { id: "transfert" });
    } catch {
      qc.setQueryData(cle, avant);
      toast.error(ECHEC, { id: "transfert" });
    } finally {
      setEnvoi(false);
      void qc.invalidateQueries({ queryKey: cle });
    }
  }

  return (
    <section aria-label={titre} className="panel flex flex-col gap-2 border-2 border-primary p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <PhoneCall className="size-5 shrink-0" aria-hidden />
          {titre}
        </h2>
        <span role="status" className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
          <span aria-hidden className={"size-2.5 shrink-0 rounded-full " + VOYANT[voyant]} />
          <span className="min-w-0 break-words">{badge}</span>
        </span>
      </div>
      {entete}
      <button
        type="button"
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border-2 border-border bg-background p-3 text-left hover:border-primary hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:cursor-default disabled:hover:border-border disabled:hover:bg-background"
        disabled={!modifiable || envoi}
        onClick={() => setChoix(true)}
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-muted-foreground">{voyant === "vert" ? "Appels confirmés sur :" : "Renvoi demandé vers :"}</span>
          <span className="block truncate font-display text-3xl font-bold leading-tight text-primary-text">{appels.personne ? appels.personne.court : "À définir"}</span>
          <span className="block text-base">
            {appels.personne ? (appels.personne.telephone ? telephoneLisible(appels.personne.telephone) : "Numéro non renseigné") : "Personne n'est désigné pour aujourd'hui."}
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{appels.manuel ? `Transfert manuel${appels.prevu ? ` · planning : ${appels.prevu}` : ""}` : "D'après le planning d'astreinte"}</span>
        </span>
        {modifiable && <span className="tap-sm tap-primary">{envoi ? "Envoi…" : "Changer"}</span>}
      </button>
      {appels.manuel && appels.fin && <p className="font-semibold">Fin du transfert : {finLisible(appels.fin)}</p>}
      {etat.ecriture && !etat.transfertPossible && <p className="text-sm text-muted-foreground">Le changement en un clic n'est pas encore activé dans la base.</p>}
      {choix && <DialogueTransfert etat={etat} envoi={envoi} fermer={() => setChoix(false)} choisir={(id, nom, duree) => void choisir(id, nom, duree)} />}
    </section>
  );
}

function DialogueTransfert({ etat, envoi, fermer, choisir }: { etat: RelaisOk; envoi: boolean; fermer: () => void; choisir: (userId: string | null, nom: string, duree: DureeTransfert) => void }) {
  const [duree, setDuree] = useState<DureeTransfert>("prochaine");
  const appels = etat.appels;
  if (!appels) return null;
  const actuel = appels.personne?.id ?? null;
  const moi = appels.membres.find((m) => m.id === etat.moi);
  const autres = appels.membres.filter((m) => m.id !== etat.moi);
  const LIGNE = "tap w-full justify-start gap-3 px-4 text-left ";
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Qui prend les appels ?</DialogTitle>
          <DialogDescription>Choisissez la fin du transfert, puis le technicien qui reçoit les appels.</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2" disabled={envoi}>
          <legend className="font-semibold">Fin du transfert</legend>
          {(["prochaine", "demain"] as const).map(d => <label key={d} className="flex min-h-14 items-center gap-3"><input type="radio" name="fin-transfert" checked={duree === d} onChange={() => setDuree(d)} /><span>{d === "prochaine" ? "Jusqu'à la prochaine relève" : "Jusqu'à la relève de demain"}{appels.fins && <span className="block text-sm">{finLisible(appels.fins[d])}</span>}</span></label>)}
        </fieldset>
        <div className="flex flex-col gap-2">
          {moi && (
            <button type="button" className={LIGNE + "tap-primary"} disabled={envoi || moi.telephone === ""} onClick={() => choisir(moi.id, moi.nom, duree)}>
              <PhoneCall className="size-6 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">{moi.telephone === "" ? "Votre numéro est manquant : renseignez-le dans Équipe" : actuel === moi.id ? "Vous avez déjà les appels" : "Prendre les appels moi-même"}</span>
            </button>
          )}
          {autres.map((m) => (
            <button key={m.id} type="button" className={LIGNE + "tap-outline"} disabled={envoi || m.telephone === ""} onClick={() => choisir(m.id, m.nom, duree)}>
              {actuel === m.id ? <Check className="size-6 shrink-0" aria-hidden /> : <UserRound className="size-6 shrink-0" aria-hidden />}
              <span className="min-w-0 truncate">{m.nom}{m.telephone === "" && <span className="block text-sm">Numéro manquant — renseignez-le dans Équipe</span>}</span>
              {actuel === m.id && <span className="ml-auto shrink-0 text-sm font-normal">a les appels</span>}
            </button>
          ))}
          {appels.membres.length === 0 && <p className="text-muted-foreground">Aucun technicien dans l'équipe.</p>}
          {appels.manuel && (
            <button type="button" className={LIGNE + "tap-outline"} disabled={envoi} onClick={() => choisir(null, "", duree)}>
              <RotateCcw className="size-6 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">Revenir au planning auto{appels.prevu ? ` (${appels.prevu})` : ""}</span>
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Le relais a une alerte en cours : signalée sur la section repliée. */
export function useAlerteRelais(): boolean {
  const { profil } = useStore();
  const charger = useServerFn(chargerRelais);
  const lecture = useQuery({ queryKey: ["agenda", profil.id, profil.concessionId, "relais"], queryFn: () => charger(), staleTime: 30_000, refetchInterval: 5 * 60_000 });
  const etat: EtatRelais | undefined = lecture.data;
  return etat?.etat === "ok" && Boolean(etat.alerte);
}

/**
 * Carte « Relais téléphonique d'astreinte » du sous-onglet Astreinte : état du renvoi d'appels assuré par le
 * téléphone relais, bascule forcée, et réglage de son adresse (administrateurs).
 */
export function CarteRelais({ integree = false }: { /** Dans une section déjà titrée : sans cadre ni titre visible. */ integree?: boolean }) {
  const { profil } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerRelais);
  const forcer = useServerFn(forcerBasculeRelais);
  // Sous la clé de l'agenda : chaque changement du planning relit aussi l'état du relais.
  const cle = ["agenda", profil.id, profil.concessionId, "relais"];
  const lecture = useQuery({ queryKey: cle, queryFn: () => charger(), staleTime: 30_000, refetchInterval: 5 * 60_000 });
  const [reglage, setReglage] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const etat: EtatRelais | undefined = lecture.data;

  async function basculer() {
    setEnvoi(true);
    try {
      const r = await forcer();
      if (r.ok) toast.success("Bascule demandée au téléphone relais.", { id: "relais" });
      else toast.error(r.erreur, { id: "relais" });
    } catch {
      toast.error(ECHEC, { id: "relais" });
    } finally {
      setEnvoi(false);
      void qc.invalidateQueries({ queryKey: cle });
    }
  }

  if (!etat || etat.etat === "indisponible") return null;
  const alerte = etat.etat === "ok" ? etat.alerte : null;
  const configure = etat.etat === "ok" && etat.configure;
  const voyant = etat.etat === "ok" ? voyantRelais(etat.configure, etat.confirmation, new Date(), etat.numero, etat.appels?.personne?.telephone) : "attente";
  const message =
    etat.etat === "base-absente"
      ? "Pas encore activé dans la base."
      : !etat.configure
        ? "En attente du téléphone relais — passerelle serveur prête"
        : voyant === "vert"
          ? `Renvoi actif vers ${etat.nom || "le technicien d'astreinte"} — ${libelleConfirmation(etat.confirmation)}`
          : `Alerte : renvoi attendu vers ${etat.appels?.personne?.court || "non défini"}. Dernier renvoi confirmé : ${etat.nom || "inconnu"} ${telephoneLisible(etat.numero)} — ${libelleConfirmation(etat.confirmation)}`;

  return (
    <section aria-label="Relais téléphonique d'astreinte" className={"flex flex-col gap-2 " + (integree ? "" : "panel p-3 " + (configure ? "" : "bg-muted/50"))}>
      <h2 className={integree ? "sr-only" : "flex items-center gap-2 text-lg font-bold"}>
        <PhoneForwarded className="size-5 shrink-0" aria-hidden />
        Relais téléphonique d'astreinte
      </h2>
      {alerte && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-destructive bg-destructive/10 p-3 font-bold text-destructive-text">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="min-w-0">{alerte.message}</span>
        </p>
      )}
      <p role="status" className={"grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 " + (configure ? "font-semibold" : "text-muted-foreground")}>
        <span aria-hidden className={"mt-1.5 size-3 rounded-full " + VOYANT[voyant]} />
        <span className="break-words">
          {message}
          {voyant === "orange" && etat.etat === "ok" && etat.confirmation && <span className="block text-sm font-normal text-muted-foreground">Numéro différent du technicien attendu, ou confirmation trop ancienne.</span>}
        </span>
      </p>
      {configure && <TestRelais apres={() => void qc.invalidateQueries({ queryKey: cle })} />}
      {etat.etat === "ok" && (configure ? etat.ecriture : etat.admin) && (
        <div className="flex flex-wrap gap-2">
          {configure && (
            <button type="button" className="tap-sm tap-primary" disabled={envoi} onClick={() => void basculer()}>
              <PhoneForwarded className="size-4" aria-hidden />
              {envoi ? "Appel du relais…" : "Forcer la bascule maintenant"}
            </button>
          )}
          {etat.admin && (
            <button type="button" className="tap-sm tap-outline" onClick={() => setReglage(true)}>
              <Settings2 className="size-4" aria-hidden />
              {configure ? "Modifier le téléphone relais" : "Régler le téléphone relais"}
            </button>
          )}
        </div>
      )}
      {reglage && <DialogueRelais delaiAlerte={etat.etat === "ok" ? etat.delaiAlerte : undefined} releve={etat.etat === "ok" ? etat.releve : "08:00"} connexion={etat.etat === "ok" ? etat.connexionRelais : null} configure={configure} fermer={() => setReglage(false)} apres={() => void qc.invalidateQueries({ queryKey: cle })} />}
    </section>
  );
}

const quandLisible = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais");

/** « Tester le relais » : vers quel numéro les appels sont renvoyés maintenant, et depuis quand. */
function TestRelais({ apres }: { apres: () => void }) {
  const tester = useServerFn(testerRelaisAstreinte);
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState<Extract<ResultatTestRelais, { ok: true }> | null>(null);
  async function lancer() {
    setEnvoi(true);
    setResultat(null);
    try {
      const r = await tester();
      if (r.ok) setResultat(r);
      else toast.error(r.erreur, { id: "relais" });
    } catch {
      toast.error(ECHEC, { id: "relais" });
    } finally {
      setEnvoi(false);
      apres();
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="tap tap-outline min-h-12 w-full" disabled={envoi} onClick={() => void lancer()}>
        <Activity className="size-5 shrink-0" aria-hidden />
        {envoi ? "Test en cours…" : "Tester le relais"}
      </button>
      {resultat && (
        <div role="status" className={"rounded-lg border-2 p-3 " + (resultat.coherent && !resultat.alerte ? "border-success" : "border-warning bg-warning-soft text-warning-soft-foreground")}>
          <p className="font-bold">
            {resultat.appel === "echec"
              ? "Le téléphone relais n'a pas répondu à l'appel."
              : resultat.appel === "non-lance"
                ? "État connu (consultation : le téléphone n'est pas appelé)."
                : resultat.repondu
                  ? "Le téléphone relais a répondu."
                  : "Appel envoyé, pas encore de confirmation du téléphone."}
          </p>
          <p className="mt-1 text-lg">
            Appels renvoyés vers{" "}
            <strong>{resultat.confirme.numero ? `${resultat.confirme.nom || "numéro"} ${telephoneLisible(resultat.confirme.numero)}` : "aucun numéro confirmé"}</strong>
            {resultat.confirme.numero ? ` depuis ${quandLisible(resultat.confirme.depuis)}` : ""}.
          </p>
          <p>
            Attendu : {resultat.attendu.telephone ? `${resultat.attendu.nom} ${telephoneLisible(resultat.attendu.telephone)}` : "personne avec un numéro"} —{" "}
            <strong>{resultat.coherent ? "cohérent" : "différent"}</strong>
          </p>
          <p className="text-sm">Dernière confirmation : {quandLisible(resultat.confirme.derniere)} · dernier signe de vie : {quandLisible(resultat.dernierContact)}</p>
        </div>
      )}
    </div>
  );
}

/** Les 10 derniers appels reçus du téléphone relais. */
function JournalRelais() {
  const { profil } = useStore();
  const charger = useServerFn(chargerJournalRelais);
  const q = useQuery({ queryKey: ["agenda", profil.id, profil.concessionId, "relais-journal"], queryFn: () => charger() });
  return (
    <section aria-label="Journal du relais" className="rounded-xl border p-3">
      <h3 className="font-bold">10 derniers appels du relais</h3>
      {q.isPending && <p role="status" className="text-sm text-muted-foreground">Chargement…</p>}
      {(q.isError || q.data?.ok === false) && <p role="alert" className="text-sm">Journal non chargé.</p>}
      {q.data?.ok && !q.data.actif && <p className="text-sm text-muted-foreground">Le journal n'est pas encore activé dans la base (script « six-ameliorations »).</p>}
      {q.data?.ok && q.data.actif && q.data.lignes.length === 0 && <p className="text-sm text-muted-foreground">Aucun appel reçu pour l'instant.</p>}
      {q.data?.ok && q.data.lignes.length > 0 && (
        <ul className="mt-1 flex flex-col divide-y divide-border text-sm">
          {q.data.lignes.map((l, n) => (
            <li key={n} className="py-1.5">
              <span className="font-semibold">{quandLisible(l.recuLe)}</span> · {l.origine === "confirmation" ? "Confirmation" : "Lecture du numéro"} ·{" "}
              <span className={l.statut === 200 ? "" : "font-bold text-destructive-text"}>HTTP {l.statut}</span>
              <span className="block">
                {l.origine === "confirmation" ? (
                  <>
                    Numéro confirmé : {l.telephone ? telephoneLisible(l.telephone) : "—"}
                    {l.nom ? ` (${l.nom})` : ""} ·{" "}
                    {l.coherent === null ? "—" : l.coherent ? <span className="font-semibold text-success">conforme au technicien attendu</span> : <span className="font-semibold text-destructive-text">différent de {l.attenduNom || "l'attendu"}</span>}
                  </>
                ) : (
                  <>Numéro transmis : {l.attenduTelephone ? `${l.attenduNom ?? ""} ${telephoneLisible(l.attenduTelephone)}` : "aucun"}</>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DialogueRelais({ configure, fermer, apres, releve, connexion, delaiAlerte }: { configure: boolean; fermer: () => void; apres: () => void; releve: string; connexion: { token: string; concessionId: string } | null; delaiAlerte?: number | undefined }) {
  const regler = useServerFn(reglerRelais);
  const [url, setUrl] = useState("");
  const [heure, setHeure] = useState(releve);
  const [delai, setDelai] = useState(delaiAlerte ?? 60);
  const [envoi, setEnvoi] = useState(false);
  const valide = webhookValide(url) || (configure && !url.trim());

  async function envoyer(valeur: string | null | undefined, succes: string) {
    setEnvoi(true);
    try {
      const r: ResultatRelais = await regler({ data: { ...(valeur !== undefined ? { url: valeur } : {}), releve: heure, ...(delaiAlerte !== undefined && delai !== delaiAlerte ? { delaiAlerte: delai } : {}) } });
      if (!r.ok) return void toast.error(r.erreur, { id: "relais" });
      toast.success(succes, { id: "relais" });
      apres();
      fermer();
    } catch {
      toast.error(ECHEC, { id: "relais" });
    } finally {
      setEnvoi(false);
    }
  }
  function valider(e: FormEvent) {
    e.preventDefault();
    if (valide && !envoi) void envoyer(url.trim() || undefined, url.trim() ? "Téléphone relais enregistré." : "Réglage enregistré.");
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !envoi && fermer()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Téléphone relais</DialogTitle>
          <DialogDescription>
            Collez l'adresse Webhook donnée par MacroDroid sur le téléphone relais. {configure ? "Une adresse est déjà enregistrée : par sécurité elle n'est pas réaffichée, la nouvelle la remplace." : "Elle reste sur le serveur et n'est jamais réaffichée."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 font-semibold">Heure de relève (Paris)<input type="time" className="field" value={heure} required onChange={e => setHeure(e.target.value)} /></label>
          {delaiAlerte !== undefined && (
            <label className="flex flex-col gap-1.5 font-semibold">
              Alerte « Relais non confirmé » après la relève
              <select className="field font-normal" value={delai} onChange={(e) => setDelai(Number(e.target.value))}>
                {[...new Set([60, 120, 180, 240, delaiAlerte])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m % 60 === 0 ? `${m / 60} h` : `${m} min`}
                  </option>
                ))}
              </select>
              <span className="text-sm font-normal text-muted-foreground">Vérification automatique chaque heure ; alerte aussi si le téléphone se tait plus de 3 h.</span>
            </label>
          )}
          <JournalRelais />
          {connexion && <div className="rounded-xl border p-3 text-sm"><p>Remplacez les deux adresses MacroDroid par celles de cette concession :</p>{["astreinte-relais", "astreinte-relais-ack"].map(n => <label key={n} className="mt-2 block">{n}<input className="field text-xs" readOnly value={`https://udderly-organized-service.lovable.app/api/public/${n}?concession_id=${connexion.concessionId}&token=${connexion.token}`} /></label>)}</div>}
          <label className="flex flex-col gap-1.5 font-semibold">
            Adresse Webhook MacroDroid
            <input type="url" inputMode="url" autoComplete="off" className="field font-normal" placeholder="https://trigger.macrodroid.com/…" maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          {url.trim() !== "" && !valide && <p className="text-sm text-destructive-text">L'adresse doit commencer par https://trigger.macrodroid.com/</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="tap tap-outline" disabled={envoi} onClick={fermer}>
              Annuler
            </button>
            <button type="submit" className="tap tap-primary" disabled={!valide || envoi}>
              {envoi ? "Envoi…" : "Enregistrer"}
            </button>
          </div>
          {configure && (
            <button type="button" className="tap tap-outline w-full text-destructive-text" disabled={envoi} onClick={() => void envoyer(null, "Téléphone relais retiré.")}>
              Retirer le téléphone relais
            </button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
