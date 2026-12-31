// Facturation d'un dépannage : choix « À facturer / Pas à facturer », garantie réelle, temps à facturer, dépannage hors robot et encadré
// « Éléments à facturer au client ». Les règles (seuil, total) sont dans src/lib/traite/facturation.ts.
import { useQuery } from "@tanstack/react-query";
import { Circle, ClipboardCopy, Euro, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { tarifsParReference } from "@/lib/stats";
import { useStore } from "@/lib/store";
import {
  bilanFacturation,
  formatDureeLisible,
  formatMinutes,
  libelleHorsRobot,
  normaliserReference,
  TEMPS_HORS_ROBOT,
  texteFacturation,
  TYPES_HORS_ROBOT,
  voitPrixAFacturer,
  type BilanFacturation,
  type Intervention,
  type Piece,
  type SaisieFacture,
} from "@/lib/traite";

/**
 * Références de la saisie dont le prix du catalogue est sous le seuil. Sans réseau, rien n'est décidé ; `verifier()`
 * est rappelé à l'enregistrement pour que la règle s'applique avant l'envoi.
 */
export function useSousSeuil(pieces: readonly Piece[], actif: boolean): { sousSeuil: ReadonlySet<string>; verifier: () => Promise<ReadonlySet<string>> } {
  const { piecesSousSeuil } = useStore();
  const [sousSeuil, setSousSeuil] = useState<ReadonlySet<string>>(() => new Set());
  const trouvees = useRef(new Set<string>());
  const demandees = useRef(new Set<string>());
  const cle = actif ? [...new Set(pieces.map((p) => p.reference.trim()).filter(Boolean))].sort().join("\n") : "";

  const verifier = useCallback(async (): Promise<ReadonlySet<string>> => {
    const nouvelles = cle.split("\n").filter((r) => r && !demandees.current.has(r)).slice(0, 200);
    if (nouvelles.length > 0) {
      const sous = await piecesSousSeuil(nouvelles);
      for (const r of nouvelles) demandees.current.add(r);
      for (const r of sous) trouvees.current.add(r);
      setSousSeuil(new Set(trouvees.current));
    }
    return trouvees.current;
  }, [cle, piecesSousSeuil]);

  useEffect(() => {
    if (!cle) return;
    const lancer = () => void verifier().catch(() => {});
    // Petite attente : une référence tapée à la main n'est pas demandée lettre par lettre.
    const attente = window.setTimeout(lancer, 400);
    window.addEventListener("online", lancer);
    return () => {
      window.clearTimeout(attente);
      window.removeEventListener("online", lancer);
    };
  }, [cle, verifier]);

  return { sousSeuil, verifier };
}

const CHOIX = "flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-bold focus-visible:outline-3 focus-visible:outline-ring";

/** Bouton à deux états d'une pièce. « Garantie » n'apparaît que si elle est réelle ; sinon « Pas à facturer ». */
export function BasculeFacturation({ aFacturer, garantie, onChange, label }: { aFacturer: boolean; garantie: boolean; onChange: (aFacturer: boolean) => void; label: string }) {
  const nonFacture = !aFacturer;
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-lg border-2 border-input bg-card p-1">
      <button type="button" role="radio" aria-checked={nonFacture} className={CHOIX + (nonFacture ? (garantie ? " border-2 border-warranty bg-warranty-soft text-warranty-soft-foreground" : " border-2 border-primary bg-secondary text-foreground") : " text-muted-foreground hover:bg-secondary")} onClick={() => onChange(false)}>
        {garantie ? <ShieldCheck className="size-4 shrink-0" aria-hidden /> : <Circle className="size-4 shrink-0" aria-hidden />}
        {garantie ? "Garantie" : "Pas à facturer"}
      </button>
      <button type="button" role="radio" aria-checked={aFacturer} className={CHOIX + (aFacturer ? " bg-warning text-warning-foreground" : " text-muted-foreground hover:bg-secondary")} onClick={() => onChange(true)}>
        <Euro className="size-4 shrink-0" aria-hidden />
        À facturer
      </button>
    </div>
  );
}

const libelleRaccourci = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

/** Raccourcis de durée et saisie libre en minutes. */
export function TempsAFacturer({ titre, minutes, raccourcis, onChange }: { titre: string; minutes: number; raccourcis: readonly number[]; onChange: (minutes: number) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-bold">{titre}</legend>
      <div className="mt-1 grid grid-cols-3 gap-1">
        {raccourcis.map((m) => (
          <button key={m} type="button" aria-pressed={minutes === m} className={CHOIX + " border-2 " + (minutes === m ? "border-warning bg-warning text-warning-foreground" : "border-input bg-card hover:bg-secondary")} onClick={() => onChange(m)}>
            {libelleRaccourci(m)}
          </button>
        ))}
      </div>
      <label className="mt-1 flex items-center gap-2 text-xs font-semibold">
        Autre durée
        <input type="number" inputMode="numeric" min={0} max={2880} className="field-sm w-24 text-foreground" value={minutes || ""} placeholder="0" aria-label={`${titre}, en minutes`} onChange={(e) => onChange(Math.min(2880, Math.max(0, Math.round(Number(e.target.value)) || 0)))} />
        min
      </label>
    </fieldset>
  );
}

function ChoixMateriel({ saisie, onChange }: { saisie: SaisieFacture; onChange: (s: SaisieFacture) => void }) {
  return (
    <>
      <div role="radiogroup" aria-label="Matériel hors robot" className="grid grid-cols-3 gap-1">
        {TYPES_HORS_ROBOT.map((type) => (
          <button key={type} type="button" role="radio" aria-checked={saisie.type === type} className={CHOIX + " border-2 " + (saisie.type === type ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary")} onClick={() => onChange({ ...saisie, type })}>
            {type}
          </button>
        ))}
      </div>
      {saisie.type === "Autre" && (
        <input className="field-sm text-foreground" value={saisie.precision} maxLength={100} onChange={(e) => onChange({ ...saisie, precision: e.target.value })} aria-label="Précisez le matériel" placeholder="Précisez le matériel (compresseur, tank…)" />
      )}
    </>
  );
}

const INTERRUPTEUR = "flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border-2 px-2.5 py-1 text-sm font-bold ";

/** Mode « 100 % à facturer » : en haut du formulaire. `tout` : état effectif (coché d'office pour du hors robot seul). */
export function ModeToutFacturer({ saisie, tout, onChange }: { saisie: SaisieFacture; tout: boolean; onChange: (s: SaisieFacture) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className={INTERRUPTEUR + (tout ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")}>
        Intervention 100 % à facturer (hors robot : HN / OCC / Autre)
        <input type="checkbox" role="switch" className="size-6 shrink-0 cursor-pointer accent-primary" checked={tout} onChange={(e) => onChange({ ...saisie, tout: e.target.checked })} />
      </label>
      {tout && (
        <>
          <ChoixMateriel saisie={saisie} onChange={onChange} />
          <p className="text-xs text-muted-foreground">Les pièces passent « À facturer » et toute la durée de l'intervention est comptée en main-d'œuvre.</p>
        </>
      )}
    </div>
  );
}

/** Dépannage hors robot en complément d'une intervention robot. */
export function DepannageHorsRobot({ saisie, onChange }: { saisie: SaisieFacture; onChange: (s: SaisieFacture) => void }) {
  return (
    <section className="panel flex flex-col gap-2 p-3" aria-label="Dépannage hors robot">
      <label className={INTERRUPTEUR + (saisie.horsRobot ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")}>
        Ajouter un dépannage hors robot à facturer (HN / OCC / Autre)
        <input type="checkbox" role="switch" className="size-6 shrink-0 cursor-pointer accent-primary" checked={saisie.horsRobot} onChange={(e) => onChange({ ...saisie, horsRobot: e.target.checked })} />
      </label>
      {saisie.horsRobot && (
        <>
          <ChoixMateriel saisie={saisie} onChange={onChange} />
          <textarea className="field-sm min-h-16 text-foreground" value={saisie.description} maxLength={1000} onChange={(e) => onChange({ ...saisie, description: e.target.value })} aria-label="Dépannage hors robot effectué" placeholder="Dépannage effectué (description courte)" />
          <TempsAFacturer titre="Temps passé hors robot (à facturer)" minutes={Number(saisie.minutes) || 0} raccourcis={TEMPS_HORS_ROBOT} onChange={(m) => onChange({ ...saisie, minutes: m ? String(m) : "" })} />
        </>
      )}
    </section>
  );
}

type Affiche = Pick<Intervention, "id" | "pieces" | "dureeMinutes" | "toutFacturer" | "horsRobotFacture">;
type PropsEncadre = { intervention: Affiche; robot?: (p: Piece) => string };

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

function Contenu({ intervention, bilan, robot, prix }: PropsEncadre & { bilan: BilanFacturation; prix?: ReadonlyMap<string, number> }): ReactNode {
  const h = bilan.horsRobot;
  async function copier() {
    try {
      await navigator.clipboard.writeText(texteFacturation(intervention));
      toast.success("Éléments à facturer copiés dans le presse-papiers");
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }
  return (
    <section aria-label="Éléments à facturer au client" className="rounded-xl border-2 border-warning bg-warning-soft p-4 text-warning-soft-foreground">
      <h3 className="flex items-center gap-2 font-display text-xl font-bold">
        <Euro className="size-5 shrink-0" aria-hidden />
        Éléments à facturer au client
      </h3>
      {bilan.toutFacturer && <p className="mt-1 font-bold">Intervention 100 % à facturer{h ? ` — ${libelleHorsRobot(h)}` : ""}</p>}
      {bilan.pieces.length > 0 && (
        <ul className="mt-2 flex flex-col divide-y divide-border">
          {bilan.pieces.map((p, n) => {
            const tarif = prix?.get(normaliserReference(p.reference));
            const nomRobot = robot?.(p);
            return (
              <li key={n} className="py-1.5 leading-snug">
                <p className="break-words">
                  <span className="font-mono font-bold">{p.reference}</span>
                  {p.designation && <span> · {p.designation}</span>}
                  <span className="whitespace-nowrap font-bold"> × {p.quantite}</span>
                  {nomRobot && <span> · {nomRobot}</span>}
                </p>
                {(!bilan.dureeComptee || tarif !== undefined) && (
                  <p className="text-sm">
                    {!bilan.dureeComptee && `Main-d'œuvre : ${formatMinutes(p.tempsFacturableMinutes ?? 0)}`}
                    {tarif !== undefined && `${bilan.dureeComptee ? "" : " · "}Prix catalogue : ${euros.format(tarif)} HT l'unité`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!bilan.toutFacturer && h && (
        <p className="mt-2 leading-snug">
          <span className="font-bold">Hors robot {libelleHorsRobot(h)}</span>
          {h.description && ` : ${h.description}`} — {formatMinutes(h.minutes)}
        </p>
      )}
      <p className="mt-2 text-lg font-bold">Total main-d'œuvre à facturer : <span className="whitespace-nowrap">{formatMinutes(bilan.minutes)}</span></p>
      <p className="text-sm">Durée totale sur site : {formatDureeLisible(intervention.dureeMinutes) || "non renseignée"}</p>
      <button type="button" className="tap tap-outline mt-2 w-full" onClick={() => void copier()}>
        <ClipboardCopy className="size-5 shrink-0" aria-hidden />
        Copier pour Codial
      </button>
    </section>
  );
}

/** Prix internes : le serveur ne donne que ceux des pièces à facturer, au secrétariat et aux comptes autorisés. */
function AvecPrix(props: PropsEncadre & { bilan: BilanFacturation }) {
  const { profil, prixAFacturer } = useStore();
  const references = props.bilan.pieces.map((p) => p.reference);
  const lecture = useQuery({ queryKey: ["prix-a-facturer", profil.id, props.intervention.id, references], queryFn: () => prixAFacturer(props.intervention.id), staleTime: 10 * 60_000, retry: 1 });
  return <Contenu {...props} {...(lecture.data ? { prix: tarifsParReference(lecture.data) } : {})} />;
}

/** Encadré de la fiche et du résumé secrétariat ; rien quand il n'y a rien à facturer. */
export function EncadreAFacturer(props: PropsEncadre) {
  const { profil } = useStore();
  const bilan = bilanFacturation(props.intervention);
  if (!bilan.aFacturer) return null;
  return voitPrixAFacturer(profil) && bilan.pieces.length > 0 ? <AvecPrix {...props} bilan={bilan} /> : <Contenu {...props} bilan={bilan} />;
}
