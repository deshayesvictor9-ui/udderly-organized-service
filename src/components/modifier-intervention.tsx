import { Loader2, Pencil, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChoixClientPresent } from "@/components/client-present";
import { BandeauGarantie } from "@/components/garantie";
import { PhotosIntervention, SelecteurPhotos, type PhotoChoisie } from "@/components/photos";
import { SelecteurPieces } from "@/components/pieces-intervention";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useStore } from "@/lib/store";
import {
  AUTRE_EQUIPEMENT,
  AUTRE_LIBELLE_MAX,
  champsManquants,
  fermeIdDe,
  LIBELLE_CHAMP,
  libelleModele,
  nomEquipementDe,
  astreinteDetectee,
  dureeHoraire,
  explicationAstreinte,
  formatDate,
  LIBELLE_TYPE,
  minutesDeHeure,
  peutModifierIntervention,
  segmentsAstreinte,
  sousGarantie,
  texteCompteRendu,
  VISITES_CYCLE,
  type ChampObligatoire,
  type Intervention,
  type Piece,
  type TypeIntervention,
} from "@/lib/traite";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

type Saisie = {
  /** Robot de la ferme, ou "" pour « Autre (hors robot) ». */
  equipementId: string;
  autreLibelle: string;
  type: TypeIntervention;
  date: string;
  heures: string;
  minutes: string;
  compteRendu: string;
  remarques: string;
  visite: number;
  heureDebut: string;
  heureFin: string;
  /** null = suit la détection automatique d'après le jour et les heures. */
  astreinte: boolean | null;
  pieces: Piece[];
  /** Photos déjà enregistrées que l'auteur garde. */
  photosGardees: string[];
  clientPresent: boolean | null;
};

function depuis(i: Intervention): Saisie {
  const duree = i.dureeMinutes ?? 0;
  return {
    equipementId: i.equipementId ?? "",
    autreLibelle: i.autreLibelle ?? "",
    type: i.type,
    date: i.date,
    heures: duree > 0 ? String(Math.floor(duree / 60)) : "",
    minutes: duree > 0 ? String(duree % 60) : "",
    compteRendu: texteCompteRendu(i),
    remarques: i.remarques,
    visite: i.numeroVisite ?? 1,
    heureDebut: (i.heureDebut ?? "").slice(0, 5),
    heureFin: (i.heureFin ?? "").slice(0, 5),
    astreinte: i.astreinte,
    pieces: i.pieces.map((p) => ({ ...p })),
    photosGardees: [...i.photos],
    clientPresent: i.clientPresent ?? null,
  };
}

/**
 * Bouton « Modifier » d'une intervention : affiché uniquement à son auteur (jamais en consultation Super-Admin),
 * et la règle est revérifiée par le serveur à l'enregistrement. La suppression reste réservée aux admins, à part.
 */
export function BoutonModifierIntervention({ intervention: i, className = "" }: { intervention: Intervention; className?: string }) {
  const { profil, equipements, modifierIntervention, envoyerPhoto } = useStore();
  const [ouvert, setOuvert] = useState(false);
  const [s, setS] = useState<Saisie>(() => depuis(i));
  const [nouvelles, setNouvelles] = useState<PhotoChoisie[]>([]);
  const [preparation, setPreparation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [signale, setSignale] = useState(false);
  if (!peutModifierIntervention(profil, i)) return null;

  const origine = i.equipementId ? equipements.find((e) => e.id === i.equipementId) : undefined;
  const fermeId = fermeIdDe(i, origine);
  const eqsFerme = fermeId ? equipements.filter((e) => e.fermeId === fermeId) : [];
  const eq = s.equipementId ? equipements.find((e) => e.id === s.equipementId) : undefined;
  const depannage = s.type === "depannage";
  const maj = <K extends keyof Saisie>(champ: K, valeur: Saisie[K]) => setS((p) => ({ ...p, [champ]: valeur }));
  const heureDebut = minutesDeHeure(s.heureDebut) !== null ? s.heureDebut : "";
  const heureFin = minutesDeHeure(s.heureFin) !== null ? s.heureFin : "";
  const dureeSaisie = (Number(s.heures) || 0) * 60 + (Number(s.minutes) || 0);
  // Durée gardée pour les deux types : celle d'un préventif n'est jamais effacée par une simple correction.
  const duree = dureeSaisie || (dureeHoraire(heureDebut || null, heureFin || null) ?? 0) || (depannage ? 0 : null);
  const astreinte = s.astreinte ?? astreinteDetectee(s.date, heureDebut || null, heureFin || null);
  const garantie = sousGarantie(eq?.miseEnRoute, s.date);

  function ouvrir() {
    setS(depuis(i));
    setNouvelles([]);
    setSignale(false);
    setOuvert(true);
  }
  function fermer() {
    for (const p of nouvelles) URL.revokeObjectURL(p.apercu);
    setNouvelles([]);
    setOuvert(false);
  }

  // Mêmes champs obligatoires qu'à la création. Le temps passé n'est exigé que si le rapport en portait déjà un :
  // corriger une faute sur un ancien rapport sans durée ne doit pas obliger à en inventer une.
  const sansTemps = !depannage || (!i.dureeMinutes && !(i.heureDebut && i.heureFin));
  // « Client présent » : exigé sauf sur un rapport d'avant cette question, qui peut rester sans réponse.
  const sansReponse = typeof i.clientPresent !== "boolean";
  const absents = champsManquants({
    type: s.type,
    technicien: i.technicien || "-",
    date: s.date,
    ferme: true,
    equipement: true,
    dureeMinutes: sansTemps ? 1 : (duree ?? 0),
    heureDebut: heureDebut || null,
    heureFin: heureFin || null,
    compteRendu: s.compteRendu,
    clientPresent: sansReponse ? (s.clientPresent ?? false) : s.clientPresent,
  });
  const invalide = (champ: ChampObligatoire) => signale && absents.includes(champ);

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (envoi) return;
    setSignale(true);
    const premier = absents[0];
    if (premier) {
      toast.error(`Il manque : ${absents.map((c) => LIBELLE_CHAMP[c]).join(", ")}.`, { id: "champs-manquants" });
      const champ = document.getElementById(`modif-${premier}`);
      champ?.scrollIntoView({ behavior: "smooth", block: "center" });
      champ?.focus({ preventScroll: true });
      return;
    }
    setEnvoi(true);
    try {
      // Une photo déjà envoyée lors d'un essai précédent n'est pas renvoyée.
      const chemins: string[] = [];
      let envoyees = nouvelles;
      for (const p of nouvelles) {
        const chemin = p.chemin ?? (await envoyerPhoto(p.image));
        chemins.push(chemin);
        envoyees = envoyees.map((x) => (x.id === p.id ? { ...x, chemin } : x));
        setNouvelles(envoyees);
      }
      await modifierIntervention({
        id: i.id,
        equipementId: s.equipementId || null,
        autreLibelle: s.equipementId ? "" : s.autreLibelle.trim(),
        date: s.date,
        type: s.type,
        dureeMinutes: duree,
        compteRendu: s.compteRendu.trim(),
        clientPresent: s.clientPresent,
        remarques: depannage ? "" : s.remarques.trim(),
        numeroVisite: depannage || !s.equipementId ? null : s.visite,
        astreinte,
        heureDebut,
        heureFin,
        motif: s.compteRendu.trim().slice(0, 200),
        photos: [...s.photosGardees, ...chemins],
        pieces: s.pieces
          .filter((p) => p.reference.trim())
          .map((p) => ({ reference: p.reference.trim(), designation: p.designation.trim(), quantite: Math.max(1, Math.round(p.quantite) || 1), aRecommander: p.aRecommander, sousGarantie: p.sousGarantie ?? garantie })),
      });
      toast.success("Intervention modifiée");
      fermer();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "La modification n'a pas pu être enregistrée. Vérifiez le réseau.");
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <>
      <button type="button" className={"tap tap-primary w-full " + className} onClick={ouvrir}>
        <Pencil className="size-6 shrink-0" aria-hidden />
        Modifier
      </button>
      <Dialog open={ouvert} onOpenChange={(o) => (o ? setOuvert(true) : !envoi && fermer())}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 p-0 sm:max-w-2xl">
          <DialogHeader className="border-b border-border p-5 pr-12 text-left">
            <DialogTitle className="font-display text-2xl">Modifier l'intervention</DialogTitle>
            <DialogDescription className="text-base">
              {nomEquipementDe(i, origine)} · intervention du {formatDate(i.date)}. Vous seul pouvez modifier ce rapport.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={enregistrer} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
              <div className="flex flex-col gap-3">
                <label className={ETIQUETTE}>
                  Équipement
                  <select className="field font-normal" value={s.equipementId} onChange={(e) => maj("equipementId", e.target.value)}>
                    {eqsFerme.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nom}
                        {libelleModele(e) ? ` — ${libelleModele(e)}` : ""}
                      </option>
                    ))}
                    <option value="">{AUTRE_EQUIPEMENT}</option>
                  </select>
                </label>
                {!s.equipementId && (
                  <label className={ETIQUETTE}>
                    <span>
                      Précision <span className="font-normal text-muted-foreground">(facultatif)</span>
                    </span>
                    <input
                      className="field font-normal"
                      value={s.autreLibelle}
                      onChange={(e) => maj("autreLibelle", e.target.value)}
                      maxLength={AUTRE_LIBELLE_MAX}
                      placeholder="Préciser si besoin : compresseur, tank, lavage, extérieur..."
                    />
                  </label>
                )}
              </div>

              <div role="radiogroup" aria-label="Type d'intervention" className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-primary bg-card p-1.5">
                {(["depannage", "preventif"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={s.type === t}
                    onClick={() => maj("type", t)}
                    className={"tap min-h-14 px-2 text-center text-lg leading-tight " + (s.type === t ? (t === "depannage" ? "tap-action" : "tap-primary") : "text-primary-text hover:bg-secondary")}
                  >
                    {LIBELLE_TYPE[t]}
                  </button>
                ))}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className={ETIQUETTE}>
                  Date
                  <input id="modif-date" type="date" className="field font-normal" value={s.date} onChange={(e) => maj("date", e.target.value)} aria-invalid={invalide("date")} aria-required />
                </label>
                {!depannage && s.equipementId && (
                  <label className={ETIQUETTE}>
                    Numéro de visite (cycle 1 à {VISITES_CYCLE})
                    <select className="field font-normal" value={s.visite} onChange={(e) => maj("visite", Number(e.target.value))}>
                      {Array.from({ length: VISITES_CYCLE }, (_, n) => n + 1).map((n) => (
                        <option key={n} value={n}>
                          Visite {n}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {(
                <fieldset>
                  <legend className="font-semibold">Temps passé{sansTemps && <span className="font-normal text-muted-foreground"> (optionnel)</span>}</legend>
                  <div className="mt-1.5 grid grid-cols-2 gap-3">
                    <label className="flex items-center gap-2">
                      <input type="number" inputMode="numeric" min={0} max={24} className="field" value={s.heures} onChange={(e) => maj("heures", e.target.value)} placeholder="0" aria-label="Heures" id="modif-temps" aria-invalid={invalide("temps")} />
                      <span className="font-semibold">heures</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="number" inputMode="numeric" min={0} max={59} className="field" value={s.minutes} onChange={(e) => maj("minutes", e.target.value)} placeholder="0" aria-label="Minutes" aria-invalid={invalide("temps")} />
                      <span className="font-semibold">minutes</span>
                    </label>
                  </div>
                </fieldset>
              )}

              <label className={ETIQUETTE}>
                Compte-rendu / Travaux effectués
                <textarea
                  className="field min-h-40 font-normal"
                  value={s.compteRendu}
                  onChange={(e) => maj("compteRendu", e.target.value)}
                  placeholder="Décris le problème constaté et les travaux effectués..."
                  maxLength={10000}
                  id="modif-compteRendu"
                  aria-invalid={invalide("compteRendu")}
                  aria-required
                />
              </label>

              {!depannage && (
                <label className={ETIQUETTE}>
                  Remarques spéciales maintenance
                  <textarea className="field min-h-24 font-normal" value={s.remarques} onChange={(e) => maj("remarques", e.target.value)} maxLength={5000} />
                </label>
              )}

              <ChoixClientPresent id="modif-clientPresent" valeur={s.clientPresent} onChange={(present) => maj("clientPresent", present)} invalide={invalide("clientPresent")} optionnel={sansReponse} />

              <section className="panel flex flex-col gap-3 p-4" aria-label="Astreinte et horaires">
                <h3 className="text-xl font-bold">Astreinte / Horaires</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className={ETIQUETTE}>
                    Heure début
                    <input
                      type="time"
                      className="field font-normal"
                      value={s.heureDebut}
                      onChange={(e) => setS((p) => ({ ...p, heureDebut: e.target.value, astreinte: null }))}
                    />
                  </label>
                  <label className={ETIQUETTE}>
                    Heure fin
                    <input type="time" className="field font-normal" value={s.heureFin} onChange={(e) => setS((p) => ({ ...p, heureFin: e.target.value, astreinte: null }))} />
                  </label>
                </div>
                <label className={"flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-3 py-2 font-display text-xl font-bold " + (astreinte ? "border-warning bg-warning-soft text-warning-soft-foreground" : "border-border")}>
                  Passer en astreinte
                  <input type="checkbox" role="switch" className="bigcheck" checked={astreinte} onChange={(e) => maj("astreinte", e.target.checked)} />
                </label>
                {astreinte && (
                  <p className="font-semibold leading-snug" role="status">
                    {explicationAstreinte(segmentsAstreinte(s.date, heureDebut || null, heureFin || null, duree), heureDebut || null, heureFin || null)}
                  </p>
                )}
                <p className="text-sm text-muted-foreground">Si vous changez l'astreinte, les horaires ou la date, les lignes de la feuille d'astreinte liées sont recalculées.</p>
              </section>

              <section className="panel p-4">
                <h3 className="text-xl font-bold">Pièces changées</h3>
                {garantie && <BandeauGarantie className="mt-3">{"Équipement sous garantie (< 1 an) — garder les pièces démontées pour retour constructeur éventuel."}</BandeauGarantie>}
                <SelecteurPieces pieces={s.pieces} onChange={(pieces) => maj("pieces", pieces)} garantie={garantie} prefixe="modif-piece" />
              </section>

              {s.photosGardees.length > 0 && (
                <section className="panel p-4">
                  <h3 className="text-xl font-bold">Photos enregistrées ({s.photosGardees.length})</h3>
                  <div className="mt-3">
                    <PhotosIntervention chemins={s.photosGardees} />
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {s.photosGardees.map((chemin, n) => (
                      <li key={chemin}>
                        <button
                          type="button"
                          className="tap min-h-12 border-2 border-destructive px-3 text-base text-destructive-text hover:bg-destructive/10"
                          onClick={() => maj("photosGardees", s.photosGardees.filter((c) => c !== chemin))}
                        >
                          <X className="size-5 shrink-0" aria-hidden />
                          Retirer la photo {n + 1}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <SelecteurPhotos photos={nouvelles} onChange={setNouvelles} onPreparation={setPreparation} disabled={envoi} dejaPrises={s.photosGardees.length} />
            </div>
            <div className="grid shrink-0 gap-2 border-t border-border bg-card p-4 sm:grid-cols-2">
              <button type="button" className="tap tap-outline w-full" onClick={fermer} disabled={envoi}>
                Annuler
              </button>
              <button type="submit" className="tap tap-primary w-full shadow-[0_6px_18px_rgb(0_49_102/0.4)] disabled:opacity-80" disabled={envoi || preparation} aria-busy={envoi}>
                {envoi && <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden />}
                {envoi ? "Enregistrement…" : preparation ? "Préparation des photos…" : "Valider l'intervention"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
