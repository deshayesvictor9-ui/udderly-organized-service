import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Trash2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ajouterUtilisateur,
  bilanSuppressionUtilisateur,
  changerRoleUtilisateur,
  creerConcession,
  listerUtilisateurs,
  modifierConcession,
  supprimerConcession,
  supprimerDefinitivementUtilisateur,
  supprimerUtilisateur,
  reinitialiserMotDePasseUtilisateur,
  type ConcessionGeree,
  type UtilisateurGere,
} from "@/lib/super-admin.functions";
import { LIBELLE_ROLE, type Role } from "@/lib/traite";
import { messageEchec } from "./bandeau";

const ROLES: Role[] = ["tech", "secretaire", "admin", "conseiller_performance"];
const enRole = (v: string): Role => ROLES.find((r) => r === v) ?? "tech";
const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";
const CONTENU = "max-h-[90dvh] overflow-y-auto sm:max-w-xl";
const ERREUR = "rounded-xl border-2 border-destructive bg-destructive/10 p-3 font-semibold text-destructive";
export const CLE_CONCESSIONS = ["super-admin", "concessions"] as const;

type Compte = { nomComplet: string; email: string; motDePasse: string };
const COMPTE_VIDE: Compte = { nomComplet: "", email: "", motDePasse: "" };

/** Champs d'un nouveau compte : nom, e-mail et mot de passe provisoire avec bouton œil. */
function ChampsCompte({ compte, onChange, prefixe }: { compte: Compte; onChange: (c: Compte) => void; prefixe: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label className={ETIQUETTE}>
        Nom complet
        <input className="field font-normal" value={compte.nomComplet} onChange={(e) => onChange({ ...compte, nomComplet: e.target.value })} maxLength={200} autoComplete="off" required />
      </label>
      <label className={ETIQUETTE}>
        E-mail
        <input type="email" className="field font-normal" value={compte.email} onChange={(e) => onChange({ ...compte, email: e.target.value })} autoComplete="off" required />
      </label>
      <div className={ETIQUETTE}>
        <label htmlFor={`${prefixe}-mdp`}>Mot de passe provisoire</label>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input
            id={`${prefixe}-mdp`}
            type={visible ? "text" : "password"}
            className="field font-mono font-normal"
            value={compte.motDePasse}
            onChange={(e) => onChange({ ...compte, motDePasse: e.target.value })}
            minLength={6}
            maxLength={72}
            autoComplete="new-password"
            required
          />
          <button type="button" className="tap tap-outline aspect-square shrink-0 px-0" aria-pressed={visible} aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible((v) => !v)}>
            {visible ? <EyeOff className="size-6" aria-hidden /> : <Eye className="size-6" aria-hidden />}
          </button>
        </div>
        <span className="text-sm font-normal text-muted-foreground">6 caractères minimum. À transmettre vous-même à la personne.</span>
      </div>
    </>
  );
}

/** Création (concession = null) ou modification d'une concession. */
export function ConcessionDialog({ concession, maConcessionId, onFerme }: { concession: ConcessionGeree | null; maConcessionId: string; onFerme: () => void }) {
  const qc = useQueryClient();
  const creer = useServerFn(creerConcession);
  const modifier = useServerFn(modifierConcession);
  const [nom, setNom] = useState(concession?.nom ?? "");
  const [adresse, setAdresse] = useState(concession?.adresse ?? "");
  const [telephone, setTelephone] = useState(concession?.telephone ?? "");
  const [emailSecretariat, setEmailSecretariat] = useState(concession?.emailSecretariat ?? "");
  const [active, setActive] = useState(concession?.active ?? true);
  const [avecAdmin, setAvecAdmin] = useState(false);
  const [admin, setAdmin] = useState<Compte>(COMPTE_VIDE);
  const [erreur, setErreur] = useState("");

  const envoi = useMutation({
    mutationFn: () => {
      const coordonnees = { nom, adresse, telephone, emailSecretariat };
      return concession ? modifier({ data: { ...coordonnees, id: concession.id, active } }) : creer({ data: { ...coordonnees, admin: avecAdmin ? admin : null } });
    },
    onSuccess: (resultat) => {
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success(concession ? "Concession modifiée" : `Concession « ${nom.trim()} » créée`);
      // Le nom ou la suspension changent aussi ce que montre le reste de l'application.
      void qc.invalidateQueries();
      onFerme();
    },
    onError: (e) => setErreur(messageEchec(e)),
  });

  function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    envoi.mutate();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !envoi.isPending && onFerme()}>
      <DialogContent className={CONTENU}>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{concession ? "Modifier la concession" : "Nouvelle concession"}</DialogTitle>
          <DialogDescription className="text-base">
            {concession ? "Coordonnées et accès de cette concession." : "La concession démarre vide. Vous pouvez créer son premier compte Admin en même temps."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={valider} className="flex flex-col gap-4">
          <label className={ETIQUETTE}>
            Nom de la concession
            <input className="field font-normal" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} required />
          </label>
          <label className={ETIQUETTE}>
            Adresse
            <input className="field font-normal" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={500} />
          </label>
          <label className={ETIQUETTE}>
            Téléphone
            <input type="tel" className="field font-normal" value={telephone} onChange={(e) => setTelephone(e.target.value)} maxLength={50} />
          </label>
          <label className={ETIQUETTE}>
            E-mail du secrétariat
            <input type="email" className="field font-normal" value={emailSecretariat} onChange={(e) => setEmailSecretariat(e.target.value)} maxLength={320} />
          </label>

          {concession ? (
            <label className="panel flex items-center gap-3 p-4 font-semibold">
              <input type="checkbox" className="bigcheck" checked={active} disabled={concession.id === maConcessionId} onChange={(e) => setActive(e.target.checked)} />
              <span>
                Accès actif
                <span className="block text-sm font-normal text-muted-foreground">
                  {concession.id === maConcessionId
                    ? "Votre propre concession ne peut pas être suspendue."
                    : "Décoché, l'accès est suspendu : les membres ne voient plus rien, les données sont conservées."}
                </span>
              </span>
            </label>
          ) : (
            <>
              <label className="panel flex items-center gap-3 p-4 font-semibold">
                <input type="checkbox" className="bigcheck" checked={avecAdmin} onChange={(e) => setAvecAdmin(e.target.checked)} />
                Créer aussi son premier compte Admin
              </label>
              {avecAdmin && <ChampsCompte compte={admin} onChange={setAdmin} prefixe="premier-admin" />}
            </>
          )}

          {erreur && (
            <p role="alert" className={ERREUR}>
              {erreur}
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" className="tap tap-outline" disabled={envoi.isPending} onClick={onFerme}>
              Annuler
            </button>
            <button type="submit" className="tap tap-action" disabled={envoi.isPending}>
              {envoi.isPending ? "Enregistrement…" : concession ? "Enregistrer" : "Créer la concession"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Utilisateurs d'une concession : liste, ajout, changement de rôle, désactivation puis suppression définitive. */
export function EquipeDialog({ concession, monId, onFerme }: { concession: ConcessionGeree; monId: string; onFerme: () => void }) {
  const qc = useQueryClient();
  const lister = useServerFn(listerUtilisateurs);
  const ajouter = useServerFn(ajouterUtilisateur);
  const changerRole = useServerFn(changerRoleUtilisateur);
  const supprimer = useServerFn(supprimerUtilisateur);
  const reinitialiser = useServerFn(reinitialiserMotDePasseUtilisateur);
  const reset = useMutation({ mutationFn: (id: string) => reinitialiser({ data: { id, concessionId: concession.id } }), onSuccess: r => r.ok ? toast.success("E-mail de réinitialisation envoyé.") : toast.error(r.erreur), onError: e => toast.error(messageEchec(e)) });
  const cle = ["super-admin", "utilisateurs", concession.id] as const;
  const equipe = useQuery({ queryKey: cle, queryFn: () => lister({ data: { concessionId: concession.id } }) });
  const [compte, setCompte] = useState<Compte>(COMPTE_VIDE);
  const [role, setRole] = useState<Role>("tech");
  const [erreur, setErreur] = useState("");
  const [aSupprimer, setASupprimer] = useState<string | null>(null);
  const [aEffacer, setAEffacer] = useState<UtilisateurGere | null>(null);
  const rafraichir = () => {
    void qc.invalidateQueries({ queryKey: cle });
    void qc.invalidateQueries({ queryKey: CLE_CONCESSIONS });
    void qc.invalidateQueries({ queryKey: ["equipe"] });
  };

  const ajout = useMutation({
    mutationFn: () => ajouter({ data: { ...compte, role, concessionId: concession.id } }),
    onSuccess: (resultat) => {
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success(`${compte.nomComplet.trim()} a été ajouté à ${concession.nom}`);
      setCompte(COMPTE_VIDE);
      setRole("tech");
      rafraichir();
    },
    onError: (e) => setErreur(messageEchec(e)),
  });
  const modifRole = useMutation({
    mutationFn: (v: { u: UtilisateurGere; role: Role }) => changerRole({ data: { concessionId: concession.id, id: v.u.id, role: v.role } }),
    onSuccess: (resultat, v) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(`${v.u.nomComplet || "L'utilisateur"} est maintenant ${LIBELLE_ROLE[v.role]}`);
    },
    onError: (e) => toast.error(messageEchec(e)),
    onSettled: rafraichir,
  });
  const suppression = useMutation({
    mutationFn: (u: UtilisateurGere) => supprimer({ data: { concessionId: concession.id, id: u.id } }),
    onSuccess: (resultat, u) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(`${u.nomComplet || "L'utilisateur"} a été désactivé`);
      setASupprimer(null);
    },
    onError: (e) => toast.error(messageEchec(e)),
    onSettled: rafraichir,
  });

  function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    ajout.mutate();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onFerme()}>
      <DialogContent className={CONTENU}>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Équipe — {concession.nom}</DialogTitle>
          <DialogDescription className="text-base">Utilisateurs de cette concession{equipe.data ? ` (${equipe.data.length})` : ""}.</DialogDescription>
        </DialogHeader>

        {equipe.isPending && <p role="status" className="text-muted-foreground">Chargement…</p>}
        {equipe.isError && (
          <p role="alert" className={ERREUR}>
            {messageEchec(equipe.error)}
          </p>
        )}
        {equipe.data?.length === 0 && <p className="text-muted-foreground">Aucun utilisateur pour l'instant.</p>}
        <ul className="flex flex-col gap-3">
          {equipe.data?.map((u) => {
            const moi = u.id === monId;
            return (
              <li key={u.id} className="panel flex flex-col gap-2 p-3">
                <p className="min-w-0">
                  <span className="block truncate text-lg font-semibold">
                    {u.nomComplet || "Sans nom"}
                    {moi && <span className="font-normal text-muted-foreground"> (vous)</span>}
                  </span>
                  <span className="block break-all text-sm text-muted-foreground">{u.email || "E-mail inconnu"}</span>
                </p>
                {u.actif === false ? (
                  <>
                    <p className="text-muted-foreground">Compte désactivé · historique conservé.</p>
                    {!moi && (
                      <button type="button" className="tap tap-outline text-destructive" onClick={() => setAEffacer(u)}>
                        <Trash2 className="size-5 shrink-0" aria-hidden />
                        Supprimer définitivement
                      </button>
                    )}
                  </>
                ) : moi ? (
                  <p className="text-sm font-semibold">{LIBELLE_ROLE[u.role]} · votre compte ne se modifie pas ici.</p>
                ) : aSupprimer === u.id ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm font-semibold text-destructive">
                      Son accès sera désactivé. Ses messages, interventions, feuilles d’astreinte et stock camion sont conservés.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="tap tap-outline" disabled={suppression.isPending} onClick={() => setASupprimer(null)}>
                        Annuler
                      </button>
                      <button type="button" className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={suppression.isPending} onClick={() => suppression.mutate(u)}>
                        {suppression.isPending ? "Désactivation…" : "Désactiver"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <select
                      className="field font-normal"
                      aria-label={`Rôle de ${u.nomComplet || "cet utilisateur"}`}
                      value={u.role}
                      disabled={modifRole.isPending}
                      onChange={(e) => modifRole.mutate({ u, role: enRole(e.target.value) })}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {LIBELLE_ROLE[r]}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="tap tap-outline aspect-square shrink-0 px-0 text-destructive" aria-label={`Supprimer ${u.nomComplet || "cet utilisateur"}`} onClick={() => setASupprimer(u.id)}>
                      <Trash2 className="size-6" aria-hidden />
                    </button>
                  </div>
                )}
                {!moi && u.actif !== false && <button type="button" className="tap tap-outline" disabled={reset.isPending} onClick={() => reset.mutate(u.id)}>Réinitialiser le mot de passe</button>}
              </li>
            );
          })}
        </ul>
        {aEffacer && <EffacerDialog concessionId={concession.id} utilisateur={aEffacer} onFerme={() => setAEffacer(null)} onFait={rafraichir} />}

        <form onSubmit={valider} className="mt-2 flex flex-col gap-4 border-t pt-4">
          <h3 className="flex items-center gap-2 text-xl font-bold">
            <UserPlus className="size-6" aria-hidden />
            Ajouter un utilisateur
          </h3>
          <ChampsCompte compte={compte} onChange={setCompte} prefixe="nouvel-utilisateur" />
          <label className={ETIQUETTE}>
            Rôle
            <select className="field font-normal" value={role} onChange={(e) => setRole(enRole(e.target.value))}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {LIBELLE_ROLE[r]}
                </option>
              ))}
            </select>
          </label>
          {erreur && (
            <p role="alert" className={ERREUR}>
              {erreur}
            </p>
          )}
          <button type="submit" className="tap tap-action w-full" disabled={ajout.isPending}>
            {ajout.isPending ? "Création du compte…" : "Ajouter à cette concession"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Avertissement avant d'effacer pour de bon un compte désactivé : ce qui disparaît et ce qui reste. */
function EffacerDialog({ concessionId, utilisateur: u, onFerme, onFait }: { concessionId: string; utilisateur: UtilisateurGere; onFerme: () => void; onFait: () => void }) {
  const lire = useServerFn(bilanSuppressionUtilisateur);
  const effacer = useServerFn(supprimerDefinitivementUtilisateur);
  const cible = { concessionId, id: u.id };
  const lecture = useQuery({ queryKey: ["super-admin", "bilan-compte", u.id], queryFn: () => lire({ data: cible }), gcTime: 0 });
  const [erreur, setErreur] = useState("");
  const nom = u.nomComplet || "cet utilisateur";
  const bilan = lecture.data?.ok ? lecture.data.bilan : null;
  const illisible = lecture.isError ? messageEchec(lecture.error) : lecture.data && !lecture.data.ok ? lecture.data.erreur : "";
  const suppression = useMutation({
    mutationFn: () => effacer({ data: cible }),
    onSuccess: (resultat) => {
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success(`Compte de ${nom} supprimé définitivement`);
      onFait();
      onFerme();
    },
    onError: (e) => setErreur(messageEchec(e)),
  });
  return (
    <AlertDialog open onOpenChange={(o) => !o && !suppression.isPending && onFerme()}>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-2xl">Supprimer définitivement {nom} ?</AlertDialogTitle>
          <AlertDialogDescription className="break-words text-base">
            Attention : cette action est irréversible. Le compte {u.email} disparaît et ne pourra plus être réactivé.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {bilan ? (
          <div className={ERREUR + " flex flex-col gap-2"}>
            <p>
              Seront effacés : {bilan.astreintes} ligne(s) d'heures d'astreinte, {bilan.messages} message(s), {bilan.stock} ligne(s) de stock camion et de commandes, ses questions à l'IA et ses réglages.
            </p>
            <p className="text-foreground">Seront conservées : {bilan.interventions} intervention(s), avec son nom.</p>
          </div>
        ) : illisible ? (
          <p role="alert" className={ERREUR}>
            {illisible}
          </p>
        ) : (
          <p role="status" className="text-muted-foreground">
            Vérification de ce qui sera effacé…
          </p>
        )}
        {erreur && (
          <p role="alert" className={ERREUR}>
            {erreur}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="tap tap-outline" disabled={suppression.isPending}>
            Annuler
          </AlertDialogCancel>
          <AlertDialogAction
            className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={!bilan || suppression.isPending}
            onClick={(e) => {
              e.preventDefault();
              setErreur("");
              suppression.mutate();
            }}
          >
            {suppression.isPending ? "Suppression…" : "Supprimer définitivement"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Suppression définitive : le bouton ne s'active qu'une fois le nom exact retapé. */
export function SupprimerDialog({ concession, onFerme }: { concession: ConcessionGeree; onFerme: () => void }) {
  const qc = useQueryClient();
  const supprimer = useServerFn(supprimerConcession);
  const [saisie, setSaisie] = useState("");
  const [erreur, setErreur] = useState("");
  const suppression = useMutation({
    mutationFn: () => supprimer({ data: { id: concession.id, nomConfirme: saisie } }),
    onSuccess: (resultat) => {
      // Tout se recharge : si la concession supprimée était ouverte, le bandeau et les données disparaissent.
      void qc.invalidateQueries();
      if (!resultat.ok) return setErreur(resultat.erreur);
      toast.success(`Concession « ${concession.nom} » supprimée`);
      onFerme();
    },
    onError: (e) => setErreur(messageEchec(e)),
  });
  return (
    <AlertDialog open onOpenChange={(o) => !o && !suppression.isPending && onFerme()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-2xl">Supprimer « {concession.nom} » ?</AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            Tout est effacé définitivement : {concession.membres} compte(s), {concession.fermes} ferme(s), {concession.equipements} équipement(s), {concession.interventions} intervention(s), ainsi que les pièces,
            documents, photos et feuilles d'astreinte. Pour seulement couper l'accès, suspendez plutôt la concession.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className={ETIQUETTE}>
          <span>
            Retapez le nom exact pour confirmer : <span className="font-mono">{concession.nom}</span>
          </span>
          <input className="field font-normal" value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </label>
        {erreur && (
          <p role="alert" className={ERREUR}>
            {erreur}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="tap tap-outline" disabled={suppression.isPending}>
            Annuler
          </AlertDialogCancel>
          <AlertDialogAction
            className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={saisie !== concession.nom || suppression.isPending}
            onClick={(e) => {
              e.preventDefault();
              setErreur("");
              suppression.mutate();
            }}
          >
            {suppression.isPending ? "Suppression…" : "Supprimer définitivement"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
