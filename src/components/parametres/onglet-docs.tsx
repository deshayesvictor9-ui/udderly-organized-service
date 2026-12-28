import { Documents, type ReglageDocuments } from "@/components/documents";
import { estAdminConcession } from "@/lib/traite";
import { ExternalLink, FileText, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BadgesDoc, Pastille } from "@/components/identite-technique";
import { LienDoc } from "@/components/lien-doc";
import { LectureSeule } from "@/components/parametres/onglet-concession";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import { CIBLES_DOC, erreurTailleDoc, generationsDuDoc, MODELES_DOC, OPTIONS_DOC, type CibleDoc, type DocTechnique, type Generation, type ModeleDoc, type OptionDoc } from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

function DocDialog({ open, onOpenChange, doc }: { open: boolean; onOpenChange: (o: boolean) => void; doc?: DocTechnique }) {
  const { ajouterDoc, modifierDoc } = useStore();
  const [titre, setTitre] = useState("");
  const [cible, setCible] = useState<CibleDoc>("Toutes");
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [option, setOption] = useState<OptionDoc | null>(null);
  const [modele, setModele] = useState<ModeleDoc>("Tous");
  const annees = generationsDuDoc(modele);
  const [pdf, setPdf] = useState<File | null>(null);
  const [erreur, setErreur] = useState("");
  const [enCours, setEnCours] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitre(doc?.titre ?? "");
    setCible(doc?.categorieCible ?? "Toutes");
    setModele(doc?.modeleCible ?? "Tous");
    setGenerations(doc?.generations ?? []);
    setOption(doc?.optionRequise ?? null);
    setPdf(null);
    setErreur("");
  }, [open, doc]);

  function choisir(choisi: File) {
    if (choisi.type !== "application/pdf" && !/\.pdf$/i.test(choisi.name)) return setErreur("Choisissez un fichier PDF.");
    const tropGros = erreurTailleDoc(choisi.size);
    if (tropGros) return setErreur(tropGros);
    setErreur("");
    setPdf(choisi);
    if (!titre.trim()) setTitre(choisi.name.replace(/\.pdf$/i, "").slice(0, 200));
  }

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!titre.trim()) return;
    if (!doc && !pdf) return setErreur("Choisissez le fichier PDF à ajouter.");
    const saisie = { titre, categorieCible: cible, modeleCible: modele, generations: annees.filter((g) => generations.includes(g)), optionRequise: option };
    setEnCours(true);
    try {
      if (doc) await modifierDoc(doc.id, saisie);
      else if (pdf) await ajouterDoc(saisie, pdf);
      toast.success(doc ? "Document modifié" : "Document ajouté");
      onOpenChange(false);
    } catch {
      setErreur(doc ? "Enregistrement impossible. Vérifiez le réseau et réessayez." : "Le document n'a pas pu être envoyé. Vérifiez le réseau et réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !enCours && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{doc ? "Modifier le document" : "Ajouter un document PDF"}</DialogTitle>
          <DialogDescription className="text-base">Il apparaît dans l'onglet « Docs » des équipements concernés.</DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Titre du document
            <input className="field font-normal" value={titre} onChange={(e) => setTitre(e.target.value)} placeholder="Ex. Schéma électrique 2023-juin 2025" maxLength={200} required />
          </label>

          {doc ? (
            <p className="rounded-lg bg-secondary px-3 py-2.5 text-secondary-foreground">Le fichier PDF reste le même. Pour le remplacer, supprimez ce document puis ajoutez le nouveau.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <span className="font-semibold">Fichier PDF</span>
              <button type="button" className="tap tap-outline w-full" onClick={() => fichier.current?.click()}>
                <FileUp className="size-6 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{pdf ? pdf.name : "Choisir un fichier PDF"}</span>
              </button>
              <input
                ref={fichier}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                aria-label="Fichier PDF"
                onChange={(e) => {
                  const choisi = e.target.files?.[0];
                  e.target.value = "";
                  if (choisi) choisir(choisi);
                }}
              />
            </div>
          )}

          <label className={ETIQUETTE}>
            Catégorie cible
            <select className="field font-normal" value={cible} onChange={(e) => setCible(CIBLES_DOC.find((c) => c === e.target.value) ?? "Toutes")}>
              {CIBLES_DOC.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>

          <label className={ETIQUETTE}>
            Modèle ciblé
            <select className="field font-normal" value={modele} onChange={(e) => setModele(MODELES_DOC.find((m) => m === e.target.value) ?? "Tous")}>
              {MODELES_DOC.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>

          <div role="group" aria-label="Années ciblées" className="flex flex-col gap-1.5">
            <span className="font-semibold">Années ciblées</span>
            <div className="flex flex-wrap gap-2">
              {annees.map((g) => {
                const actif = generations.includes(g);
                return (
                  <Pastille key={g} actif={actif} onClick={() => setGenerations(actif ? generations.filter((x) => x !== g) : [...generations, g])}>
                    {g}
                  </Pastille>
                );
              })}
            </div>
            <span className="text-sm text-muted-foreground">{annees.some((g) => generations.includes(g)) ? "Seulement les années cochées." : "Rien de coché : toutes les années."}</span>
          </div>

          <label className={ETIQUETTE}>
            Option requise
            <select className="field font-normal" value={option ?? ""} onChange={(e) => setOption(OPTIONS_DOC.find((o) => o === e.target.value) ?? null)}>
              <option value="">Aucune</option>
              {OPTIONS_DOC.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
            <span className="text-sm font-normal text-muted-foreground">Présente sur le robot ou sur sa ferme.</span>
          </label>

          {erreur && (
            <p role="alert" className="font-semibold text-destructive">
              {erreur}
            </p>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? (doc ? "Enregistrement…" : "Envoi du PDF…") : doc ? "Enregistrer" : "Ajouter"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const ACTION = "tap min-h-12 px-3 text-lg";

export function OngletDocs({ vue = "fichiers", dossier = "", q = "", regler }: { vue?: "fichiers" | "liens"; dossier?: string; q?: string; regler: (r: ReglageDocuments, remplacer?: boolean) => void }) {
  const { profil, docs, docsCharges, supprimerDoc } = useStore();
  // Le Super-Admin n'est jamais bloqué, même avec un rôle de base technicien.
  const admin = estAdminConcession(profil);
  const [ajout, setAjout] = useState(false);
  const [aModifier, setAModifier] = useState<DocTechnique | null>(null);
  const [aSupprimer, setASupprimer] = useState<DocTechnique | null>(null);

  async function supprimer(doc: DocTechnique) {
    try {
      await supprimerDoc(doc);
      toast.success(`${doc.titre} supprimé`);
    } catch {
      toast.error("Suppression impossible. Vérifiez le réseau et réessayez.");
    }
  }

  return (
    <section aria-label="Docs techniques" className="flex flex-col gap-4">
      <Documents vue={vue} dossier={dossier} q={q} regler={regler} />
      <h2 className="mt-4 text-2xl font-bold">Fiches techniques complémentaires</h2>
      {admin ? (
        <button type="button" className="tap tap-action w-full" onClick={() => setAjout(true)}>
          <Plus className="size-7 shrink-0" aria-hidden />
          Ajouter un document PDF
        </button>
      ) : (
        <LectureSeule />
      )}

      {!docsCharges ? (
        <p role="status" className="panel p-6 text-center text-lg text-muted-foreground">
          Chargement des documents…
        </p>
      ) : docs.length === 0 ? (
        <p className="panel p-6 text-center text-lg">Aucun document pour l'instant.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {docs.map((d) => (
            <li key={d.id} className="panel p-4">
              <p className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 font-display text-xl font-bold leading-tight">
                <FileText className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0 break-words">{d.titre}</span>
              </p>
              <div className="mt-2">
                <BadgesDoc doc={d} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <LienDoc doc={d} className={ACTION + " tap-outline"}>
                  <ExternalLink className="size-5 shrink-0" aria-hidden />
                  Ouvrir
                </LienDoc>
                {admin && (
                  <>
                    <button type="button" className={ACTION + " tap-outline"} onClick={() => setAModifier(d)} aria-label={`Modifier ${d.titre}`}>
                      <Pencil className="size-5 shrink-0" aria-hidden />
                      Modifier
                    </button>
                    <button type="button" className={ACTION + " text-destructive"} onClick={() => setASupprimer(d)} aria-label={`Supprimer ${d.titre}`}>
                      <Trash2 className="size-5 shrink-0" aria-hidden />
                      Supprimer
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <DocDialog open={ajout} onOpenChange={setAjout} />
      <DocDialog open={aModifier !== null} onOpenChange={(o) => !o && setAModifier(null)} {...(aModifier ? { doc: aModifier } : {})} />
      <AlertDialog open={aSupprimer !== null} onOpenChange={(o) => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Supprimer ce document ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              « {aSupprimer?.titre} » et son fichier PDF seront supprimés pour toute la concession.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (aSupprimer) void supprimer(aSupprimer);
                setASupprimer(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
