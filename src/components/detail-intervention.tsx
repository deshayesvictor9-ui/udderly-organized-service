import { BadgeGeneration } from "@/components/identite-technique";
import { KitIntervention } from "@/components/contenu-kit";
import { Link } from "@tanstack/react-router";
import { ChevronRight, Copy, Wrench } from "lucide-react";
import { useRef, useState } from "react";
import { BadgeAstreinte } from "@/components/astreinte";
import { BadgeType, StatutMailConseil } from "@/components/badge-type";
import { BoutonMail, BoutonPdf } from "@/components/bouton-pdf";
import { DupliquerDialog } from "@/components/dupliquer-dialog";
import { EncadreAFacturer } from "@/components/facturation";
import { BadgeGarantie, GarantiePiece } from "@/components/garantie";
import { HorairesIntervention } from "@/components/horaires-intervention";
import { BoutonModifierIntervention } from "@/components/modifier-intervention";
import { PhotosIntervention } from "@/components/photos";
import { BoutonRapportClient } from "@/components/rapport-mail";
import { BoutonSupprimerIntervention } from "@/components/suppressions";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useStore } from "@/lib/store";
import { aPieceMoinsUnAn, aResaisir, AUTRE_EQUIPEMENT, BADGE_MODIFIE_APRES_SAISIE, compteRendu, mentionPresenceClient, fermeIdDe, nomEquipementDe, robotDePiece, robotsDe, formatDate, formatTemps, interventionSousGarantie, estConseil, type Intervention } from "@/lib/traite";

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{titre}</h3>
      <div className="mt-0.5 whitespace-pre-line text-lg leading-snug">{children}</div>
    </div>
  );
}

/**
 * Détail complet d'une intervention dans un panneau latéral : la liste d'où l'on vient reste en place derrière
 * (filtres et défilement intacts). `interventionId` null = panneau fermé.
 */
export function DetailIntervention({ interventionId, onFermer, parmi }: { interventionId: string | null; onFermer: () => void; /** Liste où chercher l'intervention (historique complet d'une fiche) ; à défaut, les interventions chargées. */ parmi?: Intervention[] }) {
  const { interventions, equipements, tousEquipements, fermes } = useStore();
  const [aDupliquer, setADupliquer] = useState<Intervention | null>(null);
  const trouvee = interventionId ? ((parmi ?? interventions).find((x) => x.id === interventionId) ?? null) : null;
  // Le contenu reste affiché pendant l'animation de fermeture.
  const derniere = useRef<Intervention | null>(null);
  if (trouvee) derniere.current = trouvee;
  const i = trouvee ?? derniere.current;
  const eq = i?.equipementId ? tousEquipements.find((e) => e.id === i.equipementId) : undefined;
  // Hors robot : la ferme est portée par l'intervention.
  const fermeId = i ? fermeIdDe(i, eq) : null;
  const ferme = fermeId ? fermes.find((f) => f.id === fermeId) : undefined;
  const nomDe = (id: string) => tousEquipements.find((e) => e.id === id)?.nom;
  const nomEq = i ? nomEquipementDe(i, eq, nomDe) : "—";
  // Tous les robots de l'intervention, pour ouvrir la fiche de chacun.
  const robots = i ? robotsDe(i).flatMap((id) => tousEquipements.filter((e) => e.id === id)) : [];
  /** Nom du robot d'une pièce, affiché seulement quand l'intervention en concerne plusieurs. */
  const robotPiece = (p: Intervention["pieces"][number]) => {
    if (!i || (robots.length < 2 && !(robots.length === 1 && i.autreLibelle?.trim()))) return "";
    const id = robotDePiece(p, i);
    return id === undefined ? "" : id === null ? AUTRE_EQUIPEMENT : (nomDe(id) ?? "");
  };
  const autresRobots = fermeId ? equipements.some((e) => e.fermeId === fermeId && e.id !== eq?.id) : false;
  const depannage = i?.type === "depannage";
  const garantie = i ? interventionSousGarantie(i, eq) || aPieceMoinsUnAn(i) : false;

  return (
    <>
      <Sheet open={trouvee !== null} onOpenChange={(o) => !o && onFermer()}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-xl [&>button]:text-primary-foreground [&>button]:opacity-100 [&>button_svg]:size-6">
          {i && (
            <>
              <SheetHeader className="bg-primary p-5 pr-14 text-left text-primary-foreground">
                <SheetTitle className="font-display text-3xl font-bold text-primary-foreground">Intervention du {formatDate(i.date)}</SheetTitle>
                <SheetDescription className="text-lg text-primary-foreground/90">
                  {ferme?.nom ?? "—"} · {nomEq}
                </SheetDescription>
              </SheetHeader>
              <div className="flex flex-1 flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <BadgeType intervention={i} />
                  <BadgeAstreinte intervention={i} />
                  {garantie && <BadgeGarantie />}
                  {estConseil(i) ? (
                    <StatutMailConseil intervention={i} />
                  ) : (
                    <span className={"rounded-full border-2 px-3 py-0.5 text-sm font-bold " + (i.saisiCodial ? "border-border text-muted-foreground" : "border-warning text-foreground")}>
                      {i.saisiCodial ? "Saisi dans Codial" : "À saisir dans Codial"}
                    </span>
                  )}
                  {aResaisir(i) && <span className="rounded-full bg-warning px-3 py-0.5 text-sm font-bold text-warning-foreground">{BADGE_MODIFIE_APRES_SAISIE}</span>}
                </div>
                <KitIntervention intervention={i} detail />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <div>
                    <dt className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Ferme</dt>
                    <dd className="text-lg font-semibold leading-snug">{ferme?.nom ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Robot / équipement</dt>
                    <dd className="text-lg font-semibold leading-snug">
                      {nomEq}
                      {robots.filter((r) => r.categorie === "Station de traite").map((r) => (
                        <BadgeGeneration key={r.id} equipement={r} nom={robots.length > 1 ? r.nom : undefined} />
                      ))}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Technicien</dt>
                    <dd className="flex items-center gap-1.5 text-lg font-semibold leading-snug">
                      <Wrench className="size-4 shrink-0" aria-hidden />
                      {i.technicien}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Durée</dt>
                    <dd className="text-lg font-semibold leading-snug">
                      {i.dureeMinutes ? formatTemps({ type: "depannage", dureeMinutes: i.dureeMinutes }) : "Non renseignée"}
                      {i.heureDebut && i.heureFin && <span className="font-normal text-muted-foreground"> · {i.heureDebut.slice(0, 5)}–{i.heureFin.slice(0, 5)}</span>}
                    </dd>
                  </div>
                </dl>
                <Bloc titre={estConseil(i) ? "Conseils effectués" : "Compte-rendu / Travaux effectués"}>{compteRendu(i).principal || "—"}</Bloc>
                {compteRendu(i).complement && <Bloc titre="Travaux effectués">{compteRendu(i).complement}</Bloc>}
                {!estConseil(i) && <Bloc titre="Remarques">{i.remarques || "—"}</Bloc>}
                {mentionPresenceClient(i.clientPresent) && <Bloc titre="Présence du client">{mentionPresenceClient(i.clientPresent)}</Bloc>}
                {!estConseil(i) && <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Pièces posées ({i.pieces.length})</h3>
                  {i.pieces.length === 0 ? (
                    <p className="mt-0.5 text-lg">Aucune pièce.</p>
                  ) : (
                    <ul className="mt-1 flex flex-col gap-1">
                      {i.pieces.map((p, n) => (
                        <li key={n} className="flex flex-wrap items-center gap-x-2">
                          <span className="font-mono font-semibold">{p.reference}</span>
                          {p.designation && <span>· {p.designation}</span>}
                          <span className="text-muted-foreground">× {p.quantite}</span>
                          {robotPiece(p) && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold">{robotPiece(p)}</span>}
                          {p.aRecommander && <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">À recommander</span>}
                          {p.aFacturer && <span className="rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-warning-foreground">À facturer</span>}
                          <GarantiePiece piece={p} robot={robotPiece(p)} libelle="Passe en garantie — à conserver" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>}
                {!estConseil(i) && <EncadreAFacturer intervention={i} robot={robotPiece} />}
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Photos ({i.photos.length})</h3>
                  {i.photos.length === 0 ? <p className="mt-0.5 text-lg">Aucune photo.</p> : <div className="mt-1"><PhotosIntervention chemins={i.photos} /></div>}
                </div>
                <div className="mt-2 flex flex-col gap-2 border-t border-border pt-4">
                  <BoutonModifierIntervention intervention={i} />
                  {!estConseil(i) && <BoutonPdf intervention={i} fiche />}
                  <BoutonRapportClient intervention={i} />
                  {!estConseil(i) && <BoutonMail intervention={i} />}
                  {!estConseil(i) && <HorairesIntervention intervention={i} />}
                  {autresRobots && !estConseil(i) && (
                    <button type="button" className="tap tap-outline w-full" onClick={() => setADupliquer(i)}>
                      <Copy className="size-6 shrink-0" aria-hidden />
                      Dupliquer sur un autre robot
                    </button>
                  )}
                  <BoutonSupprimerIntervention intervention={i} onSupprimee={onFermer} equipementNom={nomEq} />
                  {robots.map((robot) => (
                    <Link
                      key={robot.id}
                      to="/equipements/$equipementId"
                      params={{ equipementId: robot.id }}
                      className="flex min-h-12 items-center justify-center gap-1 font-semibold text-primary-text underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-ring"
                    >
                      {robots.length > 1 ? `Ouvrir la fiche de ${robot.nom}` : "Ouvrir la fiche du robot"}
                      <ChevronRight className="size-5" aria-hidden />
                    </Link>
                  ))}
                </div>
              </div>
              <div className="sticky bottom-0 border-t border-border bg-card p-4">
                <button type="button" className="tap tap-primary w-full" onClick={onFermer}>
                  Fermer
                </button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
      <DupliquerDialog intervention={aDupliquer} onOpenChange={(o) => !o && setADupliquer(null)} />
    </>
  );
}
