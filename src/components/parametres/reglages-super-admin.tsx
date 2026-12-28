// Réglages d'une concession réservés au Super-Admin : e-mails aux clients et quota quotidien de l'IA.
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { QUOTA_MAX } from "@/lib/assistant-regles";
import { enregistrerOptionsConcession, type EtatOptions } from "@/lib/options-concession.functions";
import { cleOptions, useOptionsConcession } from "@/lib/options-concession";
import { useStore } from "@/lib/store";

export function ReglagesSuperAdmin() {
  const { profil, concession } = useStore();
  const qc = useQueryClient();
  const options = useOptionsConcession();
  const enregistrer = useServerFn(enregistrerOptionsConcession);
  const recu: EtatOptions | undefined = options.data;
  const lu = recu?.etat === "ok" ? recu : null;
  const [envoiMail, setEnvoiMail] = useState(true);
  const [quota, setQuota] = useState("20");
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    if (!lu) return;
    setEnvoiMail(lu.envoiMail);
    setQuota(String(lu.quotaIa));
  }, [lu?.envoiMail, lu?.quotaIa]); // eslint-disable-line react-hooks/exhaustive-deps

  async function sauver(valeurs: { envoiMail: boolean; quotaIa: number }) {
    setOccupe(true);
    try {
      const r = await enregistrer({ data: valeurs });
      if (r.ok) toast.success("Réglage enregistré");
      else toast.error(r.erreur);
    } catch {
      toast.error("Réglage non enregistré. Vérifiez le réseau.");
    } finally {
      setOccupe(false);
      await qc.invalidateQueries({ queryKey: cleOptions(profil.concessionId) });
    }
  }

  const nombre = Number(quota);
  const quotaValide = quota.trim() !== "" && Number.isInteger(nombre) && nombre >= 0 && nombre <= QUOTA_MAX;

  function valider(e: FormEvent) {
    e.preventDefault();
    if (lu && quotaValide) void sauver({ envoiMail: lu.envoiMail, quotaIa: nombre });
  }

  return (
    <section aria-label="Réglages Super-Admin" className="panel flex flex-col gap-4 border-2 border-primary p-4">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold">
          <ShieldCheck className="size-6 shrink-0 text-primary-text" aria-hidden />
          Réglages Super-Admin
        </h2>
        <p className="text-muted-foreground">Pour la concession « {concession.nom} » uniquement.</p>
      </div>
      {lu && !lu.disponible && <p className="font-semibold text-destructive-text">Exécutez le script SQL de l'assistant dans Supabase pour modifier ces réglages.</p>}
      <label className="flex min-h-14 items-center justify-between gap-3 text-lg font-semibold">
        <span className="min-w-0">
          Envoyer les rapports aux clients par e-mail
          <span className="block text-sm font-normal text-muted-foreground">{envoiMail ? "Activé : le rapport part après chaque intervention." : "Désactivé : aucun e-mail aux clients."}</span>
        </span>
        <Switch
          checked={envoiMail}
          disabled={!lu?.disponible || occupe}
          aria-label="Envoyer les rapports aux clients par e-mail"
          onCheckedChange={(v) => {
            setEnvoiMail(v);
            if (lu) void sauver({ envoiMail: v, quotaIa: lu.quotaIa });
          }}
        />
      </label>
      <form onSubmit={valider} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1.5 font-semibold">
          Questions à l'IA par jour et par utilisateur
          <input type="number" inputMode="numeric" min={0} max={QUOTA_MAX} className="field font-normal" value={quota} onChange={(e) => setQuota(e.target.value)} disabled={!lu?.disponible} />
          <span className="text-sm font-normal text-muted-foreground">De 0 (assistant coupé) à {QUOTA_MAX}. 20 par défaut.</span>
        </label>
        <button type="submit" className="tap tap-action w-full" disabled={!lu?.disponible || occupe || !quotaValide || nombre === lu?.quotaIa}>
          Enregistrer le quota
        </button>
      </form>
    </section>
  );
}
