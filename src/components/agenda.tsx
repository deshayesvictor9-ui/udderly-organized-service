import { ChevronLeft, ChevronRight, Lock, MoonStar, Plus, PlugZap } from "lucide-react";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { OngletAstreinte } from "@/components/agenda-astreinte";
import { BadgeRole, CarteCreneau, DetailJour, DetailSemaine, FormulaireCreneau, ListeRendezVous, dateSansAnnee, nomDuJour, useSemaine, type DonneesAgenda, type Saisie, type Semaine } from "@/components/agenda-semaine";
import { ApercuAgendaTantQuOnYEst } from "@/components/agenda-tant-quon-y-est";
import { Page } from "@/components/page";
import { BoutonImportPdf, InfoDernierImport } from "@/components/planning-agenda";
import { useAgenda } from "@/lib/agenda";
import { JOURS_COURTS, JOURS_LONGS, libelleSemaine, lundiDe, nomsEquipe, resumeAstreinte } from "@/lib/agenda-regles";
import { clePorteur, horaireCourt, numeroSemaine, periodeCourte, titreCourt } from "@/lib/agenda-vue";
import type { PlanningAlobees } from "@/lib/alobees.server";
import { useStore } from "@/lib/store";
import { ajouterJours, aujourdhui } from "@/lib/traite";

export type VueAgenda = "moi" | "equipe" | "astreintes";
export type ReglageAgenda = { vue?: VueAgenda; s?: string | null; tech?: string | null; de?: string | null };
type Proprietes = { vue: VueAgenda; /** Lundi de la semaine consultée. */ semaine: string; tech: string | null; /** Premier lundi du planning d'astreinte, null : la semaine dernière. */ depuis: string | null; regler: (r: ReglageAgenda) => void };

const rangDe = (n: number) => JOURS_COURTS[n] ?? "";
const enumerer = (noms: string[]) => (noms.length <= 1 ? (noms[0] ?? "") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);

export function Agenda(proprietes: Proprietes) {
  const { etat, charge, erreur, recharger } = useAgenda();
  const { vue, semaine, regler } = proprietes;

  if (etat?.etat === "ok") return <AgendaOuvert donnees={etat} {...proprietes} />;
  return (
    <Cadre>
      <EnTete vue={vue} semaine={semaine} regler={regler} />
      {!charge && !erreur ? (
        <p className="text-muted-foreground">Chargement…</p>
      ) : etat?.etat === "base-absente" ? (
        <p className="panel p-5 text-lg" role="status">
          Le planning d'astreinte n'est pas encore activé dans la base.
          {etat.gestion && " Il s'affichera ici dès que le script SQL fourni aura été lancé dans Supabase."}
        </p>
      ) : (
        <div className="panel p-5 text-center" role="alert">
          <p className="text-lg">L'agenda n'a pas pu être chargé. Vérifiez le réseau.</p>
          <button type="button" className="tap tap-outline mt-3" onClick={recharger}>
            Réessayer
          </button>
        </div>
      )}
    </Cadre>
  );
}

function Cadre({ children }: { children: ReactNode }) {
  return (
    <Page className="flex max-w-5xl flex-col gap-3 px-3 pt-0">
      <h1 className="sr-only">Agenda</h1>
      {children}
    </Page>
  );
}

function AgendaOuvert({ donnees, vue, semaine, tech, depuis, regler }: Proprietes & { donnees: DonneesAgenda }) {
  const s = useSemaine(donnees, semaine);
  const [saisie, setSaisie] = useState<Saisie | null>(null);
  const [detail, setDetail] = useState<{ jour: string; cle: string; nom: string } | null>(null);
  const terrain = donnees.membres.filter((m) => m.terrain);
  const peutAjouter = s.compte.ecriture && (s.compte.gestion || terrain.some((m) => m.id === s.compte.userId));
  const ouvrir = (nouvelle: Saisie) => {
    setDetail(null);
    setSaisie(nouvelle);
  };
  const ajouter = () => {
    const jour = aujourdhui();
    ouvrir({ jour: lundiDe(jour) === semaine ? jour : semaine, technicienId: s.compte.userId });
  };
  const choisi = tech ? terrain.find((m) => m.id === tech) : undefined;

  return (
    <Cadre>
      <EnTete
        vue={vue}
        semaine={semaine}
        regler={regler}
        actions={
          <>
            {peutAjouter && (
              <button type="button" className={BOUTON + " bg-action text-action-foreground"} aria-label="Ajouter un créneau" title="Ajouter un créneau" disabled={s.importe.baseAbsente} onClick={ajouter}>
                <Plus className="size-6" aria-hidden />
              </button>
            )}
            {donnees.gestion && <BoutonImportPdf voirSemaine={(lundi) => regler({ s: lundi })} desactive={s.importe.baseAbsente} className={BOUTON + " gap-1.5 border border-border bg-card px-2.5 text-sm font-semibold"} />}
          </>
        }
      />
      <div role="tabpanel" id="contenu-agenda" aria-labelledby={`onglet-${vue}`} className="flex flex-col gap-3">
        {!donnees.ecriture && (
          <p className="flex items-center gap-2 rounded-lg bg-secondary px-3 py-2 text-sm font-medium text-secondary-foreground">
            <Lock className="size-4 shrink-0" aria-hidden />
            Mode Super-Admin : consultation seule.
          </p>
        )}
        {vue === "astreintes" ? (
          <OngletAstreinte donnees={donnees} semaine={semaine} depuis={depuis} regler={regler} />
        ) : (
          <>
            {s.importe.enEchec && (
              <p className="text-sm font-semibold" role="status">
                Planning importé non chargé. Vérifiez le réseau.
              </p>
            )}
            {vue === "moi" ? <MaSemaine donnees={donnees} s={s} ouvrir={ouvrir} /> : <GrilleEquipe donnees={donnees} s={s} voirJour={setDetail} voirTechnicien={(id) => regler({ tech: id })} />}
            {!(s.importe.present && s.planning?.etat === "non-configure") && <AvisAlobees planning={s.planning} />}
            {(donnees.gestion || s.importe.baseAbsente) && <InfoDernierImport dernierImport={s.importe.dernierImport} baseAbsente={s.importe.baseAbsente} />}
            <ApercuAgendaTantQuOnYEst />
          </>
        )}
      </div>

      {choisi && vue === "equipe" && !detail && !saisie && (
        <DetailSemaine
          s={s}
          cle={choisi.id}
          nom={choisi.nom}
          fermer={() => regler({ tech: null })}
          choisirJour={(jour) => {
            regler({ tech: null });
            setDetail({ jour, cle: choisi.id, nom: choisi.nom });
          }}
        />
      )}
      {detail && <DetailJour s={s} {...detail} ouvrir={ouvrir} fermer={() => setDetail(null)} />}
      {saisie && <FormulaireCreneau s={s} saisie={saisie} membres={terrain} fermer={() => setSaisie(null)} />}
    </Cadre>
  );
}

// ---------------------------------------------------------------------------
// En-tête fixe : semaine, actions et vues
// ---------------------------------------------------------------------------

const BOUTON = "flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-45";

/** Hauteur de l'en-tête de l'application, pour se coller juste dessous. */
function useSousEnTete(): number {
  const [haut, setHaut] = useState(64);
  useLayoutEffect(() => {
    const entete = document.querySelector<HTMLElement>("[data-entete-application]");
    if (!entete) return;
    const mesurer = () => setHaut(entete.offsetHeight);
    mesurer();
    if (typeof ResizeObserver === "undefined") return;
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(entete);
    return () => observateur.disconnect();
  }, []);
  return haut;
}

const VUES: { id: VueAgenda; label: string }[] = [
  { id: "moi", label: "Moi" },
  { id: "equipe", label: "Équipe" },
  { id: "astreintes", label: "Astreinte" },
];

function EnTete({ vue, semaine, regler, actions }: { vue: VueAgenda; semaine: string; regler: (r: ReglageAgenda) => void; actions?: ReactNode }) {
  const haut = useSousEnTete();
  const courante = lundiDe(aujourdhui());
  const fleche = BOUTON + " text-primary-text hover:bg-secondary";
  return (
    <div className="sticky z-30 -mx-3 flex flex-col gap-2 border-b border-border bg-background px-3 py-2" style={{ top: haut }}>
      <div className="flex items-center gap-1">
        <div className="flex min-w-0 flex-1 items-center sm:flex-none sm:gap-2">
          <button type="button" className={fleche} aria-label="Semaine précédente" title="Semaine précédente" onClick={() => regler({ s: ajouterJours(semaine, -7) })}>
            <ChevronLeft className="size-6" aria-hidden />
          </button>
          <p className="flex min-w-0 flex-1 flex-wrap justify-center gap-x-1.5 text-center font-display text-lg font-bold leading-tight sm:min-w-52" aria-live="polite">
            <span className="whitespace-nowrap">Sem. {numeroSemaine(semaine)} ·</span>
            <span className="whitespace-nowrap">{periodeCourte(semaine, ajouterJours(semaine, 4))}</span>
          </p>
          <button type="button" className={fleche} aria-label="Semaine suivante" title="Semaine suivante" onClick={() => regler({ s: ajouterJours(semaine, 7) })}>
            <ChevronRight className="size-6" aria-hidden />
          </button>
        </div>
        <button type="button" className={BOUTON + " px-2 text-sm font-semibold text-primary-text hover:bg-secondary sm:mr-auto"} aria-label="Aujourd'hui" disabled={semaine === courante} onClick={() => regler({ s: null })}>
          Auj.
        </button>
        {actions}
      </div>
      <div role="tablist" aria-label="Vues de l'agenda" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:max-w-md">
        {VUES.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            id={`onglet-${v.id}`}
            aria-selected={vue === v.id}
            aria-controls="contenu-agenda"
            onClick={() => regler({ vue: v.id })}
            className={"min-h-10 rounded-lg font-display text-base font-bold focus-visible:outline-3 focus-visible:outline-ring " + (vue === v.id ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground hover:bg-card")}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Une ligne discrète tant que le planning Alobees n'arrive pas, sans rien bloquer. */
function AvisAlobees({ planning }: { planning: PlanningAlobees | null }) {
  if (planning?.etat === "ok") return null;
  const texte =
    planning === null
      ? "Chargement du planning Alobees…"
      : planning.etat === "non-configure"
        ? "Connexion Alobees non configurée."
        : planning.etat === "a-brancher"
          ? "Clé Alobees enregistrée : la lecture du planning Alobees reste à brancher."
          : "Alobees ne répond pas pour le moment.";
  return (
    <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
      <PlugZap className="size-4 shrink-0" aria-hidden />
      {texte}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Moi
// ---------------------------------------------------------------------------

/** D'astreinte cette semaine (avec qui), sinon la prochaine fois : une ligne. */
function MonAstreinte({ donnees }: { donnees: DonneesAgenda }) {
  const { profil } = useStore();
  const resume = resumeAstreinte(profil.id, aujourdhui(), donnees.creneaux, donnees.surcharges);
  let texte = "Vous n'êtes pas dans le roulement d'astreinte.";
  if (resume.type === "cette-semaine") {
    texte = `Vous êtes d'astreinte cette semaine${resume.collegue ? ` avec ${resume.collegue.nom}` : ""}.`;
    if (resume.collegue)
      texte +=
        (resume.mesJours.length > 0 ? ` Vos jours de garde : ${enumerer(resume.mesJours.map((n) => (JOURS_LONGS[n] ?? "").toLowerCase()))}.` : " Aucun jour de garde ne vous est encore attribué.") +
        (resume.aDefinir > 0 ? ` ${resume.aDefinir} jour${resume.aDefinir > 1 ? "s" : ""} à définir.` : "");
  } else if (resume.type === "prochaine") texte = `Prochaine astreinte : du ${libelleSemaine(resume.semaine.lundi)}${resume.collegue ? `, avec ${resume.collegue.nom}` : ""}.`;
  return (
    <p role="status" className={"flex items-start gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold " + (resume.type === "cette-semaine" ? "bg-astreinte-soft text-astreinte-soft-foreground" : "text-muted-foreground")}>
      <MoonStar className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{texte}</span>
    </p>
  );
}

function MaSemaine({ donnees, s, ouvrir }: { donnees: DonneesAgenda; s: Semaine; ouvrir: (saisie: Saisie) => void }) {
  const { profil } = useStore();
  const aujourdHui = aujourdhui();
  const planifie = s.importe.present || s.planning?.etat === "ok";
  // Le week-end ne s'affiche que s'il me concerne.
  const jours = s.jours
    .map((jour) => ({ jour, creneaux: s.creneauxDe(jour, profil.id), rdv: s.rdvDe(jour, profil.id), roles: s.rolesDe(jour, profil.id), garde: s.gardeDe(jour, profil.id) }))
    .filter((j, n) => n < 5 || j.creneaux.length > 0 || j.rdv.length > 0 || j.roles.length > 0 || j.garde === "garde");
  return (
    <>
      <MonAstreinte donnees={donnees} />
      <ol className="flex flex-col gap-2" aria-label={`Ma semaine du ${libelleSemaine(s.semaine)}`}>
        {jours.map(({ jour, creneaux, rdv, roles, garde }) => {
          const rempli = creneaux.length > 0 || rdv.length > 0;
          const duJour = jour === aujourdHui;
          return (
            <li key={jour} aria-current={duJour ? "date" : undefined} className={"rounded-xl border px-2.5 py-2 " + (duJour ? "border-primary bg-secondary" : "border-border bg-card")}>
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="mr-auto font-display text-base font-bold leading-tight">
                  {nomDuJour(jour).slice(0, 3)} {dateSansAnnee(jour)}
                  {duJour && <span className="ml-1.5 text-sm font-semibold text-primary-text">aujourd'hui</span>}
                </h2>
                {rempli && roles.map((r) => <BadgeRole key={r} role={r} />)}
                {garde && <BadgeRole role={garde === "garde" ? "Astreinte : de garde" : "Astreinte : à définir"} />}
              </div>
              {rempli ? (
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {creneaux.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {creneaux.map((c) => (
                        <CarteCreneau key={c.id} creneau={c} s={s} ouvrir={ouvrir} />
                      ))}
                    </ul>
                  )}
                  {rdv.length > 0 && <ListeRendezVous liste={rdv} />}
                </div>
              ) : roles.length > 0 ? (
                <p className="text-sm font-semibold">Journée {roles.join(" · ")}</p>
              ) : (
                planifie && <p className="text-sm text-muted-foreground">Rien de planifié.</p>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

// ---------------------------------------------------------------------------
// Équipe : une ligne par technicien, une colonne par jour
// ---------------------------------------------------------------------------

const teinte = (couleur: string | undefined) => (couleur ? { borderLeftColor: couleur, backgroundColor: `color-mix(in oklab, ${couleur} 14%, var(--card))` } : undefined);

function Case({ s, jour, cle, nom, ouvrir }: { s: Semaine; jour: string; cle: string; nom: string; ouvrir: () => void }) {
  const creneaux = s.creneauxDe(jour, cle);
  const rdv = s.rdvDe(jour, cle);
  const roles = s.rolesDe(jour, cle);
  const garde = s.consultee.binome ? s.gardeDe(jour, cle) : null;
  const premier = creneaux[0];
  const titre = premier ? titreCourt(premier.titre) : rdv[0]?.titre;
  const heures = premier ? horaireCourt(premier.heureDebut, premier.heureFin) : rdv[0] ? horaireCourt(rdv[0].debut.slice(11, 16) || null, rdv[0].fin.slice(11, 16) || null) : "";
  const autres = creneaux.length + rdv.length - 1;
  // Un rôle à ne pas manquer à côté d'un chantier.
  const micro = roles.some((r) => r.includes("Astreinte")) ? "Astr." : roles.some((r) => r.includes("Dépannage")) ? "Dép." : null;
  const dit = [...creneaux.map((c) => `${c.titre} ${horaireCourt(c.heureDebut, c.heureFin)}`), ...rdv.map((r) => r.titre), ...roles, ...(garde ? [garde === "garde" ? "de garde" : "garde à définir"] : [])];
  return (
    <button
      type="button"
      onClick={ouvrir}
      aria-label={`${nom}, ${nomDuJour(jour).toLowerCase()} ${dateSansAnnee(jour)} : ${dit.join(", ") || "rien de planifié"}`}
      className="relative flex h-[3.25rem] w-full flex-col justify-center overflow-hidden rounded-md p-0.5 text-left hover:bg-secondary focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      {titre ? (
        <span className="block w-full rounded border-l-4 border-primary bg-secondary px-1 py-0.5" style={teinte(s.couleurs[cle] ?? premier?.couleur ?? undefined)}>
          <span className="block truncate text-[0.8125rem] font-bold leading-tight">{titre}</span>
          <span className="block truncate text-[0.6875rem] leading-tight">
            {heures}
            {autres > 0 && <strong> +{autres}</strong>}
          </span>
          {micro && <span className={"block w-fit rounded px-1 text-[0.625rem] font-bold leading-tight " + (micro === "Astr." ? "bg-astreinte text-astreinte-foreground" : "bg-card text-foreground")}>{micro}</span>}
        </span>
      ) : roles.length > 0 ? (
        <span className={"mx-auto line-clamp-3 rounded-md px-1 text-center text-[0.6875rem] font-semibold leading-tight " + (roles.some((r) => r.includes("Astreinte")) ? "bg-astreinte-soft text-astreinte-soft-foreground" : "bg-muted text-foreground")}>{roles.join(" · ")}</span>
      ) : (
        <span aria-hidden className="text-center text-muted-foreground/50">·</span>
      )}
      {garde === "garde" && <MoonStar className="absolute right-0.5 top-0.5 size-3 text-astreinte" aria-hidden />}
      {garde === "a-definir" && (
        <span aria-hidden className="absolute right-1 top-0 text-xs font-bold text-astreinte">?</span>
      )}
    </button>
  );
}

function GrilleEquipe({ donnees, s, voirJour, voirTechnicien }: { donnees: DonneesAgenda; s: Semaine; voirJour: (d: { jour: string; cle: string; nom: string }) => void; voirTechnicien: (id: string) => void }) {
  const aujourdHui = aujourdhui();
  const occupe = (cle: string) => s.jours.some((j) => s.creneauxDe(j, cle).length > 0 || s.rdvDe(j, cle).length > 0 || s.rolesDe(j, cle).length > 0);
  const equipe = donnees.membres.filter((m) => m.terrain && (m.technicien || occupe(m.id) || s.consultee.techs.some((t) => t.id === m.id)));
  const lignes = equipe.map((m) => ({ cle: m.id, nom: m.nom, court: s.prenoms[m.id] ?? m.nom, membre: true }));
  // Nom du planning non reconnu : sa propre ligne, pour que rien ne disparaisse.
  for (const porteur of [...s.importe.evenements, ...s.importe.bandeaux]) {
    const cle = clePorteur(porteur);
    if (!lignes.some((l) => l.cle === cle)) lignes.push({ cle, nom: porteur.technicienNom || "Non reconnu", court: porteur.technicienNom || "Non reconnu", membre: false });
  }
  const astreinte = s.consultee.techs.map((t) => (t.id ? (s.prenoms[t.id] ?? t.nom) : t.nom));

  return (
    <>
      <p className="flex w-fit max-w-full items-center gap-1.5 rounded-full bg-astreinte-soft px-3 py-1 text-sm font-bold text-astreinte-soft-foreground">
        <MoonStar className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Astreinte : {astreinte.length > 0 ? nomsEquipe(astreinte.map((nom) => ({ id: null, nom }))) : "personne"}</span>
      </p>

      {lignes.length === 0 ? (
        <p className="panel p-5 text-center text-muted-foreground">Aucun technicien dans cette concession.</p>
      ) : (
        <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-border bg-card">
          <table className="w-full table-fixed border-separate border-spacing-0" style={{ minWidth: `${6 + s.jours.length * 5.25}rem` }} aria-label={`Planning de l'équipe, semaine du ${libelleSemaine(s.semaine)}`}>
            <colgroup>
              <col style={{ width: "6rem" }} />
              {s.jours.map((j) => (
                <col key={j} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 border-r border-border bg-card">
                  <span className="sr-only">Technicien</span>
                </th>
                {s.jours.map((j, n) => (
                  <th key={j} scope="col" aria-current={j === aujourdHui ? "date" : undefined} className={"py-1 font-display text-sm font-bold " + (j === aujourdHui ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                    {rangDe(n)} {Number(j.slice(8))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.cle}>
                  <th scope="row" className="sticky left-0 z-10 border-r border-t border-border bg-card p-0 text-left">
                    <button type="button" className="flex h-[3.25rem] w-full items-center gap-1 px-1 text-left focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-default" disabled={!l.membre} title={l.nom} onClick={() => voirTechnicien(l.cle)}>
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-muted-foreground" style={s.couleurs[l.cle] ? { backgroundColor: s.couleurs[l.cle] } : undefined} />
                      <span className="min-w-0 truncate text-[0.8125rem] font-bold">{l.court}</span>
                    </button>
                  </th>
                  {s.jours.map((j) => (
                    <td key={j} className={"border-t border-border p-0.5 align-middle " + (j === aujourdHui ? "bg-secondary" : "")}>
                      <Case s={s} jour={j} cle={l.cle} nom={l.court} ouvrir={() => voirJour({ jour: j, cle: l.cle, nom: l.nom })} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
