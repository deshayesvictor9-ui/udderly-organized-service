import { ShieldCheck } from "lucide-react";
import { BADGE_PIECE_MOINS_UN_AN, finGarantie, formatDateCourte, rappelPosePrecedente, sousGarantie, type Piece } from "@/lib/traite";

/** Badge vert émeraude bien visible : "Passe en garantie", "Sous garantie (< 1 an)"... */
export function BadgeGarantie({ children = "Passe en garantie" }: { children?: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warranty px-2.5 py-0.5 text-sm font-bold text-warranty-foreground">
      <ShieldCheck className="size-4 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

/**
 * Mentions de garantie d'une pièce déjà enregistrée : « Pièce < 1 an — Garantie » avec la date de la pose précédente
 * (le secrétariat monte le dossier garantie avec), sinon la mention de garantie habituelle.
 */
export function GarantiePiece({ piece, robot, libelle = "Passe en garantie" }: { piece: Pick<Piece, "sousGarantie" | "garantieAuto" | "posePrecedente">; /** Robot de la pièce, rappelé après la date. */ robot?: string; libelle?: string }) {
  if (piece.garantieAuto)
    return (
      <>
        <BadgeGarantie>{`${BADGE_PIECE_MOINS_UN_AN} — Garantie`}</BadgeGarantie>
        {piece.posePrecedente && <span className="text-sm font-semibold">{rappelPosePrecedente(piece.posePrecedente, robot)}</span>}
      </>
    );
  return piece.sousGarantie ? <BadgeGarantie>{libelle}</BadgeGarantie> : null;
}

/** Bandeau vert émeraude de rappel (fiche équipement, formulaire d'intervention). */
export function BandeauGarantie({ children, className = "" }: { children: string; className?: string }) {
  return (
    <p role="status" className={"flex items-start gap-2 rounded-xl border-2 border-warranty bg-warranty-soft px-4 py-3 font-bold leading-snug text-warranty-soft-foreground " + className}>
      <ShieldCheck className="mt-0.5 size-6 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** "Mise en route : JJ/MM/AAAA", avec le badge "Sous garantie (< 1 an)" tant que le robot a moins d'un an. */
export function MiseEnRoute({ date, jour }: { date: string | null; jour: string }) {
  if (!date) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      Mise en route : {formatDateCourte(date)}
      {sousGarantie(date, jour) && <BadgeGarantie>{"Sous garantie (< 1 an)"}</BadgeGarantie>}
    </span>
  );
}

/** Texte du bandeau de la fiche équipement. */
export function texteGarantie(miseEnRoute: string): string {
  // Dernier jour couvert : la veille de la date anniversaire.
  const fin = new Date(`${finGarantie(miseEnRoute)}T00:00:00Z`);
  fin.setUTCDate(fin.getUTCDate() - 1);
  return `SOUS GARANTIE CONSTRUCTEUR (jusqu'au ${formatDateCourte(fin.toISOString().slice(0, 10))}) — Conserver les pièces démontées (retour constructeur possible) & vérifier prise en charge hors tout-compris.`;
}
