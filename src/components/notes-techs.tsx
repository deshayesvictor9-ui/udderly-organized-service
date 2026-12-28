import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { NoteModifiee, NoteTropLongue } from "@/lib/traite";

/** Saisie pas encore enregistrée, gardée sur l'appareil avec la version d'où elle est partie. */
const cleNote = (userId: string, equipementId: string) => `laitsfix:note-en-cours:${userId}:${equipementId}`;

function lireSaisie(cle: string): { texte: string; base: string } | null {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(cle) ?? "null");
    if (typeof v !== "object" || v === null || !("texte" in v) || !("base" in v)) return null;
    return typeof v.texte === "string" && typeof v.base === "string" ? { texte: v.texte, base: v.base } : null;
  } catch {
    return null;
  }
}

function garderSaisie(cle: string, texte: string, base: string) {
  try {
    if (texte === base) window.localStorage.removeItem(cle);
    else window.localStorage.setItem(cle, JSON.stringify({ texte, base }));
  } catch {
    // Stockage indisponible : la saisie reste à l'écran.
  }
}

/**
 * Notes privées de l'équipe : enregistrées peu après la dernière frappe, et dès qu'on quitte le champ. Si un collègue a
 * modifié la note entre-temps, rien n'est écrasé : les deux textes sont affichés pour être réunis.
 */
export function NotesTechs({ equipementId, initial, userId }: { equipementId: string; initial: string; userId: string }) {
  const { enregistrerNote } = useStore();
  const cle = cleNote(userId, equipementId);
  const [reprise] = useState(() => {
    const s = lireSaisie(cle);
    return s && s.texte !== initial ? s : null;
  });
  const [texte, setTexte] = useState(reprise?.texte ?? initial);
  const [etat, setEtat] = useState<"ok" | "saisie" | "erreur" | "longue">("ok");
  /** Version du collègue quand elle s'oppose à la saisie ; null sans conflit. */
  const [collegue, setCollegue] = useState<string | null>(null);
  const conflit = useRef(false);
  const enregistre = useRef(reprise?.base ?? initial); // dernière version lue ou confirmée par la base
  const voulu = useRef(texte); // dernier texte tapé
  const enVol = useRef(false);

  // Une seule écriture à la fois ; à chaque retour, on revérifie le texte voulu.
  async function sauver() {
    if (enVol.current || conflit.current) return;
    enVol.current = true;
    try {
      while (voulu.current !== enregistre.current) {
        const valeur = voulu.current;
        await enregistrerNote(equipementId, valeur, enregistre.current);
        enregistre.current = valeur;
        garderSaisie(cle, voulu.current, valeur);
      }
      setEtat("ok");
    } catch (e) {
      if (e instanceof NoteModifiee && e.version !== voulu.current) {
        conflit.current = true;
        setCollegue(e.version);
      } else if (e instanceof NoteModifiee) {
        // Le collègue a écrit exactement le même texte.
        enregistre.current = e.version;
        garderSaisie(cle, e.version, e.version);
        setEtat("ok");
      } else setEtat(e instanceof NoteTropLongue ? "longue" : "erreur");
    } finally {
      enVol.current = false;
    }
  }

  useEffect(() => {
    voulu.current = texte;
    garderSaisie(cle, texte, enregistre.current);
    if (conflit.current || (texte === enregistre.current && !enVol.current)) return;
    setEtat("saisie");
    const t = setTimeout(() => void sauver(), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texte]);

  // La fiche a été relue et rien n'est en cours de saisie : la dernière version s'affiche.
  useEffect(() => {
    if (conflit.current || enVol.current || voulu.current !== enregistre.current || initial === enregistre.current) return;
    enregistre.current = initial;
    voulu.current = initial;
    setTexte(initial);
  }, [initial]);

  /** Sort du conflit : la saisie repart de la version du collègue, puis s'enregistre. */
  function resoudre(valeur: string) {
    if (collegue === null) return;
    conflit.current = false;
    enregistre.current = collegue;
    voulu.current = valeur;
    garderSaisie(cle, valeur, collegue);
    setCollegue(null);
    setTexte(valeur);
    if (valeur === collegue) return setEtat("ok");
    setEtat("saisie");
    void sauver();
  }

  return (
    <>
      {collegue !== null && (
        <div role="alert" className="mt-2 rounded-lg border-2 border-warning bg-warning-soft p-3 text-warning-soft-foreground">
          <p className="font-bold">Un collègue a modifié cette note pendant que vous écriviez. Rien n'a été écrasé.</p>
          <p className="mt-2 text-sm font-semibold">Sa version (enregistrée) :</p>
          <p data-testid="note-collegue" className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-card p-2 text-sm text-foreground">
            {collegue || "(note vidée)"}
          </p>
          <p className="mt-2 text-sm">Votre texte est dans le champ ci-dessous : réunissez les deux, puis enregistrez.</p>
          <div className="mt-2 flex flex-col gap-2">
            <button type="button" className="tap-sm border-2 border-primary bg-card text-primary-text" onClick={() => setTexte((mien) => (mien.includes(collegue) ? mien : [collegue, mien].filter(Boolean).join("\n\n")))}>
              Ajouter son texte au mien
            </button>
            <button type="button" className="tap-sm tap-primary" onClick={() => resoudre(texte)}>
              Enregistrer mon texte
            </button>
            <button type="button" className="tap-sm border-2 border-border bg-card text-foreground" onClick={() => resoudre(collegue)}>
              Garder seulement sa version
            </button>
          </div>
        </div>
      )}
      <textarea
        id="notes-techs"
        className="field mt-1.5 min-h-48"
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        onBlur={() => void sauver()}
        placeholder="Astuces, points de vigilance, historique non officiel…"
      />
      <p className={"mt-2 text-sm " + (etat === "erreur" || etat === "longue" || collegue !== null ? "font-semibold text-destructive" : "text-muted-foreground")} aria-live="polite">
        {collegue !== null ? "Pas encore enregistré." : etat === "ok" ? "Enregistré." : etat === "saisie" ? "Enregistrement…" : etat === "longue" ? "Non enregistré : la note est trop longue. Raccourcissez-la." : "Non enregistré : vérifiez le réseau, puis modifiez la note pour réessayer."}
      </p>
    </>
  );
}
