import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, FileSpreadsheet } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { etatImportFermes } from "@/lib/fermes-import.functions";
import {
  CHAMPS_FERME,
  changementsFerme,
  ImportFermesInterrompu,
  LIBELLE_CHAMP_FERME,
  lireLignesFermes,
  rapprocherFermes,
  reconnaitreColonnesFermes,
  resumeFermes,
  SQL_COLONNES_FERMES,
  valeursCreation,
  type BilanFermes,
  type ChampFerme,
  type Changement,
  type FermeConnue,
  type LigneFermes,
  type ModeMaj,
  type OperationFerme,
} from "@/lib/fermes-import-regles";
import { useStore } from "@/lib/store";
import { lireTableau } from "@/lib/tableur";

const TAILLE_MAX = 15_000_000;
const ENCART = "rounded-lg border-2 px-3 py-2.5 font-semibold";

type Choix = { action: "ignorer" | "creer" } | { action: "relier"; fermeId: string };
type Apercu = { nom: "apercu"; fichier: string; lignes: LigneFermes[]; fermes: FermeConnue[]; presentes: ChampFerme[]; reconnus: ChampFerme[]; manquantes: ChampFerme[] };
type Etape = Apercu | { nom: "import"; faites: number; total: number } | { nom: "bilan"; texte: string; erreur: boolean; bilan?: BilanFermes };

function ScriptColonnes({ manquantes }: { manquantes: ChampFerme[] }) {
  const [copie, setCopie] = useState(false);
  return (
    <div className="rounded-xl border-2 border-accent bg-accent/10 p-3">
      <p className="font-semibold">
        {manquantes.map((c) => LIBELLE_CHAMP_FERME[c]).join(", ")} : {manquantes.length > 1 ? "ces colonnes n'existent" : "cette colonne n'existe"} pas encore dans la table des fermes.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">La mise à jour fonctionne quand même, sans ces informations. Pour tout garder, lancez d'abord ce script une seule fois dans Supabase (SQL Editor), puis rouvrez le fichier.</p>
      <pre className="mt-2 overflow-x-auto rounded-lg bg-secondary p-2 text-xs leading-relaxed">{SQL_COLONNES_FERMES}</pre>
      <button
        type="button"
        className="tap-sm tap-outline mt-2"
        onClick={() => {
          void navigator.clipboard
            .writeText(SQL_COLONNES_FERMES)
            .then(() => setCopie(true))
            .catch(() => setCopie(false));
        }}
      >
        {copie ? <Check className="size-5" aria-hidden /> : <Copy className="size-5" aria-hidden />}
        {copie ? "Script copié" : "Copier le script"}
      </button>
    </div>
  );
}

function ListeChangements({ changements }: { changements: Changement[] }) {
  return (
    <ul className="mt-1 flex flex-col gap-0.5 text-sm">
      {changements.map((c) => (
        <li key={c.champ} className="break-words">
          <span className="font-semibold">{LIBELLE_CHAMP_FERME[c.champ]} :</span> <span className="text-muted-foreground">{c.avant || "(vide)"}</span> → <span className="font-semibold text-primary">{c.apres}</span>
        </li>
      ))}
    </ul>
  );
}

const lieu = (v: { code_postal: string; ville: string }) => [v.code_postal, v.ville].filter(Boolean).join(" ");

/** Bouton « Mettre à jour / Importer les fermes (CSV / Excel) » : rapprochement, aperçu à valider, progression puis bilan. */
export function ImportFermes() {
  const { importerFermes } = useStore();
  const lireEtat = useServerFn(etatImportFermes);
  const champ = useRef<HTMLInputElement>(null);
  const [etape, setEtape] = useState<Etape | null>(null);
  const [lecture, setLecture] = useState(false);
  const [mode, setMode] = useState<ModeMaj>("recommande");
  const [decochees, setDecochees] = useState<ReadonlySet<number>>(new Set());
  const [choix, setChoix] = useState<ReadonlyMap<number, Choix>>(new Map());

  async function ouvrir(fichier: File) {
    if (fichier.size > TAILLE_MAX) return setEtape({ nom: "bilan", texte: "Fichier trop volumineux (15 Mo au plus).", erreur: true });
    setLecture(true);
    try {
      const [entete, ...corps] = await lireTableau(fichier);
      if (!entete || corps.length === 0) return setEtape({ nom: "bilan", texte: "Ce fichier ne contient aucune ligne sous sa ligne de titres.", erreur: true });
      const colonnes = reconnaitreColonnesFermes(entete);
      if (colonnes.nom < 0 && colonnes.code_client < 0) return setEtape({ nom: "bilan", texte: "Ce fichier n'a ni colonne « nom » ni colonne « code_client » : impossible de retrouver les fermes.", erreur: true });
      const etat = await lireEtat();
      if (!etat.ok) return setEtape({ nom: "bilan", texte: etat.erreur, erreur: true });
      const reconnus = CHAMPS_FERME.filter((c) => colonnes[c.champ] >= 0).map((c) => c.champ);
      const manquantes = CHAMPS_FERME.filter((c) => c.facultatif && colonnes[c.champ] >= 0 && !etat.presentes.includes(c.champ)).map((c) => c.champ);
      setMode("recommande");
      setDecochees(new Set());
      setChoix(new Map());
      setEtape({ nom: "apercu", fichier: fichier.name, lignes: lireLignesFermes(corps, colonnes), fermes: etat.fermes, presentes: etat.presentes, reconnus, manquantes });
    } catch {
      setEtape({ nom: "bilan", texte: "Ce fichier n'a pas pu être lu. Enregistrez-le en .xlsx ou en .csv (UTF-8) puis réessayez.", erreur: true });
    } finally {
      setLecture(false);
    }
  }

  const apercu = etape?.nom === "apercu" ? etape : null;
  const rapprochement = useMemo(() => (apercu ? rapprocherFermes(apercu.lignes, apercu.fermes) : null), [apercu]);

  // Tout ce que l'aperçu affiche et tout ce qui sera envoyé vient de ce même calcul.
  const plan = useMemo(() => {
    if (!apercu || !rapprochement) return null;
    const reconnues = rapprochement.reconnues.map((r) => ({ ...r, changements: changementsFerme(r.ferme, r.ligne.valeurs, mode, apercu.presentes) }));
    const aChanger = reconnues.filter((r) => r.changements.length > 0);
    const fermesPrises = new Set(rapprochement.reconnues.map((r) => r.ferme.id));
    const operations: OperationFerme[] = [];
    let dejaAJour = reconnues.length - aChanger.length;
    let ignorees = rapprochement.sansNom.length;
    for (const r of aChanger) {
      if (decochees.has(r.ligne.ligne)) ignorees++;
      else operations.push({ ligne: r.ligne.ligne, nom: r.ferme.nom, fermeId: r.ferme.id, valeurs: Object.fromEntries(r.changements.map((c) => [c.champ, c.apres])) });
    }
    const reliees = new Set<string>();
    const inconnues = rapprochement.inconnues.map((i) => {
      const c: Choix = choix.get(i.ligne.ligne) ?? { action: "ignorer" };
      const ferme = c.action === "relier" ? apercu.fermes.find((f) => f.id === c.fermeId) : undefined;
      const changements = ferme ? changementsFerme(ferme, i.ligne.valeurs, mode, apercu.presentes) : [];
      if (c.action === "creer" && i.ligne.valeurs.nom !== "") operations.push({ ligne: i.ligne.ligne, nom: i.ligne.valeurs.nom, fermeId: null, valeurs: valeursCreation(i.ligne.valeurs, apercu.presentes) });
      else if (ferme && !reliees.has(ferme.id)) {
        reliees.add(ferme.id);
        if (changements.length > 0) operations.push({ ligne: i.ligne.ligne, nom: ferme.nom, fermeId: ferme.id, valeurs: Object.fromEntries(changements.map((x) => [x.champ, x.apres])) });
        else dejaAJour++;
      } else ignorees++;
      return { ...i, choix: c, ferme, changements };
    });
    return { aChanger, inconnues, operations, dejaAJour, ignorees, fermesPrises, reliees, maj: operations.filter((o) => o.fermeId !== null).length, creations: operations.filter((o) => o.fermeId === null).length };
  }, [apercu, rapprochement, mode, decochees, choix]);

  async function appliquer() {
    if (!plan) return;
    const { operations, ignorees, dejaAJour } = plan;
    setEtape({ nom: "import", faites: 0, total: operations.length });
    const complet = (b: Pick<BilanFermes, "misesAJour" | "creees" | "refusees">): BilanFermes => ({ ...b, dejaAJour, ignorees: ignorees + b.refusees.length });
    try {
      const bilan = complet(await importerFermes(operations, (faites, total) => setEtape({ nom: "import", faites, total })));
      setEtape({ nom: "bilan", texte: `${resumeFermes(bilan)}.`, erreur: false, bilan });
    } catch (err) {
      const interrompu = err instanceof ImportFermesInterrompu ? err : null;
      const deja = interrompu && interrompu.bilan.misesAJour + interrompu.bilan.creees > 0 ? ` Déjà enregistré : ${interrompu.bilan.misesAJour} mise(s) à jour, ${interrompu.bilan.creees} création(s).` : "";
      setEtape({ nom: "bilan", texte: (interrompu?.message ?? "La mise à jour s'est arrêtée en cours de route. Relancez-la : aucune ferme ne sera doublée.") + deja, erreur: true });
    }
  }

  const basculer = (ligne: number) =>
    setDecochees((avant) => {
      const apres = new Set(avant);
      if (!apres.delete(ligne)) apres.add(ligne);
      return apres;
    });
  const choisir = (ligne: number, c: Choix) => setChoix((avant) => new Map(avant).set(ligne, c));

  return (
    <>
      <button type="button" className="tap tap-primary mt-3 w-full" onClick={() => champ.current?.click()} disabled={lecture}>
        <FileSpreadsheet className="size-6 shrink-0" aria-hidden />
        {lecture ? "Lecture du fichier…" : "Mettre à jour / Importer les fermes (CSV / Excel)"}
      </button>
      <input
        ref={champ}
        type="file"
        accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        aria-label="Fichier Excel ou CSV des fermes"
        onChange={(e) => {
          const choisi = e.target.files?.[0];
          e.target.value = "";
          if (choisi) void ouvrir(choisi);
        }}
      />

      {/* Pendant l'écriture, la fenêtre ne se ferme pas : la progression reste visible jusqu'au bilan. */}
      <Dialog open={etape !== null} onOpenChange={(o) => !o && etape?.nom !== "import" && setEtape(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Mettre à jour les fermes</DialogTitle>
            <DialogDescription className="text-base">{apercu ? `${apercu.fichier} · ${apercu.lignes.length} ligne${apercu.lignes.length > 1 ? "s" : ""}` : etape?.nom === "import" ? "Mise à jour en cours, gardez cette fenêtre ouverte." : "Résultat de la mise à jour."}</DialogDescription>
          </DialogHeader>

          {apercu && plan && (
            <div className="flex flex-col gap-4">
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1.5 font-semibold">Mode de mise à jour</legend>
                {(
                  [
                    ["recommande", "Mode recommandé — Mettre à jour avec les dernières coordonnées du fichier", "Remplace une coordonnée dès que le fichier en donne une. Une cellule vide n'efface jamais rien."],
                    ["prudent", "Mode prudent — Compléter uniquement les champs vides", "Ne remplit que ce qui manque sur la fiche, sans écraser ce qui est déjà saisi."],
                  ] as const
                ).map(([id, titre, aide]) => (
                  <label key={id} className={"flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 " + (mode === id ? "border-primary bg-primary/10" : "border-border")}>
                    <input type="radio" name="mode-maj-fermes" className="mt-1 size-5 shrink-0 accent-primary" checked={mode === id} onChange={() => setMode(id)} />
                    <span>
                      <span className="block font-semibold">{titre}</span>
                      <span className="block text-sm text-muted-foreground">{aide}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <p className="text-sm text-muted-foreground">
                Colonnes reconnues : {apercu.reconnus.map((c) => LIBELLE_CHAMP_FERME[c]).join(", ")}.
                {plan.dejaAJour > 0 && ` ${plan.dejaAJour} ferme${plan.dejaAJour > 1 ? "s" : ""} déjà à jour, sans rien à changer.`}
              </p>
              {apercu.manquantes.length > 0 && <ScriptColonnes manquantes={apercu.manquantes} />}

              <section aria-label="Fermes reconnues">
                <h3 className="text-lg font-bold">Fermes reconnues avec des changements ({plan.aChanger.length})</h3>
                {plan.aChanger.length === 0 && <p className="mt-1 text-muted-foreground">Aucun changement à appliquer sur les fermes reconnues.</p>}
                <ul className="mt-2 flex flex-col gap-2">
                  {plan.aChanger.map((r) => {
                    const coche = !decochees.has(r.ligne.ligne);
                    return (
                      <li key={r.ligne.ligne} className={"rounded-xl border-2 border-border p-3 " + (coche ? "" : "opacity-60")}>
                        <label className="flex cursor-pointer items-start gap-3">
                          <input type="checkbox" className="mt-1 size-6 shrink-0 accent-primary" checked={coche} onChange={() => basculer(r.ligne.ligne)} aria-label={`Mettre à jour ${r.ferme.nom}`} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-bold break-words">{r.ferme.nom}</span>
                            <span className="block text-xs text-muted-foreground">
                              Ligne {r.ligne.ligne} · reconnue par {r.par === "code" ? "le code client" : "le nom"}
                              {r.par === "nom" && r.ligne.valeurs.nom !== r.ferme.nom ? ` (« ${r.ligne.valeurs.nom} »)` : ""}
                            </span>
                            <ListeChangements changements={r.changements} />
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section aria-label="Fermes non reconnues">
                <h3 className="text-lg font-bold">Fermes non reconnues automatiquement ({plan.inconnues.length})</h3>
                {plan.inconnues.length === 0 && <p className="mt-1 text-muted-foreground">Toutes les lignes ont été reliées à une ferme.</p>}
                <ul className="mt-2 flex flex-col gap-2">
                  {plan.inconnues.map((i) => {
                    const v = i.ligne.valeurs;
                    const valeur = i.choix.action === "relier" ? i.choix.fermeId : i.choix.action;
                    return (
                      <li key={i.ligne.ligne} className="rounded-xl border-2 border-accent p-3">
                        <p className="font-bold break-words">{v.nom || v.code_client || "(sans nom)"}</p>
                        <p className="text-xs text-muted-foreground">
                          Ligne {i.ligne.ligne}
                          {lieu(v) ? ` · ${lieu(v)}` : ""}
                          {i.raison ? ` · ${i.raison}` : ""}
                        </p>
                        <label className="mt-2 flex flex-col gap-1 text-sm font-semibold">
                          Que faire de cette ligne ?
                          <select
                            className="field font-normal"
                            value={valeur}
                            onChange={(e) => choisir(i.ligne.ligne, e.target.value === "ignorer" || e.target.value === "creer" ? { action: e.target.value } : { action: "relier", fermeId: e.target.value })}
                          >
                            <option value="ignorer">Ignorer cette ligne</option>
                            {v.nom !== "" && <option value="creer">Créer comme nouvelle ferme</option>}
                            <optgroup label="Relier à une ferme existante">
                              {apercu.fermes.map((f) => {
                                const prise = plan.fermesPrises.has(f.id) || (plan.reliees.has(f.id) && valeur !== f.id);
                                return (
                                  <option key={f.id} value={f.id} disabled={prise}>
                                    {f.nom}
                                    {f.ville ? ` — ${f.ville}` : ""}
                                    {prise ? " (déjà reliée)" : ""}
                                  </option>
                                );
                              })}
                            </optgroup>
                          </select>
                        </label>
                        {i.ferme && (i.changements.length > 0 ? <ListeChangements changements={i.changements} /> : <p className="mt-1 text-sm text-muted-foreground">Cette ferme est déjà à jour : rien à changer.</p>)}
                      </li>
                    );
                  })}
                </ul>
              </section>

              <p className="text-sm text-muted-foreground">Seules les coordonnées sont modifiées, jamais le nom de la ferme. Robots, interventions, préventifs, consignes d'accès et notes ne sont pas touchés.</p>
              <p className={ENCART + " border-primary bg-primary/10"} role="status">
                À appliquer : {plan.maj} mise{plan.maj > 1 ? "s" : ""} à jour, {plan.creations} création{plan.creations > 1 ? "s" : ""}, {plan.ignorees} ligne{plan.ignorees > 1 ? "s" : ""} ignorée{plan.ignorees > 1 ? "s" : ""}.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" className="tap tap-outline w-full" onClick={() => setEtape(null)}>
                  Annuler
                </button>
                <button type="button" className="tap tap-primary w-full" disabled={plan.operations.length === 0} onClick={() => void appliquer()}>
                  Appliquer la mise à jour
                </button>
              </div>
            </div>
          )}

          {etape?.nom === "import" && (
            <div className="flex flex-col gap-2" role="status">
              <Progress value={etape.total > 0 ? Math.round((etape.faites / etape.total) * 100) : 0} className="h-4" aria-label="Progression de la mise à jour" />
              <p className="font-semibold">
                Mise à jour en cours : {etape.faites} / {etape.total} fermes…
              </p>
            </div>
          )}

          {etape?.nom === "bilan" && (
            <div className="flex flex-col gap-4">
              <p role={etape.erreur ? "alert" : "status"} className={ENCART + " text-lg " + (etape.erreur ? "border-destructive bg-destructive/10 text-destructive" : "border-success bg-success/10")}>
                {etape.texte}
              </p>
              {etape.bilan && etape.bilan.refusees.length > 0 && (
                <div>
                  <h3 className="font-semibold">Lignes refusées</h3>
                  <ul className="mt-1.5 max-h-64 overflow-y-auto rounded-xl border-2 border-border text-sm" aria-label="Lignes refusées">
                    {etape.bilan.refusees.map((l) => (
                      <li key={l.ligne} className="border-b border-border px-3 py-1.5 last:border-b-0">
                        <span className="font-semibold">Ligne {l.ligne}</span> · {l.nom} : <span className="text-destructive">{l.raison}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button type="button" className="tap tap-primary w-full" onClick={() => setEtape(null)}>
                Fermer
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
