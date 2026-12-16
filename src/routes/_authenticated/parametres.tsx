import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Building2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { chargerEquipe } from "@/lib/donnees";
import { ajouterMembre } from "@/lib/equipe.functions";
import { useStore } from "@/lib/store";
import { LIBELLE_ROLE } from "@/lib/traite";

const DESCRIPTION = "Votre concession et les membres de l'équipe qui y ont accès.";

export const Route = createFileRoute("/_authenticated/parametres")({
  head: () => ({
    meta: [
      { title: "Paramètres / Équipe — TraiteTrack" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Paramètres / Équipe — TraiteTrack" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Parametres,
});

function Parametres() {
  const { profil } = useStore();
  const qc = useQueryClient();
  const equipe = useQuery({ queryKey: ["equipe", profil.id], queryFn: chargerEquipe });
  const ajouter = useServerFn(ajouterMembre);
  const [nomComplet, setNomComplet] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [role, setRole] = useState<"tech" | "secretaire">("tech");

  const ajout = useMutation({
    mutationFn: (membre: { nomComplet: string; email: string; motDePasse: string; role: "tech" | "secretaire" }) =>
      ajouter({ data: membre }),
    onSuccess: (resultat, variables) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(`${variables.nomComplet.trim()} a été ajouté à l'équipe`);
      setNomComplet("");
      setEmail("");
      setMotDePasse("");
      setRole("tech");
      void qc.invalidateQueries({ queryKey: ["equipe", profil.id] });
    },
    onError: () => toast.error("Le membre n'a pas pu être ajouté. Vérifiez le réseau et réessayez."),
  });

  function valider(e: FormEvent) {
    e.preventDefault();
    ajout.mutate({ nomComplet, email, motDePasse, role });
  }

  const etiquette = "flex flex-col gap-1.5 font-semibold";

  return (
    <Page>
      <h1 className="text-4xl font-bold">Paramètres / Équipe</h1>

      <section className="panel mt-4 overflow-hidden">
        <div className="bg-primary p-5 text-primary-foreground">
          <p className="flex items-center gap-2 text-primary-foreground/85">
            <Building2 className="size-5 shrink-0" aria-hidden />
            Concession
          </p>
          <p className="font-display text-3xl font-bold leading-tight">{profil.concessionNom}</p>
        </div>
        <p className="p-5 text-lg">
          Connecté : <strong>{profil.nomComplet || "Sans nom"}</strong> · {LIBELLE_ROLE[profil.role]}
        </p>
      </section>

      <h2 className="mt-7 text-3xl font-bold">Équipe{equipe.data ? ` (${equipe.data.length})` : ""}</h2>
      {equipe.isError && (
        <p role="alert" className="panel mt-3 p-4 font-semibold">
          L'équipe n'a pas pu être chargée.
        </p>
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {equipe.data?.map((m) => (
          <li key={m.id} className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
            <span className="truncate text-xl font-semibold">
              {m.nomComplet || "Sans nom"}
              {m.id === profil.id && <span className="font-normal text-muted-foreground"> (vous)</span>}
            </span>
            <span
              className={
                "shrink-0 rounded-full px-3 py-0.5 text-sm font-bold " +
                (m.role === "admin" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")
              }
            >
              {LIBELLE_ROLE[m.role]}
            </span>
          </li>
        ))}
      </ul>

      {profil.role === "admin" ? (
        <section className="panel mt-6 p-5">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <UserPlus className="size-6" aria-hidden />
            Ajouter un membre
          </h2>
          <p className="mt-1 text-muted-foreground">
            Le compte est créé tout de suite dans votre concession. Transmettez vous-même l'e-mail et le mot de passe provisoire à votre collègue.
          </p>
          <form onSubmit={valider} className="mt-4 flex flex-col gap-4">
            <label className={etiquette}>
              Nom complet
              <input className="field font-normal" value={nomComplet} onChange={(e) => setNomComplet(e.target.value)} maxLength={200} autoComplete="off" required />
            </label>
            <label className={etiquette}>
              E-mail
              <input type="email" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
            </label>
            <label className={etiquette}>
              Mot de passe provisoire
              <input className="field font-mono font-normal" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} minLength={8} maxLength={72} autoComplete="off" required />
              <span className="text-sm font-normal text-muted-foreground">8 caractères minimum.</span>
            </label>
            <label className={etiquette}>
              Rôle
              <select className="field font-normal" value={role} onChange={(e) => setRole(e.target.value === "secretaire" ? "secretaire" : "tech")}>
                <option value="tech">Technicien</option>
                <option value="secretaire">Secrétaire</option>
              </select>
            </label>
            <button type="submit" className="tap tap-action w-full" disabled={ajout.isPending}>
              {ajout.isPending ? "Création du compte…" : "Ajouter à l'équipe"}
            </button>
          </form>
        </section>
      ) : (
        <p className="panel mt-6 p-4 text-muted-foreground">Seul l'admin de la concession peut ajouter des membres.</p>
      )}
    </Page>
  );
}
