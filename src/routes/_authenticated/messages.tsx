import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { FilDiscussion, LigneConversation } from "@/components/chat";
import { useChat } from "@/lib/chat";
import { useStore } from "@/lib/store";
import { accesCanalTechniciens, LIBELLE_ROLE, type SalonChat } from "@/lib/traite";
import { SOUS_TITRE_SUPPORT, TITRE_SUPPORT } from "@/lib/support-regles";
import { cn } from "@/lib/utils";

const DESCRIPTION = "Messages privés, conversations de la concession et contact confidentiel Idées, questions & bugs avec le Super Administrateur.";

export const Route = createFileRoute("/_authenticated/messages")({
  // `fil` : conversation ouverte.
  validateSearch: (search: Record<string, unknown>): { fil?: string } => {
    const fil = search["fil"];
    return typeof fil === "string" && fil ? { fil } : {};
  },
  head: () => ({
    meta: [
      { title: "Messages — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Messages — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Messages,
});

const apercu = (salon: SalonChat | undefined, moi: string, defaut: string) =>
  salon?.dernier ? `${salon.dernier.auteurId === moi ? "Vous : " : salon.type !== "direct" ? `${salon.dernier.auteurNom} : ` : ""}${salon.dernier.corps}` : defaut;

function Messages() {
  const { fil } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { profil, equipe } = useStore();
  const { userId, disponible, charge, salons, ouvrirDirect, ouvrirSupport } = useChat();
  const [ouverture, setOuverture] = useState<string | null>(null);

  const supports = salons.filter((s) => s.type === "support");
  const monSupport = supports.find((s) => s.autreId === userId);
  const general = salons.find((s) => s.type === "general");
  const canal = accesCanalTechniciens(profil) ? salons.find((s) => s.type === "technicians") : undefined;
  const directs = salons.filter((s) => s.type === "direct");
  const collegues = equipe.filter((m) => m.id !== userId && m.actif !== false);
  // Fils dont l'interlocuteur n'est plus dans l'équipe affichée (ancien membre, Super-Admin en visite).
  const autresFils = directs.filter((s) => !collegues.some((m) => m.id === s.autreId));
  const ouvert = fil ? salons.find((s) => s.id === fil) : undefined;
  const ouvrir = (salonId: string) => void navigate({ to: ".", search: { fil: salonId } });

  async function ecrireA(membreId: string) {
    const existant = directs.find((s) => s.autreId === membreId);
    if (existant) return ouvrir(existant.id);
    setOuverture(membreId);
    try {
      ouvrir(await ouvrirDirect(membreId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "La conversation n'a pas pu être ouverte.");
    } finally {
      setOuverture(null);
    }
  }

  async function ecrireSupport() {
    if (monSupport) return ouvrir(monSupport.id);
    setOuverture("support");
    try { ouvrir(await ouvrirSupport()); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Le contact privé n'a pas pu être ouvert."); }
    finally { setOuverture(null); }
  }

  const roleDe = (salon: SalonChat) => {
    if (salon.type === "support") return profil.superAdmin ? "Échange privé avec cet utilisateur" : "Échange privé avec le Super Administrateur";
    const membre = collegues.find((m) => m.id === salon.autreId);
    return salon.type === "technicians" ? "Réservé aux techniciens" : salon.type === "general" ? "Toute l'équipe de la concession" : membre ? LIBELLE_ROLE[membre.role] : "Message privé";
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-6 pt-5">
      <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className={cn("flex-col gap-5", ouvert ? "hidden lg:flex" : "flex")}>
          <div>
            <h1 className="text-3xl font-bold">Messages</h1>
            <p className="text-muted-foreground">{profil.concessionNom}</p>
          </div>

          <section aria-label="Idées, questions & bugs" className="flex flex-col gap-2">
            <LigneConversation support titre={TITRE_SUPPORT} sousTitre={SOUS_TITRE_SUPPORT} nonLus={monSupport?.nonLus ?? 0} actif={Boolean(monSupport && monSupport.id === fil)} occupe={ouverture === "support"} onClick={() => void ecrireSupport()} />
            {profil.superAdmin && supports.filter((s) => s.autreId !== userId).map((s) => <LigneConversation key={s.id} support titre={s.titre} sousTitre={apercu(s, userId, "Demande privée d'assistance")} nonLus={s.nonLus} actif={s.id === fil} onClick={() => ouvrir(s.id)} />)}
          </section>

          {!charge && <p className="text-muted-foreground">Chargement…</p>}
          {charge && !disponible && (
            <div className="panel border-2 border-destructive p-4" role="alert">
              <p className="text-lg font-bold text-destructive">Messagerie pas encore accessible</p>
              <p className="mt-1 text-muted-foreground">La base de données refuse pour l'instant l'accès aux conversations. Elle s'activera dès que l'autorisation aura été ajoutée.</p>
            </div>
          )}
          {fil && charge && disponible && !ouvert && <p className="font-semibold text-destructive">Cette conversation n'existe pas ou ne vous est pas accessible.</p>}

          {disponible && (
            <>
              {(general || canal) && (
                <section aria-labelledby="titre-canal" className="flex flex-col gap-2">
                  <h2 id="titre-canal" className="text-xl font-bold">
                    Canaux
                  </h2>
                  {general && <LigneConversation canal titre={general.titre} sousTitre={apercu(general, userId, "Toute l'équipe de la concession")} nonLus={general.nonLus} actif={general.id === fil} onClick={() => ouvrir(general.id)} />}
                  {canal && <LigneConversation canal titre={canal.titre} sousTitre={apercu(canal, userId, "Réservé aux techniciens")} nonLus={canal.nonLus} actif={canal.id === fil} onClick={() => ouvrir(canal.id)} />}
                </section>
              )}

              <section aria-labelledby="titre-directs" className="flex flex-col gap-2">
                <h2 id="titre-directs" className="text-xl font-bold">
                  Messages directs
                </h2>
                {collegues.length === 0 && autresFils.length === 0 && <p className="text-muted-foreground">Aucun autre membre dans la concession pour l'instant.</p>}
                {collegues.map((m) => {
                  const salon = directs.find((s) => s.autreId === m.id);
                  return (
                    <LigneConversation
                      key={m.id}
                      titre={m.nomComplet || "Sans nom"}
                      sousTitre={apercu(salon, userId, LIBELLE_ROLE[m.role])}
                      nonLus={salon?.nonLus ?? 0}
                      actif={Boolean(salon && salon.id === fil)}
                      occupe={ouverture === m.id}
                      onClick={() => void ecrireA(m.id)}
                    />
                  );
                })}
                {autresFils.map((s) => (
                  <LigneConversation key={s.id} titre={s.titre} sousTitre={apercu(s, userId, "Message privé")} nonLus={s.nonLus} actif={s.id === fil} onClick={() => ouvrir(s.id)} />
                ))}
              </section>
            </>
          )}
        </div>

        {ouvert ? (
          <FilDiscussion key={ouvert.id} salon={ouvert} sousTitre={roleDe(ouvert)} />
        ) : (
          <div className="panel hidden min-h-96 items-center justify-center p-6 text-center text-lg text-muted-foreground lg:flex">Choisissez une conversation pour lire et écrire des messages.</div>
        )}
      </div>
    </main>
  );
}
