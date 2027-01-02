// La semaine affichée par les vues « Moi » et « Équipe », et les fenêtres de détail et de saisie.
import { Link } from "@tanstack/react-router";
import { MoonStar, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { TantQuOnYEstRendezVous } from "@/components/agenda-tant-quon-y-est";
import { useCreneauxManuels, usePlanningImporte } from "@/components/planning-agenda";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePlanningAlobees } from "@/lib/agenda";
import { JOURS_LONGS, semaineAstreinte } from "@/lib/agenda-regles";
import type { EtatAgenda } from "@/lib/agenda.functions";
import { binomesDe, clePorteur, couleursDe, horaireCourt, joursAffiches, prenomsCourts, rolesDuJour } from "@/lib/agenda-vue";
import type { RendezVous } from "@/lib/alobees.server";
import { LIBELLES_TYPE, peutGererCreneau } from "@/lib/planning-regles";
import type { CreneauImporte } from "@/lib/planning.server";
import { useStore } from "@/lib/store";
import { ajouterJours, formatDate, jourSemaine, tantQueTuYEs } from "@/lib/traite";

export type DonneesAgenda = Extract<EtatAgenda, { etat: "ok" }>;

/** 0 = lundi. */
export const rangJour = (jour: string) => (jourSemaine(jour) + 6) % 7;
export const nomDuJour = (jour: string) => JOURS_LONGS[rangJour(jour)] ?? "";
export const dateSansAnnee = (jour: string) => formatDate(jour).replace(/ \d{4}$/, "");

/** Tout ce qu'il faut pour dessiner une semaine, lu une seule fois pour l'écran et ses fenêtres. */
export function useSemaine(donnees: DonneesAgenda, semaine: string) {
  const { profil } = useStore();
  const consultee = semaineAstreinte(semaine, donnees.creneaux, donnees.surcharges);
  const planning = usePlanningAlobees(semaine, donnees.alobees);
  const importe = usePlanningImporte(semaine);
  const prenoms = useMemo(() => prenomsCourts(donnees.membres, donnees.creneaux), [donnees.membres, donnees.creneaux]);
  const couleurs = couleursDe(donnees.membres, [...importe.bandeaux, ...importe.evenements]);
  const rdv: RendezVous[] = planning?.etat === "ok" ? planning.rendezVous : [];
  const jours = joursAffiches(semaine, [...importe.evenements.map((e) => e.jour), ...rdv.map((r) => r.debut.slice(0, 10)), ...importe.bandeaux.flatMap((b) => b.jours ?? [])]);
  const compte = { userId: profil.id, ecriture: donnees.ecriture, gestion: donnees.gestion };

  const creneauxDe = (jour: string, cle: string) => importe.evenements.filter((c) => c.jour === jour && clePorteur(c) === cle);
  const rolesDe = (jour: string, cle: string) => rolesDuJour(importe.bandeaux, semaine, jour, cle);
  const rdvDe = (jour: string, cle: string) => rdv.filter((r) => r.techId === cle && r.debut.slice(0, 10) === jour).sort((a, b) => a.debut.localeCompare(b.debut));
  /** « garde » ce jour-là, « a-definir » entre les deux du binôme, null : pas d'astreinte. */
  const gardeDe = (jour: string, id: string): "garde" | "a-definir" | null => {
    const rang = consultee.techs.findIndex((t) => t.id === id) + 1;
    const garde = consultee.jours[rangJour(jour)];
    return rang === 0 ? null : garde === rang ? "garde" : garde === null ? "a-definir" : null;
  };
  const prenomDe = (c: { technicienId: string | null; technicienNom: string }) => (c.technicienId ? prenoms[c.technicienId] : undefined) ?? c.technicienNom;
  const binomes = (c: CreneauImporte) => binomesDe(c, importe.evenements).map(prenomDe);

  return { semaine, consultee, planning, importe, prenoms, couleurs, jours, compte, creneauxDe, rolesDe, rdvDe, gardeDe, prenomDe, binomes };
}
export type Semaine = ReturnType<typeof useSemaine>;

export type Saisie = { creneau?: CreneauImporte; jour: string; technicienId: string };

export function BadgeRole({ role }: { role: string }) {
  const astreinte = role.includes("Astreinte");
  return <span className={"inline-block max-w-full rounded-full px-2 py-0.5 text-xs font-bold leading-tight " + (astreinte ? "bg-astreinte-soft text-astreinte-soft-foreground" : "bg-secondary text-secondary-foreground")}>{role}</span>;
}

export function ListeRendezVous({ liste }: { liste: RendezVous[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {liste.map((r) => (
        <li key={r.id} className="rounded-lg bg-secondary px-2.5 py-1.5 text-sm text-secondary-foreground">
          <span className="font-bold">
            {r.debut.slice(11, 16)}
            {r.fin.slice(11, 16) && `–${r.fin.slice(11, 16)}`}
          </span>{" "}
          {r.titre}
          {r.lieu && <span className="block text-xs opacity-80">{r.lieu}</span>}
          <TantQuOnYEstRendezVous rendezVous={r} />
        </li>
      ))}
    </ul>
  );
}

/** Carte d'un créneau : chantier, horaire, binôme, rappels de la ferme, et saisie manuelle modifiable. */
export function CarteCreneau({ creneau: c, s, ouvrir, detaillee = false }: { creneau: CreneauImporte; s: Semaine; ouvrir: (saisie: Saisie) => void; detaillee?: boolean }) {
  const { fermes, equipements, rappels } = useStore();
  const { supprimer } = useCreneauxManuels();
  const [confirmer, setConfirmer] = useState(false);
  const ferme = fermes.find((f) => f.id === c.fermeId);
  const avec = s.binomes(c);
  const points = ferme ? tantQueTuYEs(ferme, equipements, rappels, "").rappels : [];
  const modifiable = c.manuel && c.technicienId !== null && peutGererCreneau(s.compte, c.technicienId);
  const couleur = (c.technicienId ? s.couleurs[c.technicienId] : undefined) ?? c.couleur;

  return (
    <li className="rounded-lg border border-l-4 border-border bg-card px-3 py-2" style={couleur ? { borderLeftColor: couleur } : undefined}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          {ferme ? (
            <Link to="/fermes/$fermeId" params={{ fermeId: ferme.id }} className="break-words font-bold leading-snug text-primary-text underline underline-offset-4">
              {c.titre}
            </Link>
          ) : (
            <p className="break-words font-bold leading-snug">{c.titre}</p>
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>{c.heureDebut ? `${c.heureDebut} – ${c.heureFin ?? "?"}` : "Journée"}</span>
            {avec.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-secondary-foreground">
                <Users className="size-3" aria-hidden />
                Avec {avec.join(", ")}
              </span>
            )}
            {detaillee && <span>{LIBELLES_TYPE[c.type]}</span>}
            {detaillee && ferme && <span>· Fiche : {ferme.nom}</span>}
          </p>
        </div>
        {modifiable && (
          <div className="flex shrink-0">
            <button type="button" className="flex size-11 items-center justify-center rounded-lg text-primary-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" aria-label={`Modifier le créneau ${c.titre}`} onClick={() => ouvrir({ creneau: c, jour: c.jour, technicienId: c.technicienId! })}>
              <Pencil className="size-5" aria-hidden />
            </button>
            <button type="button" className="flex size-11 items-center justify-center rounded-lg text-destructive-text hover:bg-secondary focus-visible:outline-3 focus-visible:outline-ring" aria-label={`Supprimer le créneau ${c.titre}`} onClick={() => setConfirmer(true)}>
              <Trash2 className="size-5" aria-hidden />
            </button>
          </div>
        )}
      </div>
      {confirmer && (
        <div role="alertdialog" aria-label="Supprimer ce créneau ?" className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="mr-auto">Supprimer ce créneau ?</span>
          <button type="button" className="tap-sm tap-outline" onClick={() => setConfirmer(false)}>
            Non
          </button>
          <button type="button" className="tap-sm bg-destructive text-destructive-foreground" onClick={() => void supprimer(c.id).then(() => setConfirmer(false))}>
            Supprimer
          </button>
        </div>
      )}
      {points.length > 0 && (
        <details className="mt-1">
          <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-warning bg-warning-soft px-2.5 text-xs font-bold text-warning-soft-foreground">Tant que tu y es ({points.length})</summary>
          <ul className="mt-1 text-sm">
            {points.map((p) => (
              <li key={p.id} className="break-words">
                • {p.robot} : {p.description}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

const LIGNE_AJOUT = "tap tap-outline min-h-12 w-full border-dashed text-base";

/** Tout ce que fait une personne un jour donné. */
export function DetailJour({ s, jour, cle, nom, ouvrir, fermer }: { s: Semaine; jour: string; cle: string; nom: string; ouvrir: (saisie: Saisie) => void; fermer: () => void }) {
  const creneaux = s.creneauxDe(jour, cle);
  const rdv = s.rdvDe(jour, cle);
  const roles = s.rolesDe(jour, cle);
  const garde = s.gardeDe(jour, cle);
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{nom}</DialogTitle>
          <DialogDescription>
            {nomDuJour(jour)} {formatDate(jour)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {(roles.length > 0 || garde) && (
            <p className="flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <BadgeRole key={r} role={r} />
              ))}
              {garde && <BadgeRole role={garde === "garde" ? "Astreinte : de garde ce jour" : "Astreinte : garde à définir"} />}
            </p>
          )}
          {creneaux.length > 0 && (
            <ul className="flex flex-col gap-2">
              {creneaux.map((c) => (
                <CarteCreneau key={c.id} creneau={c} s={s} ouvrir={ouvrir} detaillee />
              ))}
            </ul>
          )}
          {/* Nom du PDF non reconnu : on montre de qui il s'agit. */}
          {creneaux.some((c) => !c.technicienId) && <p className="text-sm text-muted-foreground">Nom lu dans le planning : {[...new Set(creneaux.map((c) => c.technicienNom || "inconnu"))].join(", ")}</p>}
          {rdv.length > 0 && <ListeRendezVous liste={rdv} />}
          {creneaux.length === 0 && rdv.length === 0 && <p className="text-muted-foreground">Aucun créneau ce jour-là.</p>}
          {!cle.startsWith("nom:") && peutGererCreneau(s.compte, cle) && !s.importe.baseAbsente && (
            <button type="button" className={LIGNE_AJOUT} onClick={() => ouvrir({ jour, technicienId: cle })}>
              <Plus className="size-5" aria-hidden />
              Ajouter un créneau
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** La semaine d'un seul technicien (appui sur son prénom dans la grille). */
export function DetailSemaine({ s, cle, nom, choisirJour, fermer }: { s: Semaine; cle: string; nom: string; choisirJour: (jour: string) => void; fermer: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{nom}</DialogTitle>
          <DialogDescription>Sa semaine. Touchez un jour pour le détail.</DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-1.5">
          {s.jours.map((jour) => {
            const creneaux = s.creneauxDe(jour, cle);
            const roles = s.rolesDe(jour, cle);
            return (
              <li key={jour}>
                <button type="button" className="tap tap-outline w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-base" onClick={() => choisirJour(jour)}>
                  <span>
                    {nomDuJour(jour)} {dateSansAnnee(jour)}
                    {s.gardeDe(jour, cle) === "garde" && <MoonStar className="ml-1.5 inline size-4" aria-label="de garde" />}
                  </span>
                  <span className="text-sm font-normal text-muted-foreground">{[...creneaux.map((c) => `${horaireCourt(c.heureDebut, c.heureFin)} ${c.titre}`), ...roles].join(" · ") || "Rien de planifié"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Bouton « + » et crayon : un créneau saisi à la main, jamais remplacé par un import. */
export function FormulaireCreneau({ s, saisie, membres, fermer }: { s: Semaine; saisie: Saisie; membres: { id: string; nom: string }[]; fermer: () => void }) {
  const { fermes } = useStore();
  const { enregistrer } = useCreneauxManuels();
  const c = saisie.creneau;
  const choix = s.compte.gestion ? membres : membres.filter((m) => m.id === s.compte.userId);
  const [technicienId, setTechnicien] = useState(choix.some((m) => m.id === saisie.technicienId) ? saisie.technicienId : (choix.find((m) => m.id === s.compte.userId)?.id ?? choix[0]?.id ?? ""));
  const [jour, setJour] = useState(saisie.jour);
  const [debut, setDebut] = useState(c ? (c.heureDebut ?? "") : "08:00");
  const [fin, setFin] = useState(c ? (c.heureFin ?? "") : "17:30");
  const [titre, setTitre] = useState(c?.titre ?? "");
  const [fermeId, setFerme] = useState(c?.fermeId ?? "");
  const [envoi, setEnvoi] = useState(false);
  const ordreFaux = debut !== "" && fin !== "" && fin <= debut;
  const pret = technicienId !== "" && jour !== "" && (titre.trim() !== "" || fermeId !== "") && !ordreFaux && !envoi;
  const ETIQUETTE = "flex flex-col gap-1 text-sm font-semibold";

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!pret) return;
    setEnvoi(true);
    const nomFerme = fermes.find((f) => f.id === fermeId)?.nom ?? "";
    const fait = await enregistrer({ ...(c ? { id: c.id } : {}), jour, heureDebut: debut || null, heureFin: fin || null, technicienId, titre: titre.trim() || nomFerme, fermeId: fermeId || null });
    setEnvoi(false);
    if (fait) fermer();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && fermer()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{c ? "Modifier le créneau" : "Nouveau créneau"}</DialogTitle>
          <DialogDescription>Saisi à la main : un import de planning ne l'efface jamais.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-3">
          <label className={ETIQUETTE}>
            Technicien
            <select className="field font-normal" value={technicienId} onChange={(e) => setTechnicien(e.target.value)} disabled={choix.length < 2}>
              {choix.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nom}
                </option>
              ))}
            </select>
          </label>
          <label className={ETIQUETTE}>
            Jour
            <input type="date" className="field font-normal" value={jour} min={ajouterJours(saisie.jour, -366)} max={ajouterJours(saisie.jour, 366)} required onChange={(e) => setJour(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={ETIQUETTE}>
              Début
              <input type="time" className="field font-normal" value={debut} onChange={(e) => setDebut(e.target.value)} />
            </label>
            <label className={ETIQUETTE}>
              Fin
              <input type="time" className="field font-normal" value={fin} onChange={(e) => setFin(e.target.value)} />
            </label>
          </div>
          {ordreFaux && (
            <p role="alert" className="text-sm font-semibold text-destructive-text">
              L'heure de fin doit être après l'heure de début.
            </p>
          )}
          <label className={ETIQUETTE}>
            Ferme (facultatif)
            <select className="field font-normal" value={fermeId} onChange={(e) => setFerme(e.target.value)}>
              <option value="">Aucune</option>
              {fermes.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nom}
                </option>
              ))}
            </select>
          </label>
          <label className={ETIQUETTE}>
            Titre
            <input className="field font-normal" value={titre} maxLength={200} placeholder={fermeId ? "Nom de la ferme si laissé vide" : "Ex. Entretien, Récup, Formation"} onChange={(e) => setTitre(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="tap tap-outline" onClick={fermer}>
              Annuler
            </button>
            <button type="submit" className="tap tap-primary" disabled={!pret}>
              {envoi ? "Envoi…" : "Enregistrer"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
