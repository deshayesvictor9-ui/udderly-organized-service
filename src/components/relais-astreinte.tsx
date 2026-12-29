import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, PhoneCall, PhoneForwarded, RotateCcw, Settings2, UserRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { chargerRelais, forcerBasculeRelais, reglerRelais, transfererAppelsAstreinte, type EtatRelais, type ResultatRelais } from "@/lib/relais.functions";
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
export function CarteTransfert() {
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

  if (!etat?.appels) return null;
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
    <section aria-label="Transfert d'appel" className="panel flex flex-col gap-2 border-2 border-primary p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <PhoneCall className="size-5 shrink-0" aria-hidden />
          Transfert d'appel
        </h2>
        <span role="status" className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
          <span aria-hidden className={"size-2.5 shrink-0 rounded-full " + VOYANT[voyant]} />
          <span className="min-w-0 break-words">{badge}</span>
        </span>
      </div>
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

/**
 * Carte « Relais téléphonique d'astreinte » du sous-onglet Astreintes : état du renvoi d'appels assuré par le
 * téléphone relais, bascule forcée, et réglage de son adresse (administrateurs).
 */
export function CarteRelais() {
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
    <section aria-label="Relais téléphonique d'astreinte" className={"panel flex flex-col gap-2 p-3 " + (configure ? "" : "bg-muted/50")}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <PhoneForwarded className="size-5 shrink-0" aria-hidden />
        Relais téléphonique d'astreinte
      </h2>
      <p role="status" className={"grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 " + (configure ? "font-semibold" : "text-muted-foreground")}>
        <span aria-hidden className={"mt-1.5 size-3 rounded-full " + VOYANT[voyant]} />
        <span className="break-words">
          {message}
          {voyant === "orange" && etat.etat === "ok" && etat.confirmation && <span className="block text-sm font-normal text-muted-foreground">Numéro différent du technicien attendu, ou confirmation trop ancienne.</span>}
        </span>
      </p>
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
      {reglage && <DialogueRelais releve={etat.etat === "ok" ? etat.releve : "08:00"} connexion={etat.etat === "ok" ? etat.connexionRelais : null} configure={configure} fermer={() => setReglage(false)} apres={() => void qc.invalidateQueries({ queryKey: cle })} />}
    </section>
  );
}

function DialogueRelais({ configure, fermer, apres, releve, connexion }: { configure: boolean; fermer: () => void; apres: () => void; releve: string; connexion: { token: string; concessionId: string } | null }) {
  const regler = useServerFn(reglerRelais);
  const [url, setUrl] = useState("");
  const [heure, setHeure] = useState(releve);
  const [envoi, setEnvoi] = useState(false);
  const valide = webhookValide(url) || (configure && !url.trim());

  async function envoyer(valeur: string | null | undefined, succes: string) {
    setEnvoi(true);
    try {
      const r: ResultatRelais = await regler({ data: { ...(valeur !== undefined ? { url: valeur } : {}), releve: heure } });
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
    if (valide && !envoi) void envoyer(url.trim() || undefined, url.trim() ? "Téléphone relais enregistré." : "Heure de relève enregistrée.");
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
