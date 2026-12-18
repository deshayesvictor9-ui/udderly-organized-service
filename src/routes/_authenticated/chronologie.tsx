import { HorairesIntervention } from "@/components/horaires-intervention";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, Copy, Search, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import { BadgeAstreinte } from "@/components/astreinte";
import { BoutonMail, BoutonPdf } from "@/components/bouton-pdf";
import { DupliquerDialog } from "@/components/dupliquer-dialog";
import { Pastille } from "@/components/identite-technique";
import { Page } from "@/components/page";
import { PhotosIntervention } from "@/components/photos";
import { useStore } from "@/lib/store";
import { filtrerChronologie, formatDate, formatTemps, libelleIntervention, trierParDateDesc, type FiltresChronologie, type Intervention, type LigneSecretariat } from "@/lib/traite";

const DESCRIPTION = "Toutes les interventions de la concession, de la plus récente à la plus ancienne, avec filtres.";
const PAS = 30;

type Recherche = { q?: string; ferme?: string; equipement?: string; tech?: string; type?: string; astreinte?: boolean };
const texte = (v: unknown): string => (typeof v === "string" ? v : "");

export const Route = createFileRoute("/_authenticated/chronologie")({
  validateSearch: (s: Record<string, unknown>): Recherche => ({
    ...(texte(s["q"]) ? { q: texte(s["q"]) } : {}),
    ...(texte(s["ferme"]) ? { ferme: texte(s["ferme"]) } : {}),
    ...(texte(s["equipement"]) ? { equipement: texte(s["equipement"]) } : {}),
    ...(texte(s["tech"]) ? { tech: texte(s["tech"]) } : {}),
    ...(texte(s["type"]) ? { type: texte(s["type"]) } : {}),
    ...(s["astreinte"] === true || s["astreinte"] === "true" ? { astreinte: true } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Chronologie — Lait's Fix" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Chronologie — Lait's Fix" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Chronologie,
});

const TYPES = [
  { id: "", label: "Tous" },
  { id: "depannage", label: "Dépannage" },
  { id: "preventif", label: "Préventif" },
] as const;

function Chronologie() {
  const { interventions, equipements, fermes } = useStore();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const [visibles, setVisibles] = useState(PAS);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [aDupliquer, setADupliquer] = useState<Intervention | null>(null);

  const f: FiltresChronologie = {
    q: s.q ?? "",
    ferme: s.ferme ?? "",
    equipement: s.equipement ?? "",
    tech: s.tech ?? "",
    type: s.type === "depannage" || s.type === "preventif" ? s.type : "",
    astreinte: s.astreinte ?? false,
  };
  const cle = JSON.stringify(f);
  useEffect(() => setVisibles(PAS), [cle]);

  const maj = (patch: Partial<FiltresChronologie>) => {
    const n = { ...f, ...patch };
    // Changer de ferme retire le robot choisi s'il n'est pas sur cette ferme.
    if (patch.ferme !== undefined && n.equipement && equipements.find((e) => e.id === n.equipement)?.fermeId !== n.ferme) n.equipement = "";
    void navigate({
      to: ".",
      search: {
        ...(n.q ? { q: n.q } : {}),
        ...(n.ferme ? { ferme: n.ferme } : {}),
        ...(n.equipement ? { equipement: n.equipement } : {}),
        ...(n.tech ? { tech: n.tech } : {}),
        ...(n.type ? { type: n.type } : {}),
        ...(n.astreinte ? { astreinte: true } : {}),
      },
      replace: true,
    });
  };

  // La ferme se retrouve par l'équipement : intervention -> équipement -> ferme.
  const eqParId = new Map(equipements.map((e) => [e.id, e]));
  const fermeParId = new Map(fermes.map((x) => [x.id, x]));
  const toutes: LigneSecretariat[] = trierParDateDesc(interventions).map((i) => {
    const eq = eqParId.get(i.equipementId);
    const ferme = eq ? fermeParId.get(eq.fermeId) : undefined;
    return { i, equipement: eq?.nom ?? "—", ferme: ferme?.nom ?? "—", fermeId: ferme?.id ?? "" };
  });
  const lignes = filtrerChronologie(toutes, f);
  const techniciens = [...new Set(interventions.map((i) => i.technicien))].sort((a, b) => a.localeCompare(b));
  const robots = equipements.filter((e) => !f.ferme || e.fermeId === f.ferme);
  const filtre = f.q !== "" || f.ferme !== "" || f.equipement !== "" || f.tech !== "" || f.type !== "" || f.astreinte;
  const autresRobots = (i: Intervention) => {
    const eq = equipements.find((e) => e.id === i.equipementId);
    return equipements.some((e) => e.fermeId === eq?.fermeId && e.id !== i.equipementId);
  };
  const etiquette = "flex flex-col gap-1.5 font-semibold";

  return (
    <Page className="max-w-4xl">
      <h1 className="text-4xl font-bold leading-tight">Chronologie</h1>
      <p className="mt-1 text-lg text-muted-foreground">Toutes les interventions, de la plus récente à la plus ancienne.</p>

      <section className="panel mt-4 flex flex-col gap-4 p-4" aria-label="Filtres">
        <label className={etiquette}>
          Recherche
          <span className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" className="field pl-13 font-normal" value={f.q} onChange={(e) => maj({ q: e.target.value })} placeholder="Ferme, robot, pièce, texte…" />
          </span>
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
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
            Équipement / Robot
            <select className="field font-normal" value={f.equipement} onChange={(e) => maj({ equipement: e.target.value })}>
              <option value="">Tous les équipements</option>
              {robots.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                  {f.ferme ? "" : ` — ${fermes.find((x) => x.id === e.fermeId)?.nom ?? ""}`}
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
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Type d'intervention" className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <Pastille key={t.id} actif={f.type === t.id} onClick={() => maj({ type: t.id })}>
                {t.label}
              </Pastille>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={f.astreinte}
            onClick={() => maj({ astreinte: !f.astreinte })}
            className={
              "min-h-12 rounded-full border-2 px-4 py-1.5 font-display text-lg font-bold leading-tight focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring " +
              (f.astreinte ? "border-warning bg-warning text-warning-foreground" : "border-input bg-card text-foreground hover:bg-secondary")
            }
          >
            Astreinte uniquement
          </button>
          {filtre && (
            <button type="button" className="tap min-h-12 px-3 text-primary-text underline underline-offset-4" onClick={() => void navigate({ to: ".", search: {}, replace: true })}>
              <X className="size-5" aria-hidden />
              Effacer les filtres
            </button>
          )}
        </div>
      </section>

      <p className="mt-4 font-semibold" role="status">
        {lignes.length} intervention{lignes.length > 1 ? "s" : ""}
        {filtre && ` sur ${toutes.length}`}
      </p>
      {lignes.length === 0 && (
        <p className="panel mt-3 p-6 text-center text-lg">{toutes.length === 0 ? "Aucune intervention enregistrée pour l'instant." : "Aucune intervention ne correspond à ces filtres."}</p>
      )}

      <ol className="mt-3 flex flex-col gap-3">
        {lignes.slice(0, visibles).map(({ i, equipement, ferme }) => {
          const depannage = i.type === "depannage";
          const detail = ouverte === i.id;
          return (
            <li key={i.id} className="panel overflow-hidden">
              <button
                type="button"
                aria-expanded={detail}
                onClick={() => setOuverte(detail ? null : i.id)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-4 text-left hover:bg-secondary/60 focus-visible:outline-3 focus-visible:outline-ring"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-display text-2xl font-bold">{formatDate(i.date)}</span>
                    <span className={"rounded-full px-3 py-0.5 text-sm font-bold " + (depannage ? "bg-action text-action-foreground" : "bg-primary text-primary-foreground")}>
                      {libelleIntervention(i)}
                    </span>
                    <BadgeAstreinte intervention={i} />
                    {depannage && <span className="font-semibold">{formatTemps(i)}</span>}
                  </span>
                  <span className="mt-1 block truncate text-lg font-semibold">
                    {ferme} · {equipement}
                  </span>
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Wrench className="size-4 shrink-0" aria-hidden />
                    {i.technicien}
                  </span>
                  {!detail && <span className="mt-1 line-clamp-2 leading-snug">{depannage ? i.probleme || i.travaux : i.travaux}</span>}
                </span>
                <ChevronDown className={"mt-1 size-7 shrink-0 text-primary transition-transform " + (detail ? "rotate-180" : "")} aria-hidden />
              </button>
              {detail && (
                <div className="flex flex-col gap-3 border-t border-border p-4">
                  {depannage && i.probleme && (
                    <p className="leading-snug">
                      <span className="font-bold">Problème constaté : </span>
                      {i.probleme}
                    </p>
                  )}
                  <p className="leading-snug">
                    <span className="font-bold">Travaux effectués : </span>
                    {i.travaux || "—"}
                  </p>
                  {i.remarques && (
                    <p className="leading-snug">
                      <span className="font-bold">Remarques : </span>
                      {i.remarques}
                    </p>
                  )}
                  {i.pieces.length > 0 && (
                    <ul className="flex flex-col gap-1 border-t border-border pt-3">
                      {i.pieces.map((p, n) => (
                        <li key={n} className="flex flex-wrap items-center gap-x-2">
                          <span className="font-mono font-semibold">{p.reference}</span>
                          {p.designation && <span>· {p.designation}</span>}
                          <span className="text-muted-foreground">× {p.quantite}</span>
                          {p.aRecommander && <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground">À recommander</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {i.photos.length > 0 && <PhotosIntervention chemins={i.photos} />}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <BoutonPdf intervention={i} />
                    <BoutonMail intervention={i} />
                    <HorairesIntervention intervention={i} />
                    {autresRobots(i) && (
                      <button type="button" className="tap tap-outline w-full" onClick={() => setADupliquer(i)}>
                        <Copy className="size-6 shrink-0" aria-hidden />
                        Dupliquer sur un autre robot
                      </button>
                    )}
                    <Link to="/equipements/$equipementId" params={{ equipementId: i.equipementId }} className="tap tap-outline w-full">
                      Ouvrir la fiche du robot
                    </Link>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {lignes.length > visibles && (
        <button type="button" className="tap tap-outline mt-3 w-full" onClick={() => setVisibles((v) => v + PAS)}>
          Afficher plus ({lignes.length - visibles} restantes)
        </button>
      )}
      <DupliquerDialog intervention={aDupliquer} onOpenChange={(o) => !o && setADupliquer(null)} />
    </Page>
  );
}
