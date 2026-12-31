import { KitIntervention } from "@/components/contenu-kit";
import { ChargementInterventions } from "@/components/chargement-interventions";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { CheckCheck, ClipboardCopy, Eye, Search, ShoppingCart, X } from "lucide-react";
import { ActionCodial } from "@/components/action-codial";
import { useEffect, useRef, useState, useMemo } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { BadgeAstreinte } from "@/components/astreinte";
import { BadgeGarantie } from "@/components/garantie";
import { BoutonMail, BoutonPdf } from "@/components/bouton-pdf";
import { HistoriqueComplet } from "@/components/historique-complet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Page } from "@/components/page";
import { BoutonPhotos } from "@/components/photos";
import { BadgeRappels } from "@/components/rappels";
import { ResumeSecretariat } from "@/components/resume-secretariat";
import { useStore } from "@/lib/store";
import {
  aRecommander,
  aValiderCodial,
  confirmationGroupee,
  filtrerLignes,
  interventionSousGarantie,
  formatDate,
  formatTemps,
  libelleIntervention,
  horsConseil,
  nombrePieces,
  recapCommandes,
  textePieces,
  bilanFacturation,
  texteRecapCommandes,
  trierSaisisEnBas,
  trierParDateDesc,
  type Intervention,
  type LigneSecretariat,
  situerIntervention,
  aPieceMoinsUnAn,
  BADGE_PIECE_MOINS_UN_AN,
  aResaisir,
  BADGE_MODIFIE_APRES_SAISIE,
} from "@/lib/traite";

const DESCRIPTION = "Toutes les interventions récentes à saisir dans Codial, avec les pièces à recommander.";

const PAS = 50;

/** `historique` : afficher aussi les rapports déjà traités dans Codial (masqués par défaut). */
const SANS_FILTRE = { q: "", ferme: "", tech: "", historique: false, aCommander: false, garantie: false };

const filtres = z.object({
  q: z.string().default("").catch(""),
  ferme: z.string().default("").catch(""),
  tech: z.string().default("").catch(""),
  historique: z.boolean().default(false).catch(false),
  aCommander: z.boolean().default(false).catch(false),
  garantie: z.boolean().default(false).catch(false),
});

export const Route = createFileRoute("/_authenticated/secretariat")({
  validateSearch: filtres,
  search: { middlewares: [stripSearchParams(SANS_FILTRE)] },
  head: () => ({
    meta: [
      { title: "Secrétariat — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Secrétariat — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Secretariat,
});

function BadgeRecommander() {
  return (
    <span className="inline-block whitespace-nowrap rounded-full bg-destructive px-2.5 py-0.5 text-sm font-bold text-destructive-foreground">
      À recommander
    </span>
  );
}

function BoutonCopier({ intervention, compact }: { intervention: Intervention; compact?: boolean }) {
  const vide = intervention.pieces.length === 0 && !bilanFacturation(intervention).aFacturer;
  async function copier() {
    try {
      await navigator.clipboard.writeText(textePieces(intervention));
      toast.success("Pièces copiées dans le presse-papiers");
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copier()}
      disabled={vide}
      title={vide ? "Aucune pièce sur cette intervention" : undefined}
      className={compact ? "tap tap-outline min-h-11 whitespace-nowrap px-3 text-base" : "tap tap-outline w-full"}
    >
      <ClipboardCopy className={compact ? "size-5" : "size-6"} aria-hidden />
      Copier les pièces
    </button>
  );
}

function BadgeHistorique() {
  return <span className="inline-block whitespace-nowrap rounded-full border border-current px-2 py-0.5 text-xs font-semibold">Historique Codial</span>;
}

/** Panier groupé : toutes les pièces « À recommander » des rapports pas encore saisis, cumulées par référence, à copier en un clic. */
function RecapCommandes({ lignes }: { lignes: LigneSecretariat[] }) {
  const [ouvert, setOuvert] = useState(false);
  const recap = recapCommandes(lignes);
  const total = recap.reduce((n, l) => n + l.quantite, 0);
  async function copier() {
    try {
      await navigator.clipboard.writeText(texteRecapCommandes(recap));
      toast.success("Liste copiée dans le presse-papiers");
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }
  return (
    <>
      <button type="button" className="tap tap-outline min-h-12 px-4" onClick={() => setOuvert(true)}>
        <ShoppingCart className="size-6 shrink-0" aria-hidden />
        Récapitulatif commandes
        {recap.length > 0 && <span className="rounded-full bg-destructive px-2.5 py-0.5 text-sm font-bold text-destructive-foreground">{recap.length}</span>}
      </button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Récapitulatif commandes</DialogTitle>
            <DialogDescription className="text-base">
              Pièces « À recommander » des rapports pas encore saisis dans Codial, cumulées par référence
              {recap.length > 0 && ` : ${recap.length} référence${recap.length > 1 ? "s" : ""}, ${total} pièce${total > 1 ? "s" : ""}`}.
            </DialogDescription>
          </DialogHeader>
          {recap.length === 0 ? (
            <p className="panel p-6 text-center text-lg">Aucune pièce à recommander sur les rapports en attente.</p>
          ) : (
            <>
              <ul className="-mx-1 flex min-h-0 flex-1 flex-col divide-y divide-border overflow-y-auto px-1">
                {recap.map((l) => (
                  <li key={l.reference + "|" + l.designation} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-lg font-semibold">
                        <span className="font-mono">{l.reference || "(sans référence)"}</span>
                        {l.designation && <span className="font-normal"> · {l.designation}</span>}
                      </p>
                      <p className="break-words text-sm text-muted-foreground">{l.fermes.length > 0 ? l.fermes.join(", ") : "Ferme inconnue"}</p>
                    </div>
                    <span className="whitespace-nowrap rounded-full bg-primary px-3 py-1 font-display text-lg font-bold text-primary-foreground tabular-nums">× {l.quantite}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="tap tap-primary w-full shrink-0" onClick={() => void copier()}>
                <ClipboardCopy className="size-6 shrink-0" aria-hidden />
                Copier la liste
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Validation Codial groupée, volontairement en plusieurs gestes : cocher les rapports (mode à activer exprès),
 * relire la liste, puis retaper le nombre de rapports. Jamais de validation en un clic.
 */
function ValidationGroupee({ lignes, open, onOpenChange, onValidee }: { lignes: LigneSecretariat[]; open: boolean; onOpenChange: (o: boolean) => void; onValidee: () => void }) {
  const { validerCodialGroupe } = useStore();
  const [saisie, setSaisie] = useState("");
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    if (open) { setSaisie(""); versions.current = Object.fromEntries(lignes.map(l => [l.i.id, l.i.revision])); }
  }, [open]);
  const versions = useRef<Record<string, number | undefined>>({});
  const n = lignes.length;
  const pret = confirmationGroupee(saisie, n);
  async function valider() {
    if (!pret || envoi) return;
    setEnvoi(true);
    try {
      await validerCodialGroupe(Object.keys(versions.current), versions.current);
      toast.success(`${n} rapport${n > 1 ? "s" : ""} marqué${n > 1 ? "s" : ""} saisi${n > 1 ? "s" : ""} dans Codial`);
      onValidee();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "La validation groupée a échoué. Relisez la liste et réessayez.");
      onOpenChange(false);
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !envoi && onOpenChange(o)}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            Valider {n} rapport{n > 1 ? "s" : ""} dans Codial ?
          </DialogTitle>
          <DialogDescription className="text-base">Relisez la liste : ces rapports seront marqués « saisis » et quitteront les rapports à saisir.</DialogDescription>
        </DialogHeader>
        <ul className="-mx-1 flex min-h-0 flex-1 flex-col divide-y divide-border overflow-y-auto px-1">
          {lignes.map(({ i, ferme, equipement }) => (
            <li key={i.id} className="py-2">
              <span className="font-semibold">{formatDate(i.date)}</span> · {ferme} · {equipement}
              <span className="block text-sm text-muted-foreground">
                {libelleIntervention(i)} · {i.technicien} · {nombrePieces(i)} pièce{nombrePieces(i) > 1 ? "s" : ""}
              </span>
            </li>
          ))}
        </ul>
        <form
          className="flex shrink-0 flex-col gap-3 border-t border-border pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void valider();
          }}
        >
          <label className="flex flex-col gap-1.5 font-semibold">
            <span>
              Pour confirmer, tapez le nombre de rapports : <span className="font-display text-xl text-primary-text">{n}</span>
            </span>
            <input className="field font-normal" inputMode="numeric" autoComplete="off" value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Nombre de rapports" />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="tap tap-outline w-full" onClick={() => onOpenChange(false)} disabled={envoi}>
              Annuler
            </button>
            <button type="submit" className="tap tap-primary w-full" disabled={!pret || envoi}>
              <CheckCheck className="size-6 shrink-0" aria-hidden />
              {envoi ? "Enregistrement…" : "Confirmer la saisie"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Secretariat() {
  const { interventions: chargees, interventionsEnChargement, interventionsEnErreur, tousEquipements, fermes, basculerCodial, profil } = useStore();
  // Les conseils de performance ne passent jamais par la saisie Codial.
  const interventions = useMemo(() => horsConseil(chargees), [chargees]);
  const f = Route.useSearch();
  const navigate = Route.useNavigate();
  const maj = (patch: Partial<typeof SANS_FILTRE>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  // La ferme se retrouve par l'équipement : intervention -> équipement -> ferme.
  const eqParId = new Map(tousEquipements.map((e) => [e.id, e]));
  const fermeParId = new Map(fermes.map((x) => [x.id, x]));
  const toutes: LigneSecretariat[] = trierParDateDesc(interventions).map((i) => {
    // Hors robot : la ferme est portée par l'intervention elle-même.
    const lieu = situerIntervention(i, eqParId, fermeParId);
    return { i, equipement: lieu.equipement, ferme: lieu.fermeNom, fermeId: lieu.fermeId, garantie: interventionSousGarantie(i, lieu.eq) || aPieceMoinsUnAn(i) };
  });
  // Les rapports encore à saisir restent toujours en haut, les saisis descendent tout en bas.
  // Les rapports déjà traités (dont l'historique importé) restent masqués tant que l'interrupteur n'est pas activé.
  const lignes = trierSaisisEnBas(filtrerLignes(toutes, { ...f, nonSaisis: !f.historique }));
  const [visibles, setVisibles] = useState(PAS);
  const cle = JSON.stringify(f);
  useEffect(() => setVisibles(PAS), [cle]);
  const affichees = lignes.slice(0, visibles);
  const [demande, setDemande] = useState<LigneSecretariat | null>(null);
  // Résumé lu dans l'application (sans PDF) : retrouvé par son identifiant pour suivre la saisie Codial en direct.
  const [resumeId, setResumeId] = useState<string | null>(null);
  const resumeOuvert = useRef<LigneSecretariat | null>(null);
  const resume = resumeId ? (toutes.find((l) => l.i.id === resumeId) ?? null) : null;
  const ouvrirResume = (id: string) => { resumeOuvert.current = toutes.find(l => l.i.id === id) ?? null; setResumeId(id); };
  // Validation groupée : les cases n'apparaissent qu'une fois le mode activé ; seuls les rapports affichés et en attente comptent.
  const [groupe, setGroupe] = useState(false);
  const [coches, setCoches] = useState<string[]>([]);
  const [confirmation, setConfirmation] = useState(false);
  const choisis = groupe ? aValiderCodial(coches, affichees) : [];
  const cochables = affichees.filter((l) => !l.i.saisiCodial);
  const cocher = (id: string, oui: boolean) => setCoches((prev) => (oui ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  const quitterGroupe = () => {
    setGroupe(false);
    setCoches([]);
    setConfirmation(false);
  };
  const caseGroupe = (l: LigneSecretariat) => (
    <input
      type="checkbox"
      className="bigcheck"
      aria-label={`Sélectionner le rapport du ${formatDate(l.i.date)}, ${l.ferme}, ${l.equipement}`}
      checked={coches.includes(l.i.id)}
      onChange={(e) => cocher(l.i.id, e.target.checked)}
    />
  );
  const techniciens = [...new Set(interventions.map((i) => i.technicien))].sort((a, b) => a.localeCompare(b));
  const restantes = interventions.filter((i) => !i.saisiCodial).length;
  const traitees = interventions.length - restantes;
  const base = f.historique ? toutes.length : restantes;
  const filtre = f.q !== "" || f.ferme !== "" || f.tech !== "" || f.aCommander || f.garantie;

  const etiquette = "flex flex-col gap-1.5 font-semibold";
  const coche = "flex min-h-12 cursor-pointer items-center gap-3 font-semibold";

  if (interventionsEnChargement || interventionsEnErreur) return <ChargementInterventions titre="Secrétariat" />;

  return (
    <Page className="max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold">Secrétariat</h1>
          <p className="text-lg text-muted-foreground">{f.historique ? "Tous les rapports, historique Codial compris" : "Rapports à saisir dans Codial"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <RecapCommandes lignes={toutes} />
          {!profil.inspection && (
            <button type="button" aria-pressed={groupe} className={"tap min-h-12 px-4 " + (groupe ? "tap-primary" : "tap-outline")} onClick={() => (groupe ? quitterGroupe() : setGroupe(true))}>
              <CheckCheck className="size-6 shrink-0" aria-hidden />
              {groupe ? "Quitter la validation groupée" : "Validation groupée"}
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={f.historique}
            onClick={() => maj({ historique: !f.historique })}
            className="flex min-h-12 items-center gap-3 rounded-full border-2 border-input bg-card px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span aria-hidden className={"relative h-7 w-12 shrink-0 rounded-full transition-colors " + (f.historique ? "bg-primary" : "bg-muted-foreground/40")}>
              <span className={"absolute top-1 size-5 rounded-full bg-white transition-all " + (f.historique ? "left-6" : "left-1")} />
            </span>
            Déjà traitées / Historique Codial
          </button>
          <p className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground">
            {restantes} à saisir dans Codial
          </p>
        </div>
      </div>

      <section className="panel mt-5 p-4" aria-label="Filtres">
        <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
          <label className={etiquette}>
            Recherche
            <span className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                className="field pl-13 font-normal"
                value={f.q}
                onChange={(e) => maj({ q: e.target.value })}
                placeholder="Ferme, équipement, pièce, texte…"
              />
            </span>
          </label>
          <label className={etiquette}>
            Ferme
            <select className="field font-normal" value={f.ferme} onChange={(e) => maj({ ferme: e.target.value })}>
              <option value="">Toutes les fermes</option>
              {fermes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nom}
                </option>
              ))}
            </select>
          </label>
          <label className={etiquette}>
            Technicien
            <select className="field font-normal" value={f.tech} onChange={(e) => maj({ tech: e.target.value })}>
              <option value="">Tous les techniciens</option>
              {techniciens.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-1">
          <label className={coche}>
            <input type="checkbox" className="bigcheck" checked={f.aCommander} onChange={(e) => maj({ aCommander: e.target.checked })} />
            Uniquement avec pièces à recommander
          </label>
          <label className={coche}>
            <input type="checkbox" className="bigcheck" checked={f.garantie} onChange={(e) => maj({ garantie: e.target.checked })} />
            Sous garantie uniquement
          </label>
          {filtre && (
            <button type="button" className="tap min-h-12 px-3 text-primary underline underline-offset-4" onClick={() => maj(SANS_FILTRE)}>
              <X className="size-5" aria-hidden />
              Effacer les filtres
            </button>
          )}
        </div>
      </section>

      {/* Les rapports à saisir sont tous chargés, quelle que soit leur date ; les archives servent à l'historique Codial. */}
      <HistoriqueComplet />

      <p className="mt-4 font-semibold" role="status">
        {lignes.length} intervention{lignes.length > 1 ? "s" : ""} affichée{lignes.length > 1 ? "s" : ""}
        {filtre && ` sur ${base}`}
      </p>
      {lignes.length === 0 && (
        <p className="panel mt-3 p-6 text-center text-lg">
          {toutes.length === 0
            ? "Aucune intervention enregistrée pour l'instant."
            : base === 0
              ? `Aucun rapport à saisir dans Codial. Activez « Déjà traitées / Historique Codial » pour revoir les ${traitees} rapports déjà traités.`
              : "Aucune intervention ne correspond à ces filtres."}
        </p>
      )}

      {/* Tableau pour écran PC */}
      {lignes.length > 0 && (
        <div className="panel mt-3 hidden overflow-x-auto lg:block">
          <table className="w-full border-collapse text-left text-base">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                <th scope="col" className="whitespace-nowrap px-3 py-3 font-display text-lg font-bold">
                  Codial
                </th>
                {["PDF", "Copier les pièces", "Résumé"].map((t) => (
                  <th key={t} scope="col" className="whitespace-nowrap px-3 py-3 font-display text-lg font-bold">{t}</th>
                ))}
                {groupe && (
                  <th scope="col" className="px-3 py-3">
                    <span className="sr-only">Sélection</span>
                  </th>
                )}
                {["Date", "Ferme", "Équipement", "Type", "Temps", "Technicien", "Pièces", "Commande", "Actions"].map((t) => (
                  <th key={t} scope="col" className="whitespace-nowrap px-3 py-3 font-display text-lg font-bold">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {affichees.map(({ i, equipement, ferme, garantie }) => (
                <tr key={i.id} className={"border-t border-border " + (i.saisiCodial ? "bg-muted text-muted-foreground [&>td:not(:first-child)]:opacity-40 focus-within:[&>td]:opacity-100" : coches.includes(i.id) && groupe ? "bg-secondary" : "hover:bg-secondary/60")}>
                  <td className="px-3 py-3">
                    <ActionCodial saisi={i.saisiCodial} onDemander={() => setDemande({ i, equipement, ferme, fermeId: "" })} compact lectureSeule={Boolean(profil.inspection)} />
                  </td>
                  <td className="px-3 py-3"><BoutonPdf intervention={i} compact /></td>
                  <td className="px-3 py-3"><BoutonCopier intervention={i} compact /></td>
                  <td className="px-3 py-3">
                    <button type="button" className="tap tap-primary min-h-11 whitespace-nowrap px-3 text-base" onClick={() => ouvrirResume(i.id)} aria-label={`Voir le résumé du rapport du ${formatDate(i.date)}, ${ferme}, ${equipement}`}>
                      <Eye className="size-5" aria-hidden />
                      Voir le résumé
                    </button>
                  </td>
                  {groupe && <td className="px-3 py-3">{!i.saisiCodial && caseGroupe({ i, equipement, ferme, fermeId: "" })}</td>}
                  <td className="whitespace-nowrap px-3 py-3 font-semibold">
                    <button type="button" className="underline decoration-dotted underline-offset-4 hover:text-primary-text focus-visible:outline-3 focus-visible:outline-ring" onClick={() => ouvrirResume(i.id)} title="Voir le résumé">
                      {formatDate(i.date)}
                    </button>
                    {i.saisiCodial && (
                      <span className="mt-1 block font-normal">
                        <BadgeHistorique />
                      </span>
                    )}
                    {aResaisir(i) && <span className="mt-1 block font-normal"><span className="inline-block whitespace-nowrap rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-warning-foreground">{BADGE_MODIFIE_APRES_SAISIE}</span></span>}
                  </td>
                  <td className="px-3 py-3">{ferme}</td>
                  <td className="px-3 py-3">
                    {equipement}
                    {garantie && <span className="mt-1 block">{i.saisiCodial ? <span className="text-sm">Garantie</span> : <BadgeGarantie />}</span>}
                    {aPieceMoinsUnAn(i) && <span className="mt-1 block">{i.saisiCodial ? <span className="text-sm">{BADGE_PIECE_MOINS_UN_AN}</span> : <BadgeGarantie>{BADGE_PIECE_MOINS_UN_AN}</BadgeGarantie>}</span>}
                    {!i.saisiCodial && (
                      <span className="mt-1 block empty:hidden">
                        {i.equipementId && <BadgeRappels equipementId={i.equipementId} equipement={equipement} />}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {libelleIntervention(i)}
                    <KitIntervention intervention={i} />
                    {!i.saisiCodial && (
                      <span className="mt-1 block empty:hidden">
                        <BadgeAstreinte intervention={i} />
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{formatTemps(i)}</td>
                  <td className="px-3 py-3">{i.technicien}</td>
                  <td className="px-3 py-3 text-center tabular-nums">{nombrePieces(i)}</td>
                  <td className="px-3 py-3">{aRecommander(i) && (i.saisiCodial ? <span className="text-sm">À recommander</span> : <BadgeRecommander />)}</td>
                  <td className="px-3 py-3">
                    <div className="flex gap-2">
                      <BoutonMail intervention={i} compact />
                      <BoutonPhotos chemins={i.photos} compact />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Cartes pour téléphone et tablette */}
      <ul className="mt-3 flex flex-col gap-3 lg:hidden">
        {affichees.map(({ i, equipement, ferme, garantie }) => (
          <li key={i.id} className={"panel p-4 " + (i.saisiCodial ? "bg-muted text-muted-foreground [&>*:not(:first-child)]:opacity-40 focus-within:[&>*]:opacity-100" : "")}>
            <div className="mb-2">
              <ActionCodial saisi={i.saisiCodial} onDemander={() => setDemande({ i, equipement, ferme, fermeId: "" })} lectureSeule={Boolean(profil.inspection)} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {groupe && !i.saisiCodial && caseGroupe({ i, equipement, ferme, fermeId: "" })}
              <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
              {i.saisiCodial && <BadgeHistorique />}
              {aResaisir(i) && <span className="inline-block whitespace-nowrap rounded-full bg-warning px-2 py-0.5 text-xs font-bold text-warning-foreground">{BADGE_MODIFIE_APRES_SAISIE}</span>}
              {!i.saisiCodial && (
                <>
                  <BadgeAstreinte intervention={i} />
                  {aRecommander(i) && <BadgeRecommander />}
                  {garantie && <BadgeGarantie />}
                  {aPieceMoinsUnAn(i) && <BadgeGarantie>{BADGE_PIECE_MOINS_UN_AN}</BadgeGarantie>}
                  {i.equipementId && <BadgeRappels equipementId={i.equipementId} equipement={equipement} />}
                </>
              )}
            </div>
            <p className="mt-1 text-lg font-semibold">
              {ferme} · {equipement}
            </p>
            <p className="text-muted-foreground">
              {i.type === "preventif" ? libelleIntervention(i) : `${libelleIntervention(i)} · ${formatTemps(i)}`} · {i.technicien} · {nombrePieces(i)} pièce{nombrePieces(i) > 1 ? "s" : ""}
            </p>
            <KitIntervention intervention={i} />
            <button type="button" className="tap tap-primary mt-3 w-full" onClick={() => ouvrirResume(i.id)}>
              <Eye className="size-6 shrink-0" aria-hidden />
              Voir le résumé
            </button>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <BoutonPdf intervention={i} />
              <BoutonMail intervention={i} />
              <BoutonCopier intervention={i} />
              <BoutonPhotos chemins={i.photos} />
            </div>
          </li>
        ))}
      </ul>

      {lignes.length > visibles && (
        <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS)}>
          Afficher plus ({lignes.length - visibles} restantes)
        </button>
      )}

      {/* Barre collée en bas de l'écran pendant que la liste défile. */}
      {groupe && (
        <section aria-label="Validation groupée" className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mt-3 rounded-xl border-2 border-primary bg-card p-4 shadow-fab lg:bottom-4">
          <p className="font-semibold leading-snug" role="status">
            Validation groupée : cochez les rapports déjà saisis dans Codial, puis validez. {choisis.length} rapport{choisis.length > 1 ? "s" : ""} coché{choisis.length > 1 ? "s" : ""} sur {cochables.length} affiché{cochables.length > 1 ? "s" : ""}.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-[auto_auto_minmax(0,1fr)]">
            <button type="button" className="tap tap-outline min-h-12 px-4 text-lg" disabled={cochables.length === 0} onClick={() => setCoches(cochables.map((l) => l.i.id))}>
              Tout cocher
            </button>
            <button type="button" className="tap tap-outline min-h-12 px-4 text-lg" disabled={choisis.length === 0} onClick={() => setCoches([])}>
              Tout décocher
            </button>
            <button type="button" className="tap tap-primary min-h-12 px-4" disabled={choisis.length === 0} onClick={() => setConfirmation(true)}>
              <CheckCheck className="size-6 shrink-0" aria-hidden />
              Valider {choisis.length > 0 ? `les ${choisis.length} ` : ""}dans Codial…
            </button>
          </div>
        </section>
      )}

      <ValidationGroupee lignes={choisis} open={confirmation && choisis.length > 0} onOpenChange={setConfirmation} onValidee={quitterGroupe} />

      <ResumeSecretariat ligne={resume} onFermer={() => setResumeId(null)} onDemanderCodial={(ligne) => setDemande(resumeOuvert.current?.i.id === ligne.i.id ? resumeOuvert.current : ligne)} lectureSeule={Boolean(profil.inspection)} />

      <AlertDialog open={demande !== null} onOpenChange={(o) => !o && setDemande(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">
              {demande?.i.saisiCodial ? "Annuler la saisie Codial et remettre ce rapport en attente ?" : "Confirmer la saisie dans Codial ?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-left text-base text-foreground">
                <dt className="text-muted-foreground">Ferme</dt>
                <dd className="font-semibold">{demande?.ferme}</dd>
                <dt className="text-muted-foreground">Équipement</dt>
                <dd className="font-semibold">{demande?.equipement}</dd>
                <dt className="text-muted-foreground">Date</dt>
                <dd className="font-semibold">{demande ? formatDate(demande.i.date) : ""}</dd>
                <dt className="text-muted-foreground">Pièces</dt>
                <dd className="font-semibold">{demande ? nombrePieces(demande.i) : 0}</dd>
              </dl>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className={"tap " + (demande?.i.saisiCodial ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : "tap-primary")}
              onClick={() => {
                if (demande) void basculerCodial(demande.i.id, demande.i).catch(e => toast.error(e instanceof Error ? e.message : "La validation Codial a échoué. Réessayez."));
                setDemande(null);
              }}
            >
              {demande?.i.saisiCodial ? "Remettre en attente" : "Confirmer la saisie"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
