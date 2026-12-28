// Une ligne de document du stockage (ouvrir / télécharger), commune à l'onglet Documents et aux fiches robots.
import { useServerFn } from "@tanstack/react-start";
import { Download, ExternalLink, File, FileImage, FileText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { lienDocument } from "@/lib/documents.functions";
import { formatTaille, typeAffichable, type FichierDocument } from "@/lib/documents-regles";
import { formatDate } from "@/lib/traite";

export const ECHEC = "Action impossible. Vérifiez le réseau et réessayez.";
export const signaler = (message: string) => void toast.error(message, { id: "documents" });

const icone = (nom: string) => {
  const type = typeAffichable(nom);
  return type?.startsWith("image/") ? FileImage : type ? FileText : File;
};

/** Ouverture et téléchargement par lien temporaire ; `dialogue` est à rendre une fois dans l'écran. */
export function useOuvertureDocument() {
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

  /** `repere` : position dans le document (« #page=3 »), comprise par les lecteurs PDF des navigateurs. */
  async function ouvrir(f: FichierDocument, repere = "") {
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
    if (fenetre && !fenetre.closed) fenetre.location.replace(url + repere);
    else setPret({ nom: f.nom, url: url + repere });
  }

  const dialogue = (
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
  );

  return { occupe, ouvrir, telecharger, dialogue };
}

export function LigneDocument({ fichier: f, avecDossier, actions, complement }: { fichier: FichierDocument; avecDossier: boolean; actions: ReturnType<typeof useOuvertureDocument>; /** Ligne ajoutée sous le document (indexation pour l'IA). */ complement?: ReactNode }) {
  const Icone = icone(f.nom);
  const parent = f.chemin.slice(0, -f.nom.length - 1);
  const occupe = actions.occupe === f.cle;
  return (
    <li className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 p-1">
      <button type="button" onClick={() => void actions.ouvrir(f)} disabled={occupe} className="flex min-h-14 min-w-0 items-center gap-3 rounded-lg p-2 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60">
        <Icone className="size-7 shrink-0 text-primary-text" aria-hidden />
        <span className="min-w-0">
          <span className="block break-words font-semibold leading-tight">{f.nom}</span>
          <span className="block break-words text-sm text-muted-foreground">
            {occupe ? "Ouverture…" : [avecDossier ? parent.replaceAll("/", " / ") : "", formatTaille(f.taille), f.date ? formatDate(f.date.slice(0, 10)) : ""].filter(Boolean).join(" · ")}
          </span>
        </span>
      </button>
      <button type="button" onClick={() => void actions.telecharger(f)} disabled={occupe} aria-label={`Télécharger ${f.nom}`} title="Télécharger" className="flex size-14 shrink-0 items-center justify-center rounded-lg text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring disabled:opacity-60">
        <Download className="size-6" aria-hidden />
      </button>
      {complement && <div className="col-span-2">{complement}</div>}
    </li>
  );
}
