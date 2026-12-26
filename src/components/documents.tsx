import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, CloudOff, Download, ExternalLink, File, FileImage, FileText, Folder, FolderLock, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/page";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ajouterLienDocument, chargerLiensDocuments, lienDocument, listerDocuments, supprimerLienDocument, type EtatDocuments, type EtatLiens } from "@/lib/documents.functions";
import { CATEGORIE_MAX, contenuDossier, filAriane, formatTaille, grouperLiens, rechercherDocuments, TITRE_MAX, typeAffichable, URL_MAX, type FichierDocument, type LienDocument } from "@/lib/documents-regles";
import { useStore } from "@/lib/store";
import { formatDate } from "@/lib/traite";

export type ReglageDocuments = { vue?: "liens" | null; dossier?: string | null; q?: string | null };

const RESULTATS_MAX = 200;
const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
const signaler = (message: string) => void toast.error(message, { id: "documents" });

export function Documents({ vue, dossier, q, regler }: { vue: "fichiers" | "liens"; dossier: string; q: string; regler: (r: ReglageDocuments, remplacer?: boolean) => void }) {
  const { profil } = useStore();
  const chargerFichiers = useServerFn(listerDocuments);
  const chargerLiens = useServerFn(chargerLiensDocuments);
  const fichiers = useQuery({ queryKey: ["documents", profil.id, profil.concessionId], queryFn: () => chargerFichiers(), staleTime: 5 * 60_000 });
  const liens = useQuery({ queryKey: ["documents-liens", profil.id, profil.concessionId], queryFn: () => chargerLiens(), staleTime: 60_000 });
  // La frappe reste immédiate ; l'adresse suit.
  const [texte, setTexte] = useState(q);
  useEffect(() => setTexte(q), [q]);
  const chercher = (valeur: string) => {
    setTexte(valeur);
    regler({ q: valeur || null, vue: null }, true);
  };
  const nombreLiens = liens.data?.etat === "ok" ? liens.data.liens.length : 0;

  const onglet = (id: "fichiers" | "liens", label: string) => (
    <button
      type="button"
      role="tab"
      id={`onglet-${id}`}
      aria-selected={vue === id}
      aria-controls="contenu-documents"
      onClick={() => regler({ vue: id === "liens" ? "liens" : null, q: null })}
      className={"tap min-h-12 px-2 text-base " + (vue === id ? "tap-primary" : "text-primary-text hover:bg-secondary")}
    >
      {label}
    </button>
  );

  return (
    <Page>
      <h1 className="text-3xl font-bold">Documents</h1>
      <p className="text-muted-foreground">Manuels et schémas techniques de votre concession.</p>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input type="search" value={texte} onChange={(e) => chercher(e.target.value)} placeholder="V300, schéma bras…" aria-label="Rechercher dans tous les documents" autoComplete="off" className="field pl-13" />
      </div>

      <div role="tablist" aria-label="Vues des documents" className="panel mt-3 grid grid-cols-2 gap-1 p-1">
        {onglet("fichiers", "Fichiers")}
        {onglet("liens", `Raccourcis externes${nombreLiens ? ` (${nombreLiens})` : ""}`)}
      </div>

      <div id="contenu-documents" role="tabpanel" aria-labelledby={`onglet-${vue}`} className="mt-4">
        {vue === "liens" ? (
          <Raccourcis etat={liens.data} erreur={liens.isError} recharger={() => void liens.refetch()} />
        ) : (
          <Fichiers etat={fichiers.data} erreur={fichiers.isError} enCours={fichiers.isFetching} recharger={() => void fichiers.refetch()} dossier={dossier} q={texte.trim()} regler={regler} />
        )}
      </div>
    </Page>
  );
}

function Message({ titre, children, icone: Icone = CloudOff }: { titre: string; children?: ReactNode; icone?: typeof CloudOff }) {
  return (
    <div className="panel flex flex-col items-center gap-2 p-6 text-center">
      <Icone className="size-10 text-muted-foreground" aria-hidden />
      <h2 className="text-2xl font-bold">{titre}</h2>
      {children}
    </div>
  );
}

const Reessayer = ({ recharger }: { recharger: () => void }) => (
  <button type="button" className="tap tap-outline mt-2" onClick={recharger}>
    <RefreshCw className="size-5" aria-hidden />
    Réessayer
  </button>
);

function Fichiers({ etat, erreur, enCours, recharger, dossier, q, regler }: { etat: EtatDocuments | undefined; erreur: boolean; enCours: boolean; recharger: () => void; dossier: string; q: string; regler: (r: ReglageDocuments) => void }) {
  if (!etat) {
    if (erreur)
      return (
        <Message titre="Documents non chargés">
          <p className="text-muted-foreground">Vérifiez le réseau.</p>
          <Reessayer recharger={recharger} />
        </Message>
      );
    return <p className="panel p-6 text-center text-muted-foreground">Chargement des documents…</p>;
  }
  if (etat.etat === "non-configure")
    return (
      <Message titre="Stockage documents non configuré">
        <p className="text-muted-foreground">Les accès au stockage Cloudflare R2 ne sont pas encore renseignés.</p>
      </Message>
    );
  if (etat.etat === "sans-dossier")
    return (
      <Message titre="Aucun dossier attribué" icone={FolderLock}>
        <p className="text-muted-foreground">Votre concession n'a pas encore de dossier de documents.</p>
        <Link to="/parametres" search={{ onglet: "concession" }} className="tap tap-outline mt-2">
          Paramètres de la concession
        </Link>
      </Message>
    );
  if (etat.etat === "base-absente")
    return (
      <Message titre="Pas encore activé" icone={FolderLock}>
        <p className="text-muted-foreground">Les documents ne sont pas encore activés dans la base.</p>
      </Message>
    );
  if (etat.etat === "erreur")
    return (
      <Message titre="Documents non chargés">
        <p className="text-muted-foreground">{etat.message}</p>
        <Reessayer recharger={recharger} />
      </Message>
    );
  return <Arborescence etat={etat} enCours={enCours} recharger={recharger} dossier={dossier} q={q} regler={regler} />;
}

const icone = (nom: string) => {
  const type = typeAffichable(nom);
  return type?.startsWith("image/") ? FileImage : type ? FileText : File;
};

function Arborescence({ etat, enCours, recharger, dossier, q, regler }: { etat: Extract<EtatDocuments, { etat: "ok" }>; enCours: boolean; recharger: () => void; dossier: string; q: string; regler: (r: ReglageDocuments) => void }) {
  const resultats = useMemo(() => rechercherDocuments(etat.fichiers, q), [etat.fichiers, q]);
  const contenu = useMemo(() => contenuDossier(etat.fichiers, etat.dossiersVides, dossier), [etat.fichiers, etat.dossiersVides, dossier]);
  const signer = useServerFn(lienDocument);
  const [occupe, setOccupe] = useState<string | null>(null);
  // Fenêtre bloquée par le navigateur : un vrai lien à toucher prend le relais.
  const [pret, setPret] = useState<{ nom: string; url: string } | null>(null);

  async function demander(f: FichierDocument, telecharger: boolean): Promise<string | null> {
    try {
      const r = await signer({ data: { cle: f.cle, telecharger } });
      if (r.ok) return r.url;
      signaler(r.erreur);
    } catch {
      signaler(ECHEC);
    }
    return null;
  }

  async function telecharger(f: FichierDocument) {
    setOccupe(f.cle);
    const url = await demander(f, true);
    setOccupe(null);
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function ouvrir(f: FichierDocument) {
    if (!typeAffichable(f.nom)) return void telecharger(f);
    // Ouvert dès le toucher : un téléphone bloque une fenêtre ouverte après l'attente du serveur.
    const fenetre = window.open("", "_blank");
    if (fenetre) {
      fenetre.opener = null;
      fenetre.document.title = f.nom;
      fenetre.document.body.textContent = "Ouverture du document…";
    }
    setOccupe(f.cle);
    const url = await demander(f, false);
    setOccupe(null);
    if (!url) return void fenetre?.close();
    if (fenetre && !fenetre.closed) fenetre.location.replace(url);
    else setPret({ nom: f.nom, url });
  }

  const ligne = (f: FichierDocument, avecDossier: boolean) => {
    const Icone = icone(f.nom);
    const parent = f.chemin.slice(0, -f.nom.length - 1);
    return (
      <li key={f.cle} className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 p-1">
        <button type="button" onClick={() => void ouvrir(f)} disabled={occupe === f.cle} className="flex min-h-14 min-w-0 items-center gap-3 rounded-lg p-2 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60">
          <Icone className="size-7 shrink-0 text-primary-text" aria-hidden />
          <span className="min-w-0">
            <span className="block break-words font-semibold leading-tight">{f.nom}</span>
            <span className="block break-words text-sm text-muted-foreground">
              {occupe === f.cle ? "Ouverture…" : [avecDossier ? parent.replaceAll("/", " / ") : "", formatTaille(f.taille), f.date ? formatDate(f.date.slice(0, 10)) : ""].filter(Boolean).join(" · ")}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => void telecharger(f)} disabled={occupe === f.cle} aria-label={`Télécharger ${f.nom}`} title="Télécharger" className="flex size-14 shrink-0 items-center justify-center rounded-lg text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60">
          <Download className="size-6" aria-hidden />
        </button>
      </li>
    );
  };

  const miette = "min-h-11 rounded-md px-1.5 font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring";

  return (
    <div className="flex flex-col gap-3">
      {etat.tronque && <p className="panel p-3 font-medium">Très grand dossier : seuls les 20 000 premiers fichiers sont affichés.</p>}

      {q ? (
        <>
          <p className="text-muted-foreground" role="status">
            {resultats.length === 0 ? "Aucun document trouvé." : `${resultats.length} document${resultats.length > 1 ? "s" : ""} trouvé${resultats.length > 1 ? "s" : ""}`}
            {resultats.length > RESULTATS_MAX && ` — les ${RESULTATS_MAX} premiers sont affichés, précisez la recherche.`}
          </p>
          <ul className="flex flex-col gap-2">{resultats.slice(0, RESULTATS_MAX).map((f) => ligne(f, true))}</ul>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <nav aria-label="Fil d'Ariane" className="flex min-w-0 flex-wrap items-center">
              <button type="button" className={miette} onClick={() => regler({ dossier: null })}>
                Documents
              </button>
              {filAriane(dossier).map((m) => (
                <span key={m.chemin} className="flex min-w-0 items-center">
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <button type="button" className={miette + " break-all text-left"} aria-current={m.chemin === dossier ? "page" : undefined} onClick={() => regler({ dossier: m.chemin })}>
                    {m.nom}
                  </button>
                </span>
              ))}
            </nav>
            <button type="button" onClick={recharger} disabled={enCours} aria-label="Actualiser la liste" title="Actualiser" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
              <RefreshCw className={"size-5 " + (enCours ? "animate-spin motion-reduce:animate-none" : "")} aria-hidden />
            </button>
          </div>

          {contenu.dossiers.length + contenu.fichiers.length === 0 ? (
            <p className="panel p-6 text-center text-muted-foreground">{dossier ? "Ce dossier est vide ou n'existe plus." : "Aucun document pour le moment."}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {contenu.dossiers.map((d) => (
                <li key={d.chemin}>
                  <button type="button" onClick={() => regler({ dossier: d.chemin })} className="panel flex min-h-16 w-full items-center gap-3 p-3 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
                    <Folder className="size-8 shrink-0 text-primary-text" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-lg font-semibold leading-tight">{d.nom}</span>
                      <span className="block text-sm text-muted-foreground">
                        {d.fichiers} fichier{d.fichiers > 1 ? "s" : ""}
                      </span>
                    </span>
                    <ChevronRight className="size-6 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
              {contenu.fichiers.map((f) => ligne(f, false))}
            </ul>
          )}
        </>
      )}

      <Dialog open={pret !== null} onOpenChange={(o) => !o && setPret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Document prêt</DialogTitle>
            <DialogDescription className="break-words">{pret?.nom}</DialogDescription>
          </DialogHeader>
          {pret && (
            <a href={pret.url} target="_blank" rel="noopener noreferrer" className="tap tap-primary w-full" onClick={() => setPret(null)}>
              <ExternalLink className="size-6" aria-hidden />
              Ouvrir le document
            </a>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Raccourcis({ etat, erreur, recharger }: { etat: EtatLiens | undefined; erreur: boolean; recharger: () => void }) {
  const qc = useQueryClient();
  const ajouter = useServerFn(ajouterLienDocument);
  const supprimer = useServerFn(supprimerLienDocument);
  const [titre, setTitre] = useState("");
  const [categorie, setCategorie] = useState("");
  const [url, setUrl] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [aSupprimer, setASupprimer] = useState<LienDocument | null>(null);

  if (!etat && !erreur) return <p className="panel p-6 text-center text-muted-foreground">Chargement des raccourcis…</p>;
  if (etat?.etat === "base-absente")
    return (
      <Message titre="Pas encore activé" icone={FolderLock}>
        <p className="text-muted-foreground">Les raccourcis ne sont pas encore activés dans la base.</p>
      </Message>
    );
  if (etat?.etat !== "ok")
    return (
      <Message titre="Raccourcis non chargés">
        <Reessayer recharger={recharger} />
      </Message>
    );

  const executer = async (action: () => Promise<{ ok: true } | { ok: false; erreur: string }>, succes: () => void) => {
    setOccupe(true);
    try {
      const r = await action();
      if (r.ok) succes();
      else signaler(r.erreur);
    } catch {
      signaler("Enregistrement impossible. Vérifiez l'adresse (https://) et le réseau.");
    } finally {
      setOccupe(false);
      await qc.invalidateQueries({ queryKey: ["documents-liens"] });
    }
  };

  const valider = (e: FormEvent) => {
    e.preventDefault();
    if (!titre.trim() || !url.trim() || occupe) return;
    void executer(
      () => ajouter({ data: { titre, categorie, url } }),
      () => {
        setTitre("");
        setUrl("");
        toast.success("Raccourci ajouté");
      },
    );
  };

  const groupes = grouperLiens(etat.liens);

  return (
    <section aria-label="Raccourcis externes (SharePoint)" className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold">Raccourcis externes (SharePoint)</h2>
      {etat.liens.length === 0 && <p className="panel p-6 text-center text-muted-foreground">Aucun raccourci pour le moment.</p>}
      {groupes.map((g) => (
        <div key={g.categorie} className="flex flex-col gap-2">
          {(g.categorie || groupes.length > 1) && <h3 className="text-lg font-bold text-muted-foreground">{g.categorie || "Sans catégorie"}</h3>}
          <ul className="flex flex-col gap-2">
            {g.liens.map((l) => (
              <li key={l.id} className="panel flex items-center gap-1 p-1">
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg p-2 hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
                  <ExternalLink className="size-6 shrink-0 text-primary-text" aria-hidden />
                  <span className="min-w-0">
                    <span className="block break-words font-semibold leading-tight">{l.titre}</span>
                    <span className="block truncate text-sm text-muted-foreground">{l.url.replace(/^https:\/\//, "").split("/")[0]}</span>
                  </span>
                </a>
                {etat.gestion && (
                  <button type="button" onClick={() => setASupprimer(l)} aria-label={`Supprimer le raccourci ${l.titre}`} title="Supprimer" className="flex size-14 shrink-0 items-center justify-center rounded-lg text-destructive-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring">
                    <Trash2 className="size-6" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {etat.gestion && (
        <form onSubmit={valider} className="panel flex flex-col gap-3 p-4">
          <h3 className="text-xl font-bold">Ajouter un raccourci</h3>
          <label className="flex flex-col gap-1.5 font-semibold">
            Titre
            <input className="field font-normal" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={TITRE_MAX} required autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1.5 font-semibold">
            Catégorie (facultatif)
            <input className="field font-normal" value={categorie} onChange={(e) => setCategorie(e.target.value)} maxLength={CATEGORIE_MAX} list="categories-raccourcis" autoComplete="off" />
            <datalist id="categories-raccourcis">
              {groupes.filter((g) => g.categorie).map((g) => (
                <option key={g.categorie} value={g.categorie} />
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1.5 font-semibold">
            Adresse
            <input className="field font-normal" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={URL_MAX} required inputMode="url" autoCapitalize="none" autoComplete="off" placeholder="https://delaval.sharepoint.com/…" />
          </label>
          <button type="submit" className="tap tap-action w-full" disabled={occupe}>
            <Plus className="size-6" aria-hidden />
            {occupe ? "Enregistrement…" : "Ajouter"}
          </button>
        </form>
      )}

      <Dialog open={aSupprimer !== null} onOpenChange={(o) => !o && setASupprimer(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Supprimer ce raccourci ?</DialogTitle>
            <DialogDescription className="break-words">{aSupprimer?.titre}</DialogDescription>
          </DialogHeader>
          <button
            type="button"
            className="tap w-full border-2 border-destructive text-destructive-text"
            disabled={occupe}
            onClick={() => {
              const lien = aSupprimer;
              if (lien) void executer(() => supprimer({ data: { id: lien.id } }), () => toast.success("Raccourci supprimé")).then(() => setASupprimer(null));
            }}
          >
            Supprimer
          </button>
          <button type="button" className="tap tap-outline w-full" onClick={() => setASupprimer(null)}>
            Annuler
          </button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
