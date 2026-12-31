import { KitIntervention } from "@/components/contenu-kit";
import { ClipboardCopy, ShoppingCart, Wrench } from "lucide-react";
import { useRef } from "react";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
import { ActionCodial } from "@/components/action-codial";
import { BadgeAstreinte } from "@/components/astreinte";
import { BoutonPdf } from "@/components/bouton-pdf";
import { EncadreAFacturer } from "@/components/facturation";
import { BadgeGarantie, GarantiePiece } from "@/components/garantie";
import { PhotosIntervention } from "@/components/photos";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { aPieceMoinsUnAn, aResaisir, AUTRE_EQUIPEMENT, BADGE_MODIFIE_APRES_SAISIE, BADGE_PIECE_MOINS_UN_AN, robotDePiece, compteRendu, formatDate, formatDureeLisible, libelleIntervention, mentionPresenceClient, nombrePieces, textePiecesACommander, type LigneSecretariat } from "@/lib/traite";

const TITRE = "text-sm font-bold uppercase tracking-wide text-muted-foreground";

/**
 * Résumé d'un rapport pour le secrétariat, lu dans l'application sans télécharger le PDF : en-tête, pièces posées et
 * à commander mises en avant, compte-rendu, remarques, photos. `ligne` null = panneau fermé.
 * La saisie Codial passe toujours par la confirmation de la page (`onDemanderCodial`), jamais par une bascule directe.
 */
export function ResumeSecretariat({ ligne, onFermer, onDemanderCodial, lectureSeule }: { ligne: LigneSecretariat | null; onFermer: () => void; onDemanderCodial: (l: LigneSecretariat) => void; lectureSeule: boolean }) {
  // Le contenu reste affiché pendant l'animation de fermeture.
  const derniere = useRef<LigneSecretariat | null>(null);
  if (ligne) derniere.current = ligne;
  const l = ligne ?? derniere.current;
  const i = l?.i;
  const { tousEquipements } = useStore();
  /** Robot sur lequel la pièce a été posée ("" pour une ancienne fiche sur plusieurs robots, où il n'est pas connu). */
  const robotPiece = (p: LigneSecretariat["i"]["pieces"][number]) => {
    if (!i) return "";
    const id = robotDePiece(p, i);
    return id === undefined ? "" : id === null ? i.autreLibelle?.trim() || AUTRE_EQUIPEMENT : (tousEquipements.find((e) => e.id === id)?.nom ?? "");
  };
  const depannage = i?.type === "depannage";
  const aCommander = i ? i.pieces.filter((p) => p.aRecommander) : [];
  const cr = i ? compteRendu(i) : { principal: "", complement: "" };
  const duree = i ? formatDureeLisible(i.dureeMinutes) : "";
  const horaires = i?.heureDebut && i.heureFin ? `${i.heureDebut.slice(0, 5)} – ${i.heureFin.slice(0, 5)}` : i?.heureDebut ? `Début ${i.heureDebut.slice(0, 5)}` : "";

  async function copier() {
    if (!i) return;
    try {
      await navigator.clipboard.writeText(textePiecesACommander(i));
      toast.success("Pièces à commander copiées dans le presse-papiers");
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }

  async function copierReference(reference: string) {
    try {
      await navigator.clipboard.writeText(reference);
      toast.success(`Référence ${reference} copiée`, { duration: 2000 });
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }

  return (
    <Sheet open={ligne !== null} onOpenChange={(o) => !o && onFermer()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-2xl [&>button]:text-primary-foreground [&>button]:opacity-100 [&>button_svg]:size-6">
        {l && i && (
          <>
            <SheetHeader className="bg-primary p-5 pr-14 text-left text-primary-foreground">
              <SheetTitle className="font-display text-3xl font-bold text-primary-foreground">{l.ferme}</SheetTitle>
              <SheetDescription className="text-lg text-primary-foreground/90">
                {l.equipement} · {formatDate(i.date)}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5 p-5">
              {/* En tête du résumé : la saisie Codial (toujours confirmée par la page). */}
              <div>
                <ActionCodial saisi={i.saisiCodial} onDemander={() => onDemanderCodial(l)} lectureSeule={lectureSeule} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {aResaisir(i) && <span className="inline-block whitespace-nowrap rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-warning-foreground">{BADGE_MODIFIE_APRES_SAISIE}</span>}
                <span className={"rounded-full px-3 py-0.5 text-sm font-bold " + (depannage ? "bg-action text-action-foreground" : "bg-primary text-primary-foreground")}>{libelleIntervention(i)}</span>
                <BadgeAstreinte intervention={i} />
                {l.garantie && <BadgeGarantie>Passe en garantie</BadgeGarantie>}
                {aPieceMoinsUnAn(i) && <BadgeGarantie>{BADGE_PIECE_MOINS_UN_AN}</BadgeGarantie>}
              </div>
              <KitIntervention intervention={i} detail />
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <div>
                  <dt className={TITRE}>Technicien</dt>
                  <dd className="flex items-center gap-1.5 text-lg font-semibold leading-snug">
                    <Wrench className="size-4 shrink-0" aria-hidden />
                    {i.technicien || "—"}
                  </dd>
                </div>
                <div>
                  <dt className={TITRE}>Durée totale</dt>
                  <dd className="text-lg font-semibold leading-snug">{duree || "Non renseignée"}</dd>
                </div>
                <div>
                  <dt className={TITRE}>Horaires</dt>
                  <dd className="text-lg font-semibold leading-snug">{horaires || "Non renseignés"}</dd>
                </div>
                <div>
                  <dt className={TITRE}>Date</dt>
                  <dd className="text-lg font-semibold leading-snug">{formatDate(i.date)}</dd>
                </div>
              </dl>

              <section aria-label="Pièces posées et à commander" className="rounded-xl border-2 border-primary bg-secondary/60 p-4">
                <h3 className="flex items-center gap-2 font-display text-2xl font-bold">
                  <ShoppingCart className="size-6 shrink-0" aria-hidden />
                  Pièces posées & À commander
                </h3>
                <p className={"mt-2 rounded-lg px-3 py-2 font-semibold leading-snug " + (aCommander.length > 0 ? "bg-destructive text-destructive-foreground" : "bg-card")} role="status">
                  {aCommander.length > 0
                    ? `À commander : ${aCommander.map((p) => `${p.quantite} × ${p.reference}`).join(", ")}`
                    : i.pieces.length > 0
                      ? "Aucune pièce à commander."
                      : "Aucune pièce posée."}
                </p>
                {i.pieces.length > 0 && (
                  <>
                    <ul className="mt-3 flex flex-col divide-y divide-border">
                      {i.pieces.map((p, n) => (
                        <li key={n} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-2">
                          <div className="min-w-0">
                            <p className="break-words text-lg font-semibold">
                              <span className="font-mono">{p.reference}</span>
                              {p.designation && <span className="font-normal"> · {p.designation}</span>}
                            </p>
                            {(robotPiece(p) || p.aRecommander || p.sousGarantie || p.garantieAuto || p.aFacturer) && (
                              <p className="mt-1 flex flex-wrap items-center gap-2">
                                {robotPiece(p) && <span className="rounded-full border-2 border-primary px-2.5 py-0.5 text-sm font-bold">{robotPiece(p)}</span>}
                                {p.aRecommander && <span className="rounded-full bg-destructive px-2.5 py-0.5 text-sm font-bold text-destructive-foreground">À commander</span>}
                                {p.aFacturer && <span className="rounded-full bg-warning px-2.5 py-0.5 text-sm font-bold text-warning-foreground">À facturer</span>}
                                <GarantiePiece piece={p} robot={robotPiece(p)} />
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className="whitespace-nowrap rounded-full bg-primary px-3 py-1 font-display text-lg font-bold text-primary-foreground tabular-nums">× {p.quantite}</span>
                            {p.reference.trim() && (
                              <button type="button" className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border-2 border-primary bg-card px-3 text-sm font-bold" aria-label={`Copier la référence ${p.reference}`} onClick={() => void copierReference(p.reference)}>
                                <ClipboardCopy className="size-4 shrink-0" aria-hidden />
                                Copier réf.
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {nombrePieces(i)} pièce{nombrePieces(i) > 1 ? "s" : ""} posée{nombrePieces(i) > 1 ? "s" : ""} au total.
                    </p>
                  </>
                )}
              </section>

              <EncadreAFacturer intervention={i} robot={robotPiece} />

              <div>
                <h3 className={TITRE}>Compte-rendu</h3>
                <p className="mt-0.5 whitespace-pre-line text-lg leading-snug">{cr.principal || "—"}</p>
              </div>
              {cr.complement && (
                <div>
                  <h3 className={TITRE}>Travaux effectués</h3>
                  <p className="mt-0.5 whitespace-pre-line text-lg leading-snug">{cr.complement}</p>
                </div>
              )}
              {i.remarques.trim() && (
                <div>
                  <h3 className={TITRE}>Remarques</h3>
                  <p className="mt-0.5 whitespace-pre-line text-lg leading-snug">{i.remarques}</p>
                </div>
              )}
              {mentionPresenceClient(i.clientPresent) && (
                <div>
                  <h3 className={TITRE}>Présence du client</h3>
                  <p className="mt-0.5 text-lg leading-snug">{mentionPresenceClient(i.clientPresent)}</p>
                </div>
              )}
              {i.photos.length > 0 && (
                <div>
                  <h3 className={TITRE}>Photos ({i.photos.length})</h3>
                  <div className="mt-1">
                    <PhotosIntervention chemins={i.photos} />
                  </div>
                </div>
              )}
            </div>
            <div className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-card p-4">
              <div className="grid gap-2">
                <button type="button" className="tap tap-outline w-full" onClick={() => void copier()} disabled={aCommander.length === 0} title={aCommander.length === 0 ? "Aucune pièce à commander sur ce rapport" : undefined}>
                  <ClipboardCopy className="size-6 shrink-0" aria-hidden />
                  Copier les pièces à commander
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <BoutonPdf intervention={i} fiche />
                <button type="button" className="tap tap-outline w-full" onClick={onFermer}>
                  Fermer
                </button>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
