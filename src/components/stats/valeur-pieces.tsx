// Valeur en € HT des pièces posées par robot. Donnée financière interne : administrateurs, Super-Admin et techniciens
// autorisés seulement (le serveur ne donne les tarifs qu'à eux) ; jamais dans un PDF, un CSV ni un mail.
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { Section, TABLE, TD, TH, VIDE, type ContexteStats } from "@/components/stats/commun";
import { eurosHt, mentionSansTarif, tarifsParReference, totalValeur, valeurPiecesParRobot, type ValeurRobot } from "@/lib/stats";
import { useStore } from "@/lib/store";
import { estSupprime, formatDateCourte, voitValeurPieces } from "@/lib/traite";
import { chargerTarifsPieces } from "@/lib/valeur-pieces.functions";

const TOP = 20;
const HORS_ROBOT = "Hors robot / non précisé";

/** Tarifs du catalogue, demandés au serveur seulement pour un compte qui a le droit. null : pas (encore) disponibles. */
function useTarifs(): { tarifs: Map<string, number> | null; etat: "attente" | "ok" | "refuse" | "indisponible" } {
  const { profil } = useStore();
  const charger = useServerFn(chargerTarifsPieces);
  const autorise = voitValeurPieces(profil);
  const lecture = useQuery({ queryKey: ["stats-tarifs-pieces", profil.id, profil.concessionId], queryFn: () => charger(), enabled: autorise, staleTime: 10 * 60_000, retry: 1 });
  const recu = lecture.data;
  const tarifs = useMemo(() => (recu?.etat === "ok" ? tarifsParReference(recu.tarifs) : null), [recu]);
  if (!autorise) return { tarifs: null, etat: "refuse" };
  if (lecture.isError) return { tarifs: null, etat: "indisponible" };
  return { tarifs, etat: recu ? recu.etat : "attente" };
}

const Confidentiel = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-sm font-semibold text-secondary-foreground">
    <Lock className="size-3.5" aria-hidden />
    Accès restreint
  </span>
);

function Etat({ etat }: { etat: "attente" | "indisponible" }) {
  return <p className={VIDE}>{etat === "attente" ? "Calcul de la valeur des pièces…" : "La valeur des pièces n'a pas pu être calculée. Vérifiez le réseau et rouvrez la page."}</p>;
}

function Montant({ ligne }: { ligne: Pick<ValeurRobot, "valeur" | "sansTarif"> }) {
  return (
    <>
      <span className="font-semibold tabular-nums">{eurosHt(ligne.valeur)}</span>
      {ligne.sansTarif > 0 && <span className="block text-xs font-normal text-muted-foreground">{mentionSansTarif(ligne.sansTarif)}</span>}
    </>
  );
}

/** Vue parc : tous les robots de la concession, du plus coûteux en pièces au moins coûteux. */
export function ValeurPiecesParc({ contexte, onFerme }: { contexte: ContexteStats; onFerme: (id: string) => void }) {
  const { fermes, tousEquipements } = useStore();
  const { tarifs, etat } = useTarifs();
  const [tout, setTout] = useState(false);
  const lignes = useMemo(() => (tarifs ? valeurPiecesParRobot(contexte.situees, tarifs) : []), [contexte.situees, tarifs]);
  if (etat === "refuse") return null;
  const total = totalValeur(lignes);
  const nomFerme = new Map(fermes.map((f) => [f.id, f.nom]));
  const nomRobot = new Map(tousEquipements.map((e) => [e.id, e.nom]));
  const periode = `Du ${formatDateCourte(contexte.bornes.debut)} au ${formatDateCourte(contexte.bornes.fin)}`;

  return (
    <Section titre="Valeur des pièces posées par robot" aide={`${periode} · quantité × prix HT du catalogue · robots les plus coûteux en premier.`} action={<Confidentiel />}>
      {etat !== "ok" ? (
        <Etat etat={etat} />
      ) : lignes.length === 0 ? (
        <p className={VIDE}>Aucune pièce posée sur la période.</p>
      ) : (
        <>
          <p className="panel mt-3 p-4">
            <span className="text-sm font-semibold text-muted-foreground">Total concession</span>
            <span className="block font-display text-3xl font-bold leading-tight text-primary-text">{eurosHt(total.valeur)}</span>
            <span className="text-sm text-muted-foreground">
              {total.pieces} pièce{total.pieces > 1 ? "s" : ""} posée{total.pieces > 1 ? "s" : ""}
              {total.sansTarif > 0 && ` · ${mentionSansTarif(total.sansTarif)}`}
            </span>
          </p>
          <div className="panel mt-3 overflow-x-auto">
            <table className={TABLE}>
              <thead className="bg-primary text-primary-foreground">
                <tr>
                  <th scope="col" className={TH}>Robot</th>
                  <th scope="col" className={TH}>Ferme</th>
                  <th scope="col" className={TH + " text-right"}>Pièces</th>
                  <th scope="col" className={TH + " text-right"}>Valeur</th>
                </tr>
              </thead>
              <tbody>
                {(tout ? lignes : lignes.slice(0, TOP)).map((l) => (
                  <tr key={`${l.fermeId}|${l.equipementId ?? ""}`} className="border-t border-border">
                    <td className={TD + " font-semibold"}>{l.equipementId ? (nomRobot.get(l.equipementId) ?? "Équipement retiré") : <span className="font-normal text-muted-foreground">{HORS_ROBOT}</span>}</td>
                    <td className={TD}>
                      <button type="button" className="inline-flex items-center gap-1 rounded-sm text-left underline decoration-dotted underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring" onClick={() => onFerme(l.fermeId)}>
                        {nomFerme.get(l.fermeId) ?? "Ferme"}
                        <ChevronRight className="size-4 shrink-0" aria-hidden />
                      </button>
                    </td>
                    <td className={TD + " text-right tabular-nums"}>{l.pieces}</td>
                    <td className={TD + " whitespace-nowrap text-right"}>
                      <Montant ligne={l} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {lignes.length > TOP && (
            <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setTout((v) => !v)}>
              {tout ? `Réduire aux ${TOP} premiers` : `Afficher les ${lignes.length} lignes`}
            </button>
          )}
        </>
      )}
    </Section>
  );
}

/** Vue client : chaque robot de la ferme avec son montant, et le total de la ferme. */
export function ValeurPiecesClient({ contexte, fermeId }: { contexte: ContexteStats; fermeId: string }) {
  const { tousEquipements } = useStore();
  const { tarifs, etat } = useTarifs();
  const lignes = useMemo(() => (tarifs ? valeurPiecesParRobot(contexte.situees.filter((s) => s.fermeId === fermeId), tarifs) : []), [contexte.situees, fermeId, tarifs]);
  if (etat === "refuse") return null;
  const total = totalValeur(lignes);
  const parRobot = new Map(lignes.map((l) => [l.equipementId, l]));
  // Tous les robots de la ferme, même sans pièce posée, puis les pièces hors robot s'il y en a.
  const robots = tousEquipements.filter((e) => e.fermeId === fermeId && ((e.categorie === "Station de traite" && !estSupprime(e)) || parRobot.has(e.id)));
  const affichees: { cle: string; nom: string; ligne: Pick<ValeurRobot, "valeur" | "pieces" | "sansTarif"> }[] = [
    ...robots.map((e) => ({ cle: e.id, nom: e.nom, ligne: parRobot.get(e.id) ?? { valeur: 0, pieces: 0, sansTarif: 0 } })),
    ...lignes.filter((l) => l.equipementId === null || !robots.some((e) => e.id === l.equipementId)).map((l) => ({ cle: l.equipementId ?? "hors", nom: l.equipementId ? "Équipement retiré" : HORS_ROBOT, ligne: l })),
  ].sort((a, b) => b.ligne.valeur - a.ligne.valeur);
  const periode = `Du ${formatDateCourte(contexte.bornes.debut)} au ${formatDateCourte(contexte.bornes.fin)}`;

  return (
    <Section titre="Valeur des pièces posées par robot" aide={`${periode} · quantité × prix HT du catalogue. Interne : n'apparaît dans aucun document remis au client.`} action={<Confidentiel />}>
      {etat !== "ok" ? (
        <Etat etat={etat} />
      ) : (
        <>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {affichees.map((a) => (
              <li key={a.cle} className="panel flex flex-col gap-1 p-4">
                <span className="truncate text-sm font-semibold text-muted-foreground">{a.nom}</span>
                <span className="font-display text-3xl font-bold leading-none text-primary-text">{eurosHt(a.ligne.valeur)}</span>
                <span className="text-sm text-muted-foreground">
                  {a.ligne.pieces} pièce{a.ligne.pieces > 1 ? "s" : ""}
                  {a.ligne.sansTarif > 0 && ` · ${mentionSansTarif(a.ligne.sansTarif)}`}
                </span>
              </li>
            ))}
          </ul>
          <p className="panel mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-2 border-primary p-4">
            <span className="min-w-0">
              <span className="block text-lg font-bold">Total de la ferme</span>
              <span className="block text-sm text-muted-foreground">
                {total.pieces} pièce{total.pieces > 1 ? "s" : ""} posée{total.pieces > 1 ? "s" : ""}
                {total.sansTarif > 0 && ` · ${mentionSansTarif(total.sansTarif)}`}
              </span>
            </span>
            <span className="whitespace-nowrap font-display text-3xl font-bold text-primary-text">{eurosHt(total.valeur)}</span>
          </p>
        </>
      )}
    </Section>
  );
}
