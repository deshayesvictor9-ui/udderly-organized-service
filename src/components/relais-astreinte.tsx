import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PhoneForwarded, Settings2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { chargerRelais, forcerBasculeRelais, reglerRelais, type EtatRelais, type ResultatRelais } from "@/lib/relais.functions";
import { libelleConfirmation, voyantRelais, webhookValide } from "@/lib/relais-regles";
import { useStore } from "@/lib/store";

const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const VOYANT = { attente: "bg-muted-foreground/40", vert: "bg-success", orange: "bg-warning" } as const;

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
  const voyant = etat.etat === "ok" ? voyantRelais(etat.configure, etat.confirmation) : "attente";
  const message =
    etat.etat === "base-absente"
      ? "Pas encore activé dans la base."
      : !etat.configure
        ? "En attente du téléphone relais — passerelle serveur prête"
        : etat.confirmation
          ? `Renvoi actif vers ${etat.nom || "le technicien d'astreinte"} — ${libelleConfirmation(etat.confirmation)}`
          : "Téléphone relais réglé — aucune confirmation reçue pour l'instant";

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
          {voyant === "orange" && etat.etat === "ok" && etat.confirmation && <span className="block text-sm font-normal text-muted-foreground">Pas de confirmation depuis plus de 2 heures.</span>}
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
      {reglage && <DialogueRelais configure={configure} fermer={() => setReglage(false)} apres={() => void qc.invalidateQueries({ queryKey: cle })} />}
    </section>
  );
}

function DialogueRelais({ configure, fermer, apres }: { configure: boolean; fermer: () => void; apres: () => void }) {
  const regler = useServerFn(reglerRelais);
  const [url, setUrl] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valide = webhookValide(url);

  async function envoyer(valeur: string | null, succes: string) {
    setEnvoi(true);
    try {
      const r: ResultatRelais = await regler({ data: { url: valeur } });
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
    if (valide && !envoi) void envoyer(url.trim(), "Téléphone relais enregistré.");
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
