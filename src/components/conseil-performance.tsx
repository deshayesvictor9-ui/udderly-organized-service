// Onglet « Conseil de performance » : les conseils de la concession, classés par ferme, avec filtres et aperçu du
// compte-rendu envoyé au client.
import { Eye, Search, Sprout, X } from "lucide-react";
import { useState } from "react";
import { StatutMailConseil } from "@/components/badge-type";
import { DetailIntervention } from "@/components/detail-intervention";
import { Page } from "@/components/page";
import { BoutonRapportClient } from "@/components/rapport-mail";
import { ChampDateBorne } from "@/components/stats/champ-date";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { htmlConseil } from "@/lib/rapport-mail";
import { useConseils, useEnvoisMail, useStore } from "@/lib/store";
import { compteRendu, conseilsParFerme, formatDate, formatTemps, nomEquipementDe, type FiltresConseils, type Intervention } from "@/lib/traite";

const VIDE: FiltresConseils = { ferme: "", robot: "", q: "", du: "", au: "" };

export function ConseilPerformance() {
  const { profil, fermes, tousEquipements, concession } = useStore();
  const q = useConseils();
  const envois = useEnvoisMail();
  const [f, setF] = useState<FiltresConseils>(VIDE);
  const [detail, setDetail] = useState<string | null>(null);
  const [apercu, setApercu] = useState<Intervention | null>(null);
  const maj = (patch: Partial<FiltresConseils>) => setF((p) => ({ ...p, ...patch }));

  const tous = q.data ?? [];
  const groupes = conseilsParFerme(tous, tousEquipements, fermes, f);
  const total = groupes.reduce((n, g) => n + g.conseils.length, 0);
  const robots = f.ferme ? tousEquipements.filter((e) => e.fermeId === f.ferme) : [];
  const filtre = Object.values(f).some(Boolean);
  const nomDe = (i: Intervention) => nomEquipementDe(i, null, (id) => tousEquipements.find((e) => e.id === id)?.nom);

  const htmlApercu = () => {
    if (!apercu) return "";
    const ferme = fermes.find((x) => x.id === apercu.fermeId);
    return htmlConseil({ concession: concession.nom, ferme: ferme?.nom ?? "", ville: ferme?.commune ?? "", robots: nomDe(apercu), date: apercu.date, dureeMinutes: apercu.dureeMinutes, conseils: compteRendu(apercu).principal, conseiller: apercu.technicien });
  };

  return (
    <Page className="max-w-4xl">
      <h1 className="flex items-center gap-2 text-3xl font-bold leading-tight">
        <Sprout className="size-8 shrink-0 text-success" aria-hidden />
        Conseil de performance
      </h1>
      {profil.conseil?.inactif && (
        <p role="alert" className="panel mt-3 border-2 border-warning p-4 font-semibold">
          Module pas encore activé : exécutez le script SQL « six-ameliorations » dans Supabase.
        </p>
      )}

      <section className="panel mt-4 flex flex-col gap-3 p-4" aria-label="Filtres">
        <label className="flex flex-col gap-1 font-semibold">
          Recherche
          <span className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" className="field pl-12 font-normal" value={f.q} onChange={(e) => maj({ q: e.target.value })} placeholder="Ferme, robot, conseil…" />
          </span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 font-semibold">
            Ferme
            <select className="field font-normal" value={f.ferme} onChange={(e) => maj({ ferme: e.target.value, robot: "" })}>
              <option value="">Toutes les fermes</option>
              {fermes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nom}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Robot
            <select className="field font-normal" value={f.robot} disabled={!f.ferme} onChange={(e) => maj({ robot: e.target.value })}>
              <option value="">{f.ferme ? "Tous les robots" : "Choisissez une ferme"}</option>
              {robots.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nom}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Du
            <ChampDateBorne valeur={f.du} onValide={(du) => maj({ du })} />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            Au
            <ChampDateBorne valeur={f.au} onValide={(au) => maj({ au })} />
          </label>
        </div>
        {filtre && (
          <button type="button" className="tap min-h-12 self-start px-3 text-primary-text underline underline-offset-4" onClick={() => setF(VIDE)}>
            <X className="size-5" aria-hidden />
            Effacer les filtres
          </button>
        )}
      </section>

      {q.isPending && <p role="status" className="panel mt-3 p-4 text-muted-foreground">Chargement des conseils…</p>}
      {q.isError && (
        <div role="alert" className="panel mt-3 flex flex-col gap-2 p-4">
          <p className="font-semibold">Les conseils n'ont pas pu être chargés. Vérifiez le réseau.</p>
          <button type="button" className="tap tap-outline" onClick={() => void q.refetch()}>
            Réessayer
          </button>
        </div>
      )}
      {q.isSuccess && (
        <p role="status" className="mt-3 font-semibold">
          {total} conseil{total > 1 ? "s" : ""}
          {filtre && ` sur ${tous.length}`}
        </p>
      )}
      {q.isSuccess && total === 0 && <p className="panel mt-3 p-6 text-center text-lg">{tous.length === 0 ? "Aucun conseil de performance pour l'instant." : "Aucun conseil ne correspond à ces filtres."}</p>}

      {groupes.map((g) => (
        <section key={g.fermeId} className="mt-5" aria-label={g.fermeNom}>
          <h2 className="text-2xl font-bold">
            {g.fermeNom} <span className="text-base font-normal text-muted-foreground">({g.conseils.length})</span>
          </h2>
          <ul className="mt-2 flex flex-col gap-3">
            {g.conseils.map((i) => (
              <li key={i.id} className="panel flex flex-col gap-2 p-4">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-display text-xl font-bold">{formatDate(i.date)}</span>
                  <span className="rounded-full bg-success px-3 py-0.5 text-sm font-bold text-success-foreground">Conseil perf.</span>
                  {i.dureeMinutes ? <span className="font-semibold">{formatTemps(i)}</span> : <span className="text-muted-foreground">Temps non noté</span>}
                </p>
                <p className="text-muted-foreground">
                  <span className="font-semibold text-foreground">{nomDe(i)}</span> · {i.technicien}
                </p>
                <p className="whitespace-pre-line text-lg leading-snug">{compteRendu(i).principal}</p>
                <StatutMailConseil intervention={i} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <button type="button" className="tap tap-outline" onClick={() => setApercu(i)}>
                    <Eye className="size-5 shrink-0" aria-hidden />
                    Aperçu du compte-rendu
                  </button>
                  <button type="button" className="tap tap-outline" onClick={() => setDetail(i.id)}>
                    Ouvrir le détail
                  </button>
                </div>
                <BoutonRapportClient intervention={i} dejaEnvoye={envois.data?.has(i.id) ?? false} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <DetailIntervention interventionId={detail} parmi={tous} onFermer={() => setDetail(null)} />
      <Dialog open={apercu !== null} onOpenChange={(o) => !o && setApercu(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Compte-rendu au client</DialogTitle>
            <DialogDescription>Ce que reçoit l'éleveur par e-mail.</DialogDescription>
          </DialogHeader>
          {apercu && <iframe title="Aperçu du compte-rendu" sandbox="" srcDoc={htmlApercu()} className="h-[60vh] w-full rounded-lg border border-border bg-white" />}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
