import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, CloudUpload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { fermeDeCible, listerBrouillons } from "@/lib/brouillon";
import { useStore } from "@/lib/store";
import { AUTRE_EQUIPEMENT, formatDate, LIBELLE_TYPE, type BrouillonEnAttente } from "@/lib/traite";

/** Rapports restés sur cet appareil pour des équipements de la concession affichée ; relus au retour du réseau ou de l'écran. */
function useBrouillonsEnAttente(): BrouillonEnAttente[] {
  const { tousEquipements, fermes } = useStore();
  const [brouillons, setBrouillons] = useState<BrouillonEnAttente[]>([]);
  useEffect(() => {
    const relire = () => setBrouillons(listerBrouillons());
    relire();
    const evenements = ["online", "focus", "storage"] as const;
    for (const e of evenements) window.addEventListener(e, relire);
    document.addEventListener("visibilitychange", relire);
    return () => {
      for (const e of evenements) window.removeEventListener(e, relire);
      document.removeEventListener("visibilitychange", relire);
    };
  }, []);
  return brouillons.filter((b) => cibleConnue(b.equipementId, tousEquipements, fermes));
}

/** La cible d'un brouillon (équipement, ou ferme pour « Autre (hors robot) ») existe-t-elle dans la concession affichée ? */
function cibleConnue(cible: string, equipements: readonly { id: string }[], fermes: readonly { id: string }[]): boolean {
  const fermeId = fermeDeCible(cible);
  return fermeId ? fermes.some((f) => f.id === fermeId) : equipements.some((e) => e.id === cible);
}

/** Accueil : rappelle les rapports saisis mais jamais envoyés (zone blanche), avec un accès direct pour les envoyer. */
export function BandeauBrouillons() {
  const { tousEquipements, fermes, profil } = useStore();
  const brouillons = useBrouillonsEnAttente();
  if (brouillons.length === 0 || profil.inspection) return null;
  const n = brouillons.length;
  return (
    <section aria-label="Rapports en attente sur cet appareil" className="mt-4 rounded-xl border-2 border-warning bg-warning-soft p-4 text-warning-soft-foreground">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <CloudUpload className="size-6 shrink-0" aria-hidden />
        {n} rapport{n > 1 ? "s" : ""} en attente sur cet appareil
      </h2>
      <p className="mt-1 leading-snug">Pas encore envoyé{n > 1 ? "s" : ""}. Ouvrez-le{n > 1 ? "s" : ""}, relisez, puis appuyez sur « Valider l'intervention ».</p>
      <ul className="mt-3 flex flex-col gap-2">
        {brouillons.map((b) => {
          const horsRobot = fermeDeCible(b.equipementId);
          const eq = horsRobot ? undefined : tousEquipements.find((e) => e.id === b.equipementId);
          const ferme = fermes.find((f) => f.id === (horsRobot ?? eq?.fermeId));
          return (
            <li key={b.equipementId}>
              <Link
                {...(horsRobot
                  ? { to: "/fermes/$fermeId/intervention" as const, params: { fermeId: horsRobot } }
                  : { to: "/equipements/$equipementId/intervention" as const, params: { equipementId: b.equipementId } })}
                className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border-2 border-warning bg-card px-4 py-2 text-foreground hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring"
              >
                <span className="min-w-0">
                  <span className="block truncate text-lg font-bold">
                    {ferme?.nom ?? "—"} · {horsRobot ? AUTRE_EQUIPEMENT : (eq?.nom ?? "—")}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {LIBELLE_TYPE[b.type]}
                    {b.date ? ` du ${formatDate(b.date)}` : ""} · {b.nonEnvoye ? "envoi échoué" : "brouillon en cours"}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 font-display text-lg font-bold text-primary-text">
                  Envoyer
                  <ChevronRight className="size-6" aria-hidden />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Sur tous les écrans : dès que le réseau revient, propose d'envoyer les rapports restés sur l'appareil. */
export function AlerteRetourReseau() {
  const { tousEquipements, fermes, profil } = useStore();
  const navigate = useNavigate();
  const inspection = profil.inspection;
  useEffect(() => {
    if (inspection) return;
    const prevenir = () => {
      const attente = listerBrouillons().filter((b) => cibleConnue(b.equipementId, tousEquipements, fermes));
      const premier = attente[0];
      if (!premier) return;
      toast.info(`Réseau revenu : ${attente.length} rapport${attente.length > 1 ? "s" : ""} en attente sur cet appareil.`, {
        id: "brouillons-attente",
        duration: 20000,
        action: {
          label: "Envoyer",
          onClick: () => {
            const horsRobot = fermeDeCible(premier.equipementId);
            if (horsRobot) void navigate({ to: "/fermes/$fermeId/intervention", params: { fermeId: horsRobot } });
            else void navigate({ to: "/equipements/$equipementId/intervention", params: { equipementId: premier.equipementId } });
          },
        },
      });
    };
    window.addEventListener("online", prevenir);
    return () => window.removeEventListener("online", prevenir);
  }, [tousEquipements, fermes, inspection, navigate]);
  return null;
}
