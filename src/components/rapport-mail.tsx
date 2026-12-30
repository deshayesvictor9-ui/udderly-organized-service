import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Send, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { noterSuiviEnvoi, oublierDemandeEnvoi, useDemandesEnvoi, useSuiviEnvoi } from "@/lib/envoi-rapport";
import { emailValide, PDF_JOINT_MAX, type ResultatEnvoiRapport } from "@/lib/rapport-mail";
import { envoyerRapportMail } from "@/lib/rapport-mail.functions";
import { useOptionsConcession } from "@/lib/options-concession";
import { photosDuRapport, useStore } from "@/lib/store";
import { completerPiecesDuRapport, donneesRapport, estConseil, fermeIdDe, type Intervention } from "@/lib/traite";

function enBase64(octets: ArrayBuffer): string {
  const o = new Uint8Array(octets);
  let texte = "";
  for (let i = 0; i < o.length; i += 0x8000) texte += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(texte);
}

const heure = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

/** Ferme d'une intervention (par son robot, ou directement hors robot). */
function useFermeDe(intervention: Intervention | null) {
  const { tousEquipements, fermes } = useStore();
  if (!intervention) return undefined;
  const eq = intervention.equipementId ? tousEquipements.find((e) => e.id === intervention.equipementId) : undefined;
  const fermeId = fermeIdDe(intervention, eq);
  return fermeId ? fermes.find((f) => f.id === fermeId) : undefined;
}

/**
 * Envoi du rapport d'une intervention DÉJÀ enregistrée : récapitulatif + PDF (avec logo et photos quand ils sont lisibles),
 * remis au serveur qui appelle Brevo. Le résultat est gardé sur l'appareil pour proposer « Renvoyer ».
 */
function useEnvoiRapport() {
  const { concession, tousEquipements, fermes, logoUrl, catalogue, chercherDoublonPiece } = useStore();
  const envoyerServeur = useServerFn(envoyerRapportMail);
  const qc = useQueryClient();
  return useCallback(
    async (intervention: Intervention, destinataire: string, memoriser: boolean): Promise<ResultatEnvoiRapport> => {
      const email = destinataire.trim();
      let resultat: ResultatEnvoiRapport;
      try {
        const eq = intervention.equipementId ? tousEquipements.find((e) => e.id === intervention.equipementId) : undefined;
        const fermeId = fermeIdDe(intervention, eq);
        const ferme = fermeId ? fermes.find((f) => f.id === fermeId) : undefined;
        const pieces = await completerPiecesDuRapport(intervention.pieces, catalogue, chercherDoublonPiece);
        const rapport = donneesRapport(concession, { ...intervention, pieces }, eq, ferme, tousEquipements);
        let pdf: string | null = null;
        let nomFichier = "rapport.pdf";
        try {
          // Conseil de performance : le modèle du serveur suffit, sans le PDF d'intervention technique.
          if (estConseil(intervention)) throw new Error("sans-pdf");
          const { octetsRapportPdf, nomFichierRapport } = await import("@/lib/rapport-pdf");
          const chemins = intervention.photos;
          const photos = chemins.length > 0 ? await Promise.race([photosDuRapport(chemins).catch(() => [] as string[]), new Promise<string[]>((ok) => setTimeout(() => ok([]), 6000))]) : [];
          const base = { ...rapport, ...(logoUrl ? { logo: logoUrl } : {}) };
          let octets = octetsRapportPdf({ ...base, ...(photos.length > 0 ? { photos } : {}) });
          // Trop lourd pour un mail : le rapport repart sans ses photos.
          if (octets.byteLength > PDF_JOINT_MAX) octets = octetsRapportPdf(base);
          if (octets.byteLength <= PDF_JOINT_MAX) pdf = enBase64(octets);
          nomFichier = nomFichierRapport(rapport).replace(/[^\w.\- ]/g, "-");
        } catch {
          pdf = null; // Le mail part quand même, avec le récapitulatif.
        }
        resultat = await envoyerServeur({ data: { interventionId: intervention.id, destinataire: email, memoriser, rapport, pdf, nomFichier } });
      } catch {
        resultat = { ok: false, erreur: "Le rapport n'a pas été envoyé : pas de réseau, ou l'adresse est refusée. Réessayez." };
      }
      const quand = new Date().toISOString();
      noterSuiviEnvoi(intervention.id, resultat.ok ? { etat: "envoye", email: resultat.email, quand } : { etat: "echec", email, quand, erreur: resultat.erreur });
      if (resultat.ok && memoriser && resultat.memorise) void qc.invalidateQueries({ queryKey: ["fermes"] });
      if (resultat.ok && estConseil(intervention)) void qc.invalidateQueries({ queryKey: ["interventions-mail"] });
      return resultat;
    },
    [concession, tousEquipements, fermes, logoUrl, catalogue, chercherDoublonPiece, envoyerServeur, qc],
  );
}

type PropsDialogue = {
  intervention: Intervention | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Juste après la validation : la ferme n'a pas d'e-mail, on peut aussi valider sans envoyer. */
  apresValidation?: boolean;
};

/** Demande l'adresse du client, propose de la garder sur la fiche ferme, puis envoie le rapport. */
export function DialogueEnvoiRapport({ intervention, open, onOpenChange, apresValidation }: PropsDialogue) {
  const ferme = useFermeDe(intervention);
  const envoyer = useEnvoiRapport();
  const connue = ferme?.email?.trim() ?? "";
  const [email, setEmail] = useState("");
  const [memoriser, setMemoriser] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const id = intervention?.id ?? "";
  useEffect(() => {
    if (!open) return;
    setEmail(connue);
    setMemoriser(true);
    setErreur("");
  }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saisie = email.trim();
  const differente = saisie.toLowerCase() !== connue.toLowerCase();

  async function valider() {
    if (!intervention || enCours) return;
    if (!emailValide(saisie)) {
      setErreur("Adresse e-mail invalide. Exemple : jean.dupont@orange.fr");
      return;
    }
    setEnCours(true);
    setErreur("");
    const resultat = await envoyer(intervention, saisie, differente && memoriser && Boolean(ferme));
    setEnCours(false);
    if (!resultat.ok) {
      setErreur(resultat.erreur);
      return;
    }
    toast.success(`${apresValidation ? "Intervention enregistrée et rapport" : "Rapport"} envoyé à ${resultat.email}`, { duration: 8000 });
    if (differente && memoriser && !resultat.memorise) toast.warning("Le rapport est parti, mais l'adresse n'a pas pu être enregistrée sur la fiche ferme.", { duration: 10000 });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !enCours && onOpenChange(o)}>
      <DialogContent className="border-2 border-primary sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl leading-tight">{apresValidation ? "Intervention enregistrée" : "Envoyer le rapport au client"}</DialogTitle>
          <DialogDescription className="text-base text-foreground">
            {apresValidation
              ? `${ferme?.nom ?? "Cette ferme"} n'a pas d'adresse e-mail. Saisissez-la pour envoyer le rapport au client, ou validez sans envoyer.`
              : intervention && estConseil(intervention)
                ? `Le compte-rendu « Conseil de performance » part par e-mail${ferme?.nom ? ` pour ${ferme.nom}` : ""}.`
                : `Le compte-rendu et le PDF partent par e-mail${ferme?.nom ? ` pour ${ferme.nom}` : ""}.`}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void valider();
          }}
        >
          <label className="flex flex-col gap-1 font-semibold">
            E-mail du client
            <input type="email" inputMode="email" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} autoComplete="off" autoCapitalize="none" placeholder="client@exemple.fr" aria-invalid={erreur ? true : undefined} />
          </label>
          {ferme && differente && saisie !== "" && (
            <label className="flex min-h-12 items-center gap-3 text-base">
              <input type="checkbox" className="bigcheck" checked={memoriser} onChange={(e) => setMemoriser(e.target.checked)} />
              Enregistrer cet e-mail sur la fiche ferme
            </label>
          )}
          {erreur && (
            <p role="alert" className="flex items-start gap-2 rounded-md border-2 border-destructive p-3 text-base font-semibold text-destructive-text">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">{erreur}</span>
            </p>
          )}
          <button type="submit" className="tap tap-primary w-full" disabled={enCours || saisie === ""}>
            <Send className="size-6 shrink-0" aria-hidden />
            {enCours ? "Envoi en cours…" : erreur ? "Renvoyer le rapport par e-mail" : "Envoyer le rapport"}
          </button>
          <button type="button" className="tap w-full text-muted-foreground underline underline-offset-4" disabled={enCours} onClick={() => onOpenChange(false)}>
            {apresValidation ? "Valider sans envoyer de mail" : "Annuler"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Sur la fiche d'une intervention : dernier envoi connu sur cet appareil, et bouton pour envoyer ou renvoyer le rapport. */
export function BoutonRapportClient({ intervention, dejaEnvoye = false }: { intervention: Intervention; /** Envoi enregistré pour toute l'équipe, même fait depuis un autre appareil. */ dejaEnvoye?: boolean }) {
  const { profil } = useStore();
  const suivi = useSuiviEnvoi(intervention.id);
  const [ouvert, setOuvert] = useState(false);
  const options = useOptionsConcession();
  if (profil.inspection) return null;
  if (options.data?.etat === "ok" && !options.data.envoiMail) return <p className="text-base text-muted-foreground">L'envoi des rapports aux clients par e-mail est désactivé.</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {suivi?.etat === "envoye" && (
        <p className="flex items-start gap-2 text-base text-muted-foreground">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          <span className="min-w-0 break-words">
            Rapport envoyé à {suivi.email}
            {heure(suivi.quand) ? ` le ${heure(suivi.quand)}` : ""}.
          </span>
        </p>
      )}
      {suivi?.etat === "echec" && (
        <p role="alert" className="flex items-start gap-2 rounded-md border-2 border-destructive p-3 text-base font-semibold text-destructive-text">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{suivi.erreur || "Le rapport n'a pas été envoyé."}</span>
        </p>
      )}
      <button type="button" className={"tap w-full " + (suivi?.etat === "echec" ? "tap-primary" : "tap-outline")} onClick={() => setOuvert(true)}>
        <Send className="size-6 shrink-0" aria-hidden />
        {suivi || dejaEnvoye ? (estConseil(intervention) ? "Renvoyer le compte-rendu par e-mail" : "Renvoyer le rapport par e-mail") : estConseil(intervention) ? "Envoyer le compte-rendu au client" : "Envoyer le rapport au client"}
      </button>
      <DialogueEnvoiRapport intervention={intervention} open={ouvert} onOpenChange={setOuvert} />
    </div>
  );
}

/**
 * Monté une fois dans l'espace connecté : dès qu'une intervention vient d'être enregistrée, le rapport part tout seul
 * si la ferme a un e-mail ; sinon l'adresse est demandée. L'intervention est toujours déjà en base à ce moment-là.
 */
export function EnvoiRapportAuto() {
  const { interventions, profil, tousEquipements, fermes } = useStore();
  const demandes = useDemandesEnvoi();
  const envoyer = useEnvoiRapport();
  // Le premier rapport de la file déjà relu depuis la base ; les suivants passent juste après, sans l'écraser.
  const intervention = demandes.map((id) => interventions.find((i) => i.id === id)).find((i) => i !== undefined) ?? null;
  const options = useOptionsConcession();
  // Hors ligne ou réglage illisible : on continue, le serveur refuse lui-même si l'envoi est coupé.
  const reglageConnu = !options.isPending;
  const coupe = options.data?.etat === "ok" && !options.data.envoiMail;
  // Les demandes d'adresse se suivent elles aussi : la seconde attend que la première fenêtre soit fermée.
  const [aDemander, setADemander] = useState<{ intervention: Intervention; apresValidation: boolean }[]>([]);
  const traitees = useRef(new Set<string>());

  useEffect(() => {
    if (!intervention || !reglageConnu) return;
    oublierDemandeEnvoi(intervention.id);
    if (traitees.current.has(intervention.id)) return;
    traitees.current.add(intervention.id);
    if (profil.inspection || coupe) return;
    const eq = intervention.equipementId ? tousEquipements.find((e) => e.id === intervention.equipementId) : undefined;
    const fermeId = fermeIdDe(intervention, eq);
    const email = fermes.find((f) => f.id === fermeId)?.email?.trim() ?? "";
    if (!emailValide(email)) {
      setADemander((file) => [...file, { intervention, apresValidation: true }]);
      return;
    }
    const cle = `rapport-${intervention.id}`;
    toast.loading(`Envoi du rapport à ${email}…`, { id: cle });
    void envoyer(intervention, email, false).then((resultat) => {
      if (resultat.ok) toast.success(`Intervention enregistrée et rapport envoyé à ${resultat.email}`, { id: cle, duration: 8000 });
      else toast.error(`Intervention enregistrée. ${resultat.erreur}`, { id: cle, duration: 20000, action: { label: "Renvoyer", onClick: () => setADemander((file) => [...file, { intervention, apresValidation: false }]) } });
    });
  }, [intervention, tousEquipements, fermes, profil.inspection, envoyer, reglageConnu, coupe]);

  const courante = aDemander[0];
  return <DialogueEnvoiRapport intervention={courante?.intervention ?? null} open={courante !== undefined} onOpenChange={(o) => !o && setADemander((file) => file.slice(1))} apresValidation={courante?.apresValidation ?? false} />;
}
