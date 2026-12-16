import { Network, Pencil } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import type { Ferme } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

/** Bloc compact "Infos Réseau & DelPro" de la fiche ferme, modifiable par tous les membres. */
export function ReseauFerme({ ferme }: { ferme: Ferme }) {
  const { enregistrerReseau } = useStore();
  const [ouvert, setOuvert] = useState(false);
  const [planIp, setPlanIp] = useState("");
  const [ipServeur, setIpServeur] = useState("");
  const [version, setVersion] = useState("");
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    setPlanIp(ferme.planIp);
    setIpServeur(ferme.ipServeur);
    setVersion(ferme.versionLogiciel);
  }, [ouvert, ferme]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    setEnCours(true);
    try {
      await enregistrerReseau(ferme.id, { planIp, ipServeur, versionLogiciel: version });
      toast.success("Infos réseau enregistrées");
      setOuvert(false);
    } catch {
      toast.error("Enregistrement impossible. Vérifiez le réseau et réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  const lignes = [
    ["Plan IP", ferme.planIp],
    ["IP SC3 / Serveur", ferme.ipServeur],
    ["Version Baseline / DelPro", ferme.versionLogiciel],
  ] as const;

  return (
    <div className="rounded-xl bg-secondary p-4 text-secondary-foreground">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          <Network className="size-5 shrink-0" aria-hidden />
          Infos Réseau & DelPro
        </h2>
        <button
          type="button"
          onClick={() => setOuvert(true)}
          aria-label="Modifier les infos réseau et DelPro"
          className="flex h-12 shrink-0 items-center gap-2 rounded-lg px-3 font-display text-lg font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring"
        >
          <Pencil className="size-5" aria-hidden />
          Modifier
        </button>
      </div>
      <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-3">
        {lignes.map(([titre, valeur]) => (
          <div key={titre} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-2 sm:block">
            <dt className="text-sm font-semibold text-muted-foreground">{titre}</dt>
            <dd className="break-all font-mono text-lg font-semibold">{valeur || "—"}</dd>
          </div>
        ))}
      </dl>

      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Infos Réseau & DelPro</DialogTitle>
            <DialogDescription className="text-base">{ferme.nom}</DialogDescription>
          </DialogHeader>
          <form onSubmit={valider} className="flex flex-col gap-4">
            <label className={ETIQUETTE}>
              Plan IP
              <input className="field font-mono font-normal" value={planIp} onChange={(e) => setPlanIp(e.target.value)} placeholder="Ex. 192.168.168.x ou 172.27.x.x" maxLength={200} autoComplete="off" autoCapitalize="off" spellCheck={false} />
            </label>
            <label className={ETIQUETTE}>
              IP SC3 / Serveur DelPro
              <input className="field font-mono font-normal" value={ipServeur} onChange={(e) => setIpServeur(e.target.value)} placeholder="Ex. 192.168.168.10" maxLength={200} autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode="decimal" />
            </label>
            <label className={ETIQUETTE}>
              Version Baseline / DelPro
              <input className="field font-normal" value={version} onChange={(e) => setVersion(e.target.value)} maxLength={200} autoComplete="off" />
            </label>
            <button type="submit" className="tap tap-action w-full" disabled={enCours}>
              {enCours ? "Enregistrement…" : "Enregistrer"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
