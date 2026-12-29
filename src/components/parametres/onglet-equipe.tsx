import { estAdminConcession } from "@/lib/traite";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Copy, Eye, EyeOff, LogOut, Phone, Trash2, UserPlus, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useDeconnexion } from "@/hooks/use-deconnexion";
import { chargerEquipe } from "@/lib/donnees";
import { ajouterMembre, changerRoleMembre, chargerDroitsValeurEquipe, chargerTelephonesEquipe, definirTelephoneMembre, definirValeurPiecesMembre, retirerMembre, reactiverMembre, reinitialiserMotDePasseMembre } from "@/lib/equipe.functions";
import { remplaçantValide, nettoyerTelephone, telephoneValide } from "@/lib/relais-regles";
import { definirDroitConseil } from "@/lib/conseil.functions";
import { useStore } from "@/lib/store";
import { droitsConseil, LIBELLE_ROLE, type DroitsConseil, type Membre, type Role } from "@/lib/traite";

const ROLES_DE_BASE: Role[] = ["tech", "secretaire", "admin"];
const enRole = (v: string): Role => [...ROLES_DE_BASE, "conseiller_performance" as const].find((r) => r === v) ?? "tech";

/** Le serveur n'a pas répondu normalement : on montre la raison reçue, jamais un texte vague. */
function messageEchec(e: unknown): string {
  const detail = e instanceof Error ? e.message : String(e);
  if (/unauthorized/i.test(detail)) return "Session expirée : reconnectez-vous, puis réessayez.";
  return `Le serveur n'a pas répondu correctement : ${detail || "réseau indisponible"}`;
}

/** « Téléphone mobile » d'un membre, réglé par l'administrateur : sert au renvoi d'appels de l'astreinte. */
function ChampTelephone({ membre, valeur, enregistrer }: { membre: Membre; valeur: string; enregistrer: (telephone: string) => Promise<boolean> }) {
  const [saisie, setSaisie] = useState(valeur);
  const [envoi, setEnvoi] = useState(false);
  const propre = nettoyerTelephone(saisie);
  const valide = telephoneValide(propre);
  const id = `telephone-${membre.id}`;
  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!valide || envoi) return;
    setEnvoi(true);
    // Les espaces sont retirés à l'enregistrement : le champ montre ce qui est gardé.
    if (await enregistrer(propre)) setSaisie(propre);
    setEnvoi(false);
  }
  return (
    <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-semibold">
        <Phone className="size-4" aria-hidden />
        Téléphone mobile
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <input id={id} type="tel" inputMode="tel" autoComplete="off" className="field font-normal" placeholder="0612345678" maxLength={30} value={saisie} onChange={(e) => setSaisie(e.target.value)} aria-invalid={!valide} />
        <button type="submit" className="tap tap-outline px-4" disabled={!valide || envoi || propre === valeur}>
          {envoi ? "Envoi…" : "Enregistrer"}
        </button>
      </div>
      {!valide && <span className="text-sm text-destructive-text">Numéro invalide : par exemple 0612345678.</span>}
    </form>
  );
}

/** Super-Admin : qui voit l'onglet et la case « Conseil de performance ». */
function CasesConseil({ membre, droits, enCours, basculer }: { membre: Membre; droits: DroitsConseil; enCours: boolean; basculer: (droit: "onglet" | "creer", actif: boolean) => void }) {
  const cases = [
    { droit: "onglet", titre: "Voit l'onglet « Conseil de performance »", coche: droits.onglet },
    { droit: "creer", titre: "Peut saisir un « Conseil de performance »", coche: droits.creer },
  ] as const;
  return (
    <fieldset className="flex flex-col gap-1 rounded-xl border-2 border-border bg-background px-3 py-2">
      <legend className="px-1 text-sm font-semibold text-muted-foreground">Conseil de performance</legend>
      {cases.map((c) => (
        <label key={c.droit} className="flex min-h-12 cursor-pointer items-center gap-3">
          <input type="checkbox" className="size-6 shrink-0 accent-primary" aria-label={`${c.titre} — ${membre.nomComplet || "membre"}`} checked={c.coche} disabled={enCours} onChange={(e) => basculer(c.droit, e.target.checked)} />
          <span className="min-w-0 font-semibold">{c.titre}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function OngletEquipe({ email: emailCompte }: { email: string }) {
  const { profil } = useStore();
  const deconnexion = useDeconnexion();
  const qc = useQueryClient();
  const equipe = useQuery({ queryKey: ["equipe", profil.id], queryFn: () => chargerEquipe(profil.concessionId) });
  // Le rôle et les cases « Conseil de performance » n'existent qu'une fois le script exécuté.
  const moduleConseil = equipe.data?.some((m) => m.conseilCreer !== undefined) === true;
  // Ce rôle ouvre le Conseil de performance : seul le Super-Admin le propose (un membre qui l'a déjà le garde affiché).
  const rolesPour = (actuel?: Role): Role[] => (moduleConseil && (profil.superAdmin || actuel === "conseiller_performance") ? [...ROLES_DE_BASE, "conseiller_performance"] : ROLES_DE_BASE);
  const reglerConseil = useServerFn(definirDroitConseil);
  const [conseilEnCours, setConseilEnCours] = useState<string | null>(null);
  async function basculerConseil(m: Membre, droit: "onglet" | "creer", actif: boolean) {
    setConseilEnCours(m.id);
    try {
      const r = await reglerConseil({ data: { membreId: m.id, droit, actif } });
      if (r.ok) toast.success(`Accès mis à jour pour ${m.nomComplet || "ce membre"}.`);
      else toast.error(r.erreur);
    } catch (e) {
      toast.error(messageEchec(e));
    } finally {
      setConseilEnCours(null);
      void qc.invalidateQueries({ queryKey: ["equipe", profil.id] });
      if (m.id === profil.id) void qc.invalidateQueries({ queryKey: ["profil", profil.id] });
    }
  }
  const ajouter = useServerFn(ajouterMembre);
  const changerRole = useServerFn(changerRoleMembre);
  const retirer = useServerFn(retirerMembre);
  const reactiver = useServerFn(reactiverMembre);
  const reactivation = useMutation({ mutationFn: (id: string) => reactiver({ data: { id } }), onSuccess: r => r.ok ? toast.success("Membre réactivé : il peut se connecter avec son compte existant.") : toast.error(r.erreur), onError: e => toast.error(messageEchec(e)), onSettled: () => void qc.invalidateQueries({ queryKey: ["equipe", profil.id] }) });
  const [remplacantId, setRemplacantId] = useState("");
  const reinitialiser = useServerFn(reinitialiserMotDePasseMembre);
  const reset = useMutation({ mutationFn: (id: string) => reinitialiser({ data: { id } }), onSuccess: (r) => r.ok ? toast.success("E-mail de réinitialisation envoyé.") : toast.error(r.erreur), onError: () => toast.error("E-mail non envoyé. Réessayez.") });
  const lireTelephones = useServerFn(chargerTelephonesEquipe);
  const ecrireTelephone = useServerFn(definirTelephoneMembre);
  const [nomComplet, setNomComplet] = useState("");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [visible, setVisible] = useState(false);
  const [role, setRole] = useState<Role>("tech");
  const [erreur, setErreur] = useState("");
  const [aRetirer, setARetirer] = useState<Membre | null>(null);
  // Le Super-Admin n'est jamais bloqué, même avec un rôle de base technicien.
  const admin = estAdminConcession(profil);
  const lireDroitsValeur = useServerFn(chargerDroitsValeurEquipe);
  const ecrireDroitValeur = useServerFn(definirValeurPiecesMembre);
  const cleValeur = ["equipe-valeur-pieces", profil.id, profil.concessionId];
  const valeur = useQuery({ queryKey: cleValeur, queryFn: () => lireDroitsValeur(), enabled: estAdminConcession(profil) });
  const droitsValeur = valeur.data?.ok ? valeur.data : null;
  const [valeurEnCours, setValeurEnCours] = useState<string | null>(null);
  async function reglerValeur(m: Membre, actif: boolean) {
    setValeurEnCours(m.id);
    try {
      const r = await ecrireDroitValeur({ data: { id: m.id, actif } });
      if (r.ok) toast.success(actif ? `${m.nomComplet || "Ce membre"} voit maintenant la valeur des pièces.` : `${m.nomComplet || "Ce membre"} ne voit plus la valeur des pièces.`);
      else toast.error(r.erreur);
    } catch {
      toast.error("Le réglage n'a pas pu être enregistré. Réessayez.");
    } finally {
      setValeurEnCours(null);
      void qc.invalidateQueries({ queryKey: cleValeur });
    }
  }
  const cleTelephones = ["equipe-telephones", profil.id, profil.concessionId];
  const telephones = useQuery({ queryKey: cleTelephones, queryFn: () => lireTelephones(), enabled: admin });
  const numeros = telephones.data?.ok && telephones.data.colonne ? telephones.data.telephones : null;
  async function enregistrerTelephone(m: Membre, telephone: string): Promise<boolean> {
    try {
      const resultat = await ecrireTelephone({ data: { id: m.id, telephone } });
      if (!resultat.ok) {
        toast.error(resultat.erreur);
        return false;
      }
      toast.success(telephone ? `Téléphone de ${m.nomComplet || "ce membre"} enregistré : ${telephone}` : `Téléphone de ${m.nomComplet || "ce membre"} retiré`);
      await qc.invalidateQueries({ queryKey: cleTelephones });
      return true;
    } catch (e) {
      toast.error(messageEchec(e));
      return false;
    }
  }
  const rafraichir = () => qc.invalidateQueries({ queryKey: ["equipe", profil.id] });
  const echec = (message: string) => {
    setErreur(message);
    toast.error(message);
  };

  const ajout = useMutation({
    mutationFn: (membre: { nomComplet: string; email: string; motDePasse: string; role: Role }) => ajouter({ data: membre }),
    onSuccess: (resultat, variables) => {
      if (!resultat.ok) return echec(resultat.erreur);
      setErreur("");
      toast.success(`${variables.nomComplet.trim()} a été ajouté à l'équipe`);
      setNomComplet("");
      setEmail("");
      setMotDePasse("");
      setVisible(false);
      setRole("tech");
      void rafraichir();
    },
    onError: (e) => echec(messageEchec(e)),
  });

  const modifRole = useMutation({
    mutationFn: (v: { id: string; role: Role; nom: string }) => changerRole({ data: { id: v.id, role: v.role } }),
    onSuccess: (resultat, v) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(`${v.nom || "Le membre"} est maintenant ${LIBELLE_ROLE[v.role]}`);
    },
    onError: (e) => toast.error(messageEchec(e)),
    onSettled: () => void rafraichir(),
  });

  const retrait = useMutation({
    mutationFn: (m: Membre) => retirer({ data: { id: m.id, remplacantId: remplacantId || null } }),
    onSuccess: (resultat, m) => {
      if (!resultat.ok) return void toast.error(resultat.erreur);
      toast.success(`${m.nomComplet || "Le membre"} a été désactivé`);
      setARetirer(null);
    },
    onError: (e) => toast.error(messageEchec(e)),
    onSettled: () => void rafraichir(),
  });

  function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    ajout.mutate({ nomComplet, email, motDePasse, role });
  }

  async function copierMotDePasse() {
    try {
      await navigator.clipboard.writeText(motDePasse);
      toast.success("Mot de passe copié");
    } catch {
      toast.error("La copie a été refusée par le navigateur.");
    }
  }

  const etiquette = "flex flex-col gap-1.5 font-semibold";
  const carre = "tap tap-outline aspect-square shrink-0 px-0";

  return (
    <section aria-label="Équipe et compte">
      <div className="panel overflow-hidden">
        <div className="bg-primary p-5 text-primary-foreground">
          <p className="flex items-center gap-2 text-primary-foreground/85">
            <Building2 className="size-5 shrink-0" aria-hidden />
            Concession
          </p>
          <p className="font-display text-3xl font-bold leading-tight">{profil.concessionNom}</p>
        </div>
        <div className="flex flex-col gap-3 p-5">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <UserRound className="size-6" aria-hidden />
            Mon compte
          </h2>
          <p className="text-lg">
            <strong>{profil.nomComplet || "Sans nom"}</strong> · {LIBELLE_ROLE[profil.role]}
            {emailCompte && <span className="block break-all text-muted-foreground">{emailCompte}</span>}
          </p>
          <button type="button" className="tap tap-outline w-full text-destructive" onClick={() => void deconnexion()}>
            <LogOut className="size-6" aria-hidden />
            Déconnexion
          </button>
        </div>
      </div>

      <h2 className="mt-7 text-3xl font-bold">Équipe{equipe.data ? ` (${equipe.data.length})` : ""}</h2>
      {equipe.isError && (
        <p role="alert" className="panel mt-3 p-4 font-semibold">
          L'équipe n'a pas pu être chargée.
        </p>
      )}
      {admin && telephones.data?.ok && !telephones.data.colonne && (
        <p className="panel mt-3 p-4 text-muted-foreground">Les numéros de téléphone mobile (renvoi d'appels de l'astreinte) ne sont pas encore activés dans la base.</p>
      )}
      <ul className="mt-3 flex flex-col gap-3">
        {equipe.data?.map((m) => {
          const moi = m.id === profil.id;
          const gerable = admin && !moi && m.actif !== false;
          return (
            <li key={m.id} className="panel flex flex-col gap-3 p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <span className="truncate text-xl font-semibold">
                  {m.nomComplet || "Sans nom"}
                  {m.actif === false && <span className="font-normal text-muted-foreground"> (désactivé)</span>}
                  {moi && <span className="font-normal text-muted-foreground"> (vous)</span>}
                </span>
                {!gerable && (
                  <span
                    className={
                      "shrink-0 rounded-full px-3 py-0.5 text-sm font-bold " +
                      (m.role === "admin" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")
                    }
                  >
                    {LIBELLE_ROLE[m.role]}
                  </span>
                )}
              </div>
              {gerable && (
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <select
                    className="field font-normal"
                    aria-label={`Rôle de ${m.nomComplet || "ce membre"}`}
                    value={m.role}
                    disabled={modifRole.isPending}
                    onChange={(e) => modifRole.mutate({ id: m.id, role: enRole(e.target.value), nom: m.nomComplet })}
                  >
                    {rolesPour(m.role).map((r) => (
                      <option key={r} value={r}>
                        {LIBELLE_ROLE[r]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className={carre + " text-destructive"} aria-label={`Retirer ${m.nomComplet || "ce membre"} de l'équipe`} onClick={() => { setRemplacantId(""); setARetirer(m); }}>
                    <Trash2 className="size-6" aria-hidden />
                  </button>
                </div>
              )}
              {admin && !moi && m.actif === false && <button type="button" className="tap tap-outline" disabled={reactivation.isPending} onClick={() => reactivation.mutate(m.id)}>Réactiver</button>}
              {gerable && <button type="button" className="tap tap-outline" disabled={reset.isPending} onClick={() => reset.mutate(m.id)}>Réinitialiser le mot de passe</button>}
              {profil.superAdmin && moduleConseil && m.actif !== false && (
                <CasesConseil membre={m} droits={droitsConseil({ role: m.role, superAdmin: moi && profil.superAdmin, onglet: m.conseilOnglet, creer: m.conseilCreer })} enCours={conseilEnCours === m.id} basculer={(droit, actif) => void basculerConseil(m, droit, actif)} />
              )}
              {admin && m.actif !== false && (m.role === "tech" || m.role === "conseiller_performance") && droitsValeur && (
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 border-border bg-background px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-6 shrink-0 accent-primary"
                    checked={droitsValeur.droits[m.id] === true}
                    disabled={!droitsValeur.colonne || valeurEnCours === m.id || profil.inspection !== null}
                    onChange={(e) => void reglerValeur(m, e.target.checked)}
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold">Voir valeur des pièces</span>
                    <span className="block text-sm text-muted-foreground">
                      {droitsValeur.colonne ? "Montant en € HT des pièces posées par robot, dans les Stats." : "Réglage pas encore activé dans la base."}
                    </span>
                  </span>
                </label>
              )}
              {admin && m.actif !== false && numeros && <ChampTelephone key={numeros[m.id] ?? ""} membre={m} valeur={numeros[m.id] ?? ""} enregistrer={(t) => enregistrerTelephone(m, t)} />}
            </li>
          );
        })}
      </ul>

      {admin ? (
        <section className="panel mt-6 p-5">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <UserPlus className="size-6" aria-hidden />
            Ajouter un membre
          </h2>
          <p className="mt-1 text-muted-foreground">
            Le compte est créé tout de suite dans votre concession, sans e-mail de confirmation. Transmettez vous-même l'e-mail et le mot de passe provisoire à votre collègue.
          </p>
          <form onSubmit={valider} className="mt-4 flex flex-col gap-4">
            <label className={etiquette}>
              Nom complet
              <input className="field font-normal" value={nomComplet} onChange={(e) => setNomComplet(e.target.value)} maxLength={200} autoComplete="off" required />
            </label>
            <label className={etiquette}>
              E-mail
              <input type="email" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
            </label>
            <div className={etiquette}>
              <label htmlFor="mdp-provisoire">Mot de passe provisoire</label>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
                <input
                  id="mdp-provisoire"
                  type={visible ? "text" : "password"}
                  className="field font-mono font-normal"
                  value={motDePasse}
                  onChange={(e) => setMotDePasse(e.target.value)}
                  minLength={6}
                  maxLength={72}
                  autoComplete="new-password"
                  required
                />
                <button type="button" className={carre} aria-pressed={visible} aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setVisible((v) => !v)}>
                  {visible ? <EyeOff className="size-6" aria-hidden /> : <Eye className="size-6" aria-hidden />}
                </button>
                <button type="button" className={carre} aria-label="Copier le mot de passe" disabled={!motDePasse} onClick={() => void copierMotDePasse()}>
                  <Copy className="size-6" aria-hidden />
                </button>
              </div>
              <span className="text-sm font-normal text-muted-foreground">6 caractères minimum.</span>
            </div>
            <label className={etiquette}>
              Rôle
              <select className="field font-normal" value={role} onChange={(e) => setRole(enRole(e.target.value))}>
                {rolesPour().map((r) => (
                  <option key={r} value={r}>
                    {LIBELLE_ROLE[r]}
                  </option>
                ))}
              </select>
            </label>
            {erreur && (
              <p role="alert" className="rounded-xl border-2 border-destructive bg-destructive/10 p-3 font-semibold text-destructive">
                {erreur}
              </p>
            )}
            <button type="submit" className="tap tap-action w-full" disabled={ajout.isPending}>
              {ajout.isPending ? "Création du compte…" : "Ajouter à l'équipe"}
            </button>
          </form>
        </section>
      ) : (
        <p className="panel mt-6 p-4 text-muted-foreground">Seul l'admin de la concession peut ajouter des membres.</p>
      )}

      <AlertDialog open={aRetirer !== null} onOpenChange={(o) => !o && !retrait.isPending && setARetirer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display text-2xl">Retirer {aRetirer?.nomComplet || "ce membre"} de l'équipe ?</AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              Son compte sera désactivé et il ne pourra plus accéder à l’application. Ses messages, interventions, feuilles d’astreinte et stock camion sont conservés intégralement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex flex-col gap-2 font-semibold">Remplaçant pour les gardes (obligatoire si programmé)
            <select className="field" value={remplacantId} disabled={retrait.isPending} onChange={e => setRemplacantId(e.target.value)}>
              <option value="">Aucun remplaçant</option>
              {equipe.data?.filter(m => m.id !== aRetirer?.id && m.actif !== false && (m.role === "tech" || m.role === "admin") && remplaçantValide(aRetirer?.id ?? "", { id: m.id, actif: true, telephone: numeros?.[m.id] ?? "" })).map(m => <option key={m.id} value={m.id}>{m.nomComplet}</option>)}
            </select>
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel className="tap tap-outline" disabled={retrait.isPending}>
              Annuler
            </AlertDialogCancel>
            <AlertDialogAction
              className="tap bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={retrait.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (aRetirer) retrait.mutate(aRetirer);
              }}
            >
              {retrait.isPending ? "Désactivation…" : "Désactiver"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
