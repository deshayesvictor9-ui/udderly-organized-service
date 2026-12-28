import { estAdminConcession } from "@/lib/traite";
import { ImagePlus, Lock, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { DossierDocuments } from "@/components/parametres/dossier-documents";
import { ImportFermes } from "@/components/parametres/import-fermes";
import { ReglagesSuperAdmin } from "@/components/parametres/reglages-super-admin";
import { peutImporterCatalogue } from "@/lib/catalogue-regles";
import { imageEnPng } from "@/lib/images";
import { useStore } from "@/lib/store";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const ECHEC = "Enregistrement impossible. Vérifiez le réseau et réessayez.";

export function LectureSeule() {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2.5 font-medium text-secondary-foreground">
      <Lock className="size-5 shrink-0" aria-hidden />
      Lecture seule : seul l'admin de la concession peut modifier ces réglages.
    </p>
  );
}

export function OngletConcession() {
  const { profil, concession, logoUrl, enregistrerConcession, envoyerLogo, supprimerLogo } = useStore();
  // Le Super-Admin n'est jamais bloqué, même avec un rôle de base technicien.
  const admin = estAdminConcession(profil);
  const [nom, setNom] = useState(concession.nom);
  const [adresse, setAdresse] = useState(concession.adresse);
  const [telephone, setTelephone] = useState(concession.telephone);
  const [email, setEmail] = useState(concession.emailSecretariat);
  const [enCours, setEnCours] = useState(false);
  const [apercu, setApercu] = useState<string | null>(null);
  const [logoEnCours, setLogoEnCours] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNom(concession.nom);
    setAdresse(concession.adresse);
    setTelephone(concession.telephone);
    setEmail(concession.emailSecretariat);
  }, [concession.nom, concession.adresse, concession.telephone, concession.emailSecretariat]);

  // L'aperçu local laisse la place au logo enregistré dès qu'il est disponible.
  useEffect(() => () => void (apercu && URL.revokeObjectURL(apercu)), [apercu]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!admin || !nom.trim()) return;
    setEnCours(true);
    try {
      await enregistrerConcession({ nom, adresse, telephone, emailSecretariat: email });
      toast.success("Concession enregistrée");
    } catch {
      toast.error(ECHEC);
    } finally {
      setEnCours(false);
    }
  }

  async function choisirLogo(image: File) {
    if (!/^image\/(png|jpeg|webp)$/.test(image.type)) return void toast.error("Choisissez une image PNG, JPEG ou WebP.");
    setLogoEnCours(true);
    setApercu(URL.createObjectURL(image));
    try {
      await envoyerLogo(await imageEnPng(image));
      toast.success("Logo enregistré");
    } catch {
      setApercu(null);
      toast.error("Le logo n'a pas pu être enregistré. Vérifiez le réseau et réessayez.");
    } finally {
      setLogoEnCours(false);
    }
  }

  async function retirerLogo() {
    setLogoEnCours(true);
    try {
      await supprimerLogo();
      setApercu(null);
      toast.success("Logo supprimé");
    } catch {
      toast.error(ECHEC);
    } finally {
      setLogoEnCours(false);
    }
  }

  const image = apercu ?? logoUrl;

  return (
    <section aria-label="Concession" className="flex flex-col gap-4">
      {!admin && <LectureSeule />}

      <div className="panel p-4">
        <h2 className="text-2xl font-bold">Logo</h2>
        <p className="text-muted-foreground">Il apparaît dans l'en-tête des rapports PDF.</p>
        <div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
          <div className="flex size-28 items-center justify-center overflow-hidden rounded-xl border-2 border-border bg-white p-2">
            {image ? (
              <img src={image} alt={`Logo de ${concession.nom}`} width={96} height={96} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-center text-sm text-slate-500">Aucun logo</span>
            )}
          </div>
          {admin && (
            <div className="flex min-w-0 flex-col gap-2">
              <button type="button" className="tap tap-outline w-full" onClick={() => fichier.current?.click()} disabled={logoEnCours}>
                <ImagePlus className="size-6 shrink-0" aria-hidden />
                {logoEnCours ? "Envoi…" : image ? "Changer le logo" : "Choisir un logo"}
              </button>
              {(concession.logoChemin || apercu) && (
                <button type="button" className="tap w-full text-destructive" onClick={() => void retirerLogo()} disabled={logoEnCours}>
                  <Trash2 className="size-6 shrink-0" aria-hidden />
                  Supprimer le logo
                </button>
              )}
              <input
                ref={fichier}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Image du logo"
                onChange={(e) => {
                  const choisi = e.target.files?.[0];
                  e.target.value = "";
                  if (choisi) void choisirLogo(choisi);
                }}
              />
            </div>
          )}
        </div>
      </div>

      <form onSubmit={valider} className="panel flex flex-col gap-4 p-4">
        <h2 className="text-2xl font-bold">Coordonnées</h2>
        <label className={ETIQUETTE}>
          Nom de la concession
          <input className="field font-normal" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} readOnly={!admin} required />
        </label>
        <label className={ETIQUETTE}>
          Adresse
          <textarea className="field min-h-24 font-normal" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={500} readOnly={!admin} />
        </label>
        <label className={ETIQUETTE}>
          Téléphone
          <input type="tel" className="field font-normal" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={50} readOnly={!admin} autoComplete="off" />
        </label>
        <label className={ETIQUETTE}>
          E-mail du secrétariat
          <input type="email" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} readOnly={!admin} autoComplete="off" />
          <span className="text-sm font-normal text-muted-foreground">Destinataire par défaut du bouton « Mail secrétariat ».</span>
        </label>
        {admin && (
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        )}
      </form>
      {admin && <DossierDocuments />}
      {profil.superAdmin && <ReglagesSuperAdmin />}
      {/* Admin, secrétariat et Super-Admin, jamais pendant la consultation d'une concession cliente. */}
      {peutImporterCatalogue(profil) && (
        <div className="panel p-4">
          <h2 className="text-2xl font-bold">Fermes / Clients</h2>
          <p className="text-muted-foreground">Mettez à jour les coordonnées des fermes depuis votre fichier clients. Rien n'est écrit avant l'aperçu.</p>
          <ImportFermes />
        </div>
      )}
    </section>
  );
}
