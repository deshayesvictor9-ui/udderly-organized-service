import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ClipboardList, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { RendezVous } from "@/lib/alobees.server";
import { AGENDA_EXTERNE_BRANCHE, blocTantQuOnYEst, planifierEvenement, type DonneesConcession, type PlanEvenement } from "@/lib/agenda-tant-quon-y-est";
import { synchroniserAgendaTantQuOnYEst } from "@/lib/agenda-tant-quon-y-est.functions";
import { useStore } from "@/lib/store";
import { ajouterJours, aujourdhui, formatDateCourte, tantQueTuYEs } from "@/lib/traite";

/** Préventifs en retard ou dus dans ce délai : ceux dont on prépare le rendez-vous. */
const JOURS_APERCU = 30;

/** Les données déjà à l'écran (limitées par la base à la concession visible). */
function useDonneesConcession(): DonneesConcession {
  const { profil, fermes, equipements, rappels } = useStore();
  const concessionId = profil.concessionId;
  return useMemo(
    () => ({
      concessionId,
      fermes: fermes.map((f) => ({ id: f.id, nom: f.nom, concessionId })),
      equipements: equipements.map((e) => ({ id: e.id, fermeId: e.fermeId, nom: e.nom, concessionId })),
      rappels: rappels.map((r) => ({ ...r, concessionId })),
    }),
    [concessionId, fermes, equipements, rappels],
  );
}

const nomsDe = (plan: Extract<PlanEvenement, { statut: "ambigu" }>) => plan.candidates.map((c) => c.nom).join(" ou ");

function Ambigu({ children }: { children: string }) {
  return (
    <p role="alert" className="mt-1 flex items-start gap-1.5 rounded-lg border-2 border-warning bg-warning-soft px-2.5 py-1.5 text-sm font-semibold text-warning-soft-foreground">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function Bloc({ points, ferme }: { points: string[]; ferme: string }) {
  const texte = blocTantQuOnYEst(points);
  async function copier() {
    try {
      await navigator.clipboard.writeText(texte);
      toast.success("Texte copié : collez-le dans la description du rendez-vous");
    } catch {
      toast.error("Copie impossible sur cet appareil. Sélectionnez le texte à la main.");
    }
  }
  return (
    <>
      <pre className="mt-1.5 whitespace-pre-wrap break-words rounded-lg bg-secondary px-3 py-2 font-sans text-sm text-secondary-foreground">{texte}</pre>
      <button type="button" className="tap-sm tap-outline mt-1.5 min-h-11 px-3" aria-label={`Copier le texte pour ${ferme}`} onClick={() => void copier()}>
        <Copy className="size-4 shrink-0" aria-hidden />
        Copier le texte
      </button>
    </>
  );
}

/** Ce qui sera ajouté aux rendez-vous préventifs, tant qu'aucun agenda externe n'est relié. */
export function ApercuAgendaTantQuOnYEst() {
  const { profil, fermes, rappelsNonCharges } = useStore();
  const donnees = useDonneesConcession();
  const [titre, setTitre] = useState("");
  const synchroniser = useServerFn(synchroniserAgendaTantQuOnYEst);
  // Lancée à l'ouverture de l'Agenda dès qu'un agenda externe est branché.
  const synchro = useQuery({ queryKey: ["agenda-tant-quon-y-est", profil.concessionId], queryFn: () => synchroniser(), enabled: AGENDA_EXTERNE_BRANCHE && !profil.inspection, staleTime: 5 * 60_000 });

  const limite = ajouterJours(aujourdhui(), JOURS_APERCU);
  // Sans point ouvert, il n'y a rien à préparer.
  const lignes = fermes
    .filter((f) => f.prochainEntretien && f.prochainEntretien <= limite && tantQueTuYEs(f, donnees.equipements, donnees.rappels, "").rappels.length > 0)
    .sort((a, b) => a.prochainEntretien!.localeCompare(b.prochainEntretien!))
    .map((f) => ({ ferme: f, plan: planifierEvenement({ id: f.id, titre: `Préventif ${f.nom}`, description: "" }, donnees) }));
  const aConfirmer = lignes.filter((l) => l.plan.statut === "ambigu").length;
  const essai = titre.trim() ? planifierEvenement({ id: "essai", titre, description: "" }, donnees) : null;
  const ambigus = synchro.data?.etat === "ok" ? synchro.data.ambigus : [];

  return (
    <details className="panel px-3 py-2">
      <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-2 rounded-lg font-display text-lg font-bold leading-tight focus-visible:outline-3 focus-visible:outline-ring">
        <ClipboardList className="size-5 shrink-0 text-primary-text" aria-hidden />
        Préventifs : « Tant que tu y es »
        <span className="font-sans text-sm font-normal text-muted-foreground">
          {lignes.length} à préparer{aConfirmer > 0 && ` · ${aConfirmer} à confirmer`}
        </span>
      </summary>

      <p className="mt-1 text-sm text-muted-foreground">
        {AGENDA_EXTERNE_BRANCHE ? "Les points ouverts sont ajoutés aux rendez-vous préventifs de l'agenda relié." : "Aucun agenda externe n'est relié : rien n'est ajouté automatiquement. Copiez le texte dans votre rendez-vous."}
      </p>
      {ambigus.map((a) => (
        <Ambigu key={a.id}>{`« ${a.titre} » non complété : ${a.candidates.join(" ou ")} ?`}</Ambigu>
      ))}

      {rappelsNonCharges ? (
        <p role="status" className="mt-2 font-semibold">
          Rappels « À prévoir » : non chargés. Vérifiez le réseau.
        </p>
      ) : lignes.length === 0 ? (
        <p className="mt-2 text-sm">Aucun préventif en retard ou dans les {JOURS_APERCU} jours n'a de point ouvert.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-3">
          {lignes.map(({ ferme, plan }) => (
            <li key={ferme.id} className="border-t border-border pt-2">
              <p className="font-bold leading-tight">
                {ferme.nom} <span className="font-normal text-muted-foreground">· préventif le {formatDateCourte(ferme.prochainEntretien!)}</span>
              </p>
              {plan.statut === "ambigu" && <Ambigu>{`Nom partagé : ${nomsDe(plan)}. Un rendez-vous à ce nom ne sera pas complété automatiquement.`}</Ambigu>}
              {plan.statut === "ferme" && plan.points.length > 0 && <Bloc points={plan.points} ferme={ferme.nom} />}
            </li>
          ))}
        </ul>
      )}

      <label className="mt-3 flex flex-col gap-1.5 border-t border-border pt-2 font-semibold">
        Essayer avec le titre d'un rendez-vous
        <input className="field font-normal" value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. Préventif GAEC …" maxLength={200} />
      </label>
      {essai && (
        <div className="mt-1.5 pb-1 text-sm">
          {essai.statut === "ignore" && <p role="status">Pas reconnu comme un préventif (mots : préventif, prev, entretien).</p>}
          {essai.statut === "sans-ferme" && <p role="status">Préventif reconnu, mais aucune ferme trouvée dans ce titre.</p>}
          {essai.statut === "ambigu" && <Ambigu>{`Plusieurs fermes possibles : ${nomsDe(essai)}. Le rendez-vous ne serait pas modifié.`}</Ambigu>}
          {essai.statut === "ferme" && (
            <>
              <p role="status" className="font-semibold">
                Ferme reconnue : {essai.ferme.nom}
                {essai.points.length === 0 && " — aucun point ouvert, rien à ajouter."}
              </p>
              {essai.points.length > 0 && <Bloc points={essai.points} ferme={essai.ferme.nom} />}
            </>
          )}
        </div>
      )}
    </details>
  );
}

/** Sous un rendez-vous préventif affiché dans l'Agenda : les points ouverts de la ferme, ou l'alerte « ambigu ». */
export function TantQuOnYEstRendezVous({ rendezVous }: { rendezVous: Pick<RendezVous, "id" | "titre" | "lieu"> }) {
  const donnees = useDonneesConcession();
  const plan = planifierEvenement({ id: rendezVous.id, titre: rendezVous.titre, lieu: rendezVous.lieu, description: "" }, donnees);
  if (plan.statut === "ambigu") return <Ambigu>{`Ferme à confirmer : ${nomsDe(plan)}.`}</Ambigu>;
  if (plan.statut !== "ferme" || plan.points.length === 0) return null;
  return (
    <div role="note" aria-label="Tant que tu y es" className="mt-1 rounded-md border border-warning bg-warning-soft px-2 py-1 text-warning-soft-foreground">
      <p className="text-xs font-bold">Tant que tu y es :</p>
      <ul>
        {plan.points.map((p, i) => (
          <li key={i} className="break-words">
            • {p}
          </li>
        ))}
      </ul>
    </div>
  );
}
