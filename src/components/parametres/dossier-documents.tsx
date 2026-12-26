import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { chargerDossierDocuments, definirDossierDocuments } from "@/lib/documents.functions";
import { PREFIXE_MAX } from "@/lib/documents-regles";
import { useStore } from "@/lib/store";

/** Paramètres → Concession : dossier du stockage R2 ouvert à la concession. Seul le Super-Admin le change. */
export function DossierDocuments() {
  const { profil, concession } = useStore();
  const qc = useQueryClient();
  const charger = useServerFn(chargerDossierDocuments);
  const definir = useServerFn(definirDossierDocuments);
  const lecture = useQuery({ queryKey: ["documents-dossier", profil.id, profil.concessionId], queryFn: () => charger(), staleTime: 60_000 });
  const [saisie, setSaisie] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const etat = lecture.data;
  const valeur = saisie ?? (etat?.etat === "ok" ? (etat.prefixe ?? "") : "");

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (enCours) return;
    setEnCours(true);
    try {
      const r = await definir({ data: { dossier: valeur } });
      if (!r.ok) return void toast.error(r.erreur);
      toast.success("Dossier des documents enregistré");
      setSaisie(null);
      await Promise.all([qc.invalidateQueries({ queryKey: ["documents-dossier"] }), qc.resetQueries({ queryKey: ["documents"] })]);
    } catch {
      toast.error("Nom de dossier refusé, ou réseau indisponible.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form onSubmit={valider} aria-label="Dossier des documents" className="panel flex flex-col gap-3 p-4">
      <div>
        <h2 className="text-2xl font-bold">Dossier des documents</h2>
        <p className="text-muted-foreground">Dossier du stockage Cloudflare dont les manuels et schémas apparaissent dans « Documents » pour {concession.nom}.</p>
      </div>
      {!etat ? (
        <p className="text-muted-foreground">{lecture.isError ? "Réglage non chargé." : "Chargement…"}</p>
      ) : etat.etat !== "ok" ? (
        <p className="text-muted-foreground">{etat.etat === "base-absente" ? "Les documents ne sont pas encore activés dans la base." : "Réglage non chargé."}</p>
      ) : etat.modifiable ? (
        <>
          <label className="flex flex-col gap-1.5 font-semibold">
            Nom du dossier
            <input className="field font-normal" value={valeur} onChange={(e) => setSaisie(e.target.value)} maxLength={PREFIXE_MAX} placeholder="duval-services/" autoCapitalize="none" autoComplete="off" />
            <span className="text-sm font-normal text-muted-foreground">Vide : aucun document visible.</span>
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={enCours || saisie === null}>
            {enCours ? "Enregistrement…" : "Enregistrer le dossier"}
          </button>
        </>
      ) : (
        <p className="font-semibold">
          {etat.prefixe ?? "Aucun dossier attribué"}
          <span className="block text-sm font-normal text-muted-foreground">Attribué par l'administrateur Lait's Track.</span>
        </p>
      )}
    </form>
  );
}
