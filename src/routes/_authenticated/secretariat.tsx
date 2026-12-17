import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { ClipboardCopy, Search, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { BadgeAstreinte } from "@/components/astreinte";
import { BoutonMail, BoutonPdf } from "@/components/bouton-pdf";
import { Page } from "@/components/page";
import { BoutonPhotos } from "@/components/photos";
import { BadgeRappels } from "@/components/rappels";
import { useStore } from "@/lib/store";
import {
  aRecommander,
  filtrerLignes,
  formatDate,
  formatTemps,
  libelleIntervention,
  nombrePieces,
  textePieces,
  trierParDateDesc,
  type Intervention,
  type LigneSecretariat,
} from "@/lib/traite";

const DESCRIPTION = "Toutes les interventions récentes à saisir dans Codial, avec les pièces à recommander.";

const SANS_FILTRE = { q: "", ferme: "", tech: "", nonSaisis: false, aCommander: false };

const filtres = z.object({
  q: z.string().default("").catch(""),
  ferme: z.string().default("").catch(""),
  tech: z.string().default("").catch(""),
  nonSaisis: z.boolean().default(false).catch(false),
  aCommander: z.boolean().default(false).catch(false),
});

export const Route = createFileRoute("/_authenticated/secretariat")({
  validateSearch: filtres,
  search: { middlewares: [stripSearchParams(SANS_FILTRE)] },
  head: () => ({
    meta: [
      { title: "Secrétariat — Lait's Fix" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Secrétariat — Lait's Fix" },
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
  const vide = intervention.pieces.length === 0;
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

function Secretariat() {
  const { interventions, equipements, fermes, basculerCodial } = useStore();
  const f = Route.useSearch();
  const navigate = Route.useNavigate();
  const maj = (patch: Partial<typeof SANS_FILTRE>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  const toutes: LigneSecretariat[] = trierParDateDesc(interventions).map((i) => {
    const eq = equipements.find((e) => e.id === i.equipementId);
    const ferme = fermes.find((x) => x.id === eq?.fermeId);
    return { i, equipement: eq?.nom ?? "—", ferme: ferme?.nom ?? "—", fermeId: ferme?.id ?? "" };
  });
  const lignes = filtrerLignes(toutes, f);
  const techniciens = [...new Set(interventions.map((i) => i.technicien))].sort((a, b) => a.localeCompare(b));
  const restantes = interventions.filter((i) => !i.saisiCodial).length;
  const filtre = f.q !== "" || f.ferme !== "" || f.tech !== "" || f.nonSaisis || f.aCommander;

  const etiquette = "flex flex-col gap-1.5 font-semibold";
  const coche = "flex min-h-12 cursor-pointer items-center gap-3 font-semibold";

  return (
    <Page className="max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold">Secrétariat</h1>
          <p className="text-lg text-muted-foreground">Interventions récentes</p>
        </div>
        <p className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground">
          {restantes} à saisir dans Codial
        </p>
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
            <input type="checkbox" className="bigcheck" checked={f.nonSaisis} onChange={(e) => maj({ nonSaisis: e.target.checked })} />
            Uniquement non saisis dans Codial
          </label>
          <label className={coche}>
            <input type="checkbox" className="bigcheck" checked={f.aCommander} onChange={(e) => maj({ aCommander: e.target.checked })} />
            Uniquement avec pièces à recommander
          </label>
          {filtre && (
            <button type="button" className="tap min-h-12 px-3 text-primary underline underline-offset-4" onClick={() => maj(SANS_FILTRE)}>
              <X className="size-5" aria-hidden />
              Effacer les filtres
            </button>
          )}
        </div>
      </section>

      <p className="mt-4 font-semibold" role="status">
        {lignes.length} intervention{lignes.length > 1 ? "s" : ""} affichée{lignes.length > 1 ? "s" : ""}
        {filtre && ` sur ${toutes.length}`}
      </p>
      {lignes.length === 0 && (
        <p className="panel mt-3 p-6 text-center text-lg">
          {toutes.length === 0 ? "Aucune intervention enregistrée pour l'instant." : "Aucune intervention ne correspond à ces filtres."}
        </p>
      )}

      {/* Tableau pour écran PC */}
      {lignes.length > 0 && (
        <div className="panel mt-3 hidden overflow-x-auto lg:block">
          <table className="w-full border-collapse text-left text-base">
            <thead className="bg-primary text-primary-foreground">
              <tr>
                {["Date", "Ferme", "Équipement", "Type", "Temps", "Technicien", "Pièces", "Commande", "Actions", "Saisi dans Codial"].map((t) => (
                  <th key={t} scope="col" className="whitespace-nowrap px-3 py-3 font-display text-lg font-bold">
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map(({ i, equipement, ferme }) => (
                <tr key={i.id} className={"border-t border-border " + (i.saisiCodial ? "bg-muted/60 text-muted-foreground" : "hover:bg-secondary/60")}>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold">{formatDate(i.date)}</td>
                  <td className="px-3 py-3">{ferme}</td>
                  <td className="px-3 py-3">
                    {equipement}
                    <span className="mt-1 block empty:hidden">
                      <BadgeRappels equipementId={i.equipementId} equipement={equipement} />
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {libelleIntervention(i)}
                    <span className="mt-1 block empty:hidden">
                      <BadgeAstreinte intervention={i} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{formatTemps(i)}</td>
                  <td className="px-3 py-3">{i.technicien}</td>
                  <td className="px-3 py-3 text-center tabular-nums">{nombrePieces(i)}</td>
                  <td className="px-3 py-3">{aRecommander(i) && <BadgeRecommander />}</td>
                  <td className="px-3 py-3">
                    <div className="flex gap-2">
                      <BoutonPdf intervention={i} compact />
                      <BoutonMail intervention={i} compact />
                      <BoutonCopier intervention={i} compact />
                      <BoutonPhotos chemins={i.photos} compact />
                    </div>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      className="bigcheck align-middle"
                      checked={i.saisiCodial}
                      onChange={() => basculerCodial(i.id)}
                      aria-label={`Saisi dans Codial : ${formatDate(i.date)}, ${ferme}, ${equipement}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Cartes pour téléphone et tablette */}
      <ul className="mt-3 flex flex-col gap-3 lg:hidden">
        {lignes.map(({ i, equipement, ferme }) => (
          <li key={i.id} className={"panel p-4 " + (i.saisiCodial ? "bg-muted/60" : "")}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
              <BadgeAstreinte intervention={i} />
              {aRecommander(i) && <BadgeRecommander />}
              <BadgeRappels equipementId={i.equipementId} equipement={equipement} />
            </div>
            <p className="mt-1 text-lg font-semibold">
              {ferme} · {equipement}
            </p>
            <p className="text-muted-foreground">
              {i.type === "preventif" ? libelleIntervention(i) : `${libelleIntervention(i)} · ${formatTemps(i)}`} · {i.technicien} · {nombrePieces(i)} pièce{nombrePieces(i) > 1 ? "s" : ""}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <BoutonPdf intervention={i} />
              <BoutonMail intervention={i} />
              <BoutonCopier intervention={i} />
              <BoutonPhotos chemins={i.photos} />
            </div>
            <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 border-t border-border pt-3 font-semibold">
              <input type="checkbox" className="bigcheck" checked={i.saisiCodial} onChange={() => basculerCodial(i.id)} />
              Saisi dans Codial
            </label>
          </li>
        ))}
      </ul>
    </Page>
  );
}
