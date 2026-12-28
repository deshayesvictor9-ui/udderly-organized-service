import { APPLIS_GPS, estAdminConcession } from "@/lib/traite";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ReglageNotifications } from "@/components/chat";
import { ChoixCouleurListe, CouleursTechniciensSuperAdmin } from "@/components/couleur-liste";
import { LectureSeule } from "@/components/parametres/onglet-concession";
import { useChat } from "@/lib/chat";
import { usePreferences } from "@/lib/preferences";
import { sonnerMessage } from "@/lib/son";
import { useStore } from "@/lib/store";

const ETIQUETTE = "flex flex-col gap-1.5 font-semibold";

/** Interrupteur large, utilisable avec des gants. */
export function Interrupteur({ libelle, aide, actif, onChange }: { libelle: string; aide: string; actif: boolean; onChange: (actif: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={actif}
      onClick={() => onChange(!actif)}
      className="grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-xl border-2 border-border bg-background p-3 text-left focus-visible:outline-3 focus-visible:outline-ring"
    >
      <span className="min-w-0">
        <span className="block text-lg font-semibold">{libelle}</span>
        <span className="block text-sm text-muted-foreground">{aide}</span>
      </span>
      <span
        aria-hidden
        className={"relative h-9 w-16 shrink-0 rounded-full border-2 transition-colors " + (actif ? "border-action bg-action" : "border-input bg-muted")}
      >
        <span className={"absolute top-0.5 size-7 rounded-full bg-white shadow transition-transform " + (actif ? "translate-x-7.5" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

export function OngletAlertes() {
  const { profil, concession, enregistrerConcession } = useStore();
  const { preferences, regler } = usePreferences();
  const { activerAppareil } = useChat();
  // Le Super-Admin n'est jamais bloqué, même avec un rôle de base technicien.
  const admin = estAdminConcession(profil);
  const [min, setMin] = useState(String(concession.alerteMin));
  const [jours, setJours] = useState(String(concession.alerteJours));
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    setMin(String(concession.alerteMin));
    setJours(String(concession.alerteJours));
  }, [concession.alerteMin, concession.alerteJours]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    if (!admin) return;
    const alerteMin = Math.round(Number(min));
    const alerteJours = Math.round(Number(jours));
    if (!(alerteMin >= 2 && alerteMin <= 50)) return void toast.error("Le nombre de remplacements doit être compris entre 2 et 50.");
    if (!(alerteJours >= 1 && alerteJours <= 3650)) return void toast.error("La période doit être comprise entre 1 et 3650 jours.");
    setEnCours(true);
    try {
      await enregistrerConcession({ alerteMin, alerteJours });
      toast.success("Réglage du détecteur enregistré");
    } catch {
      toast.error("Enregistrement impossible. Vérifiez le réseau et réessayez.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <section aria-label="Alertes et application" className="flex flex-col gap-4">
      <form onSubmit={valider} className="panel flex flex-col gap-4 p-4">
        <div>
          <h2 className="text-2xl font-bold">Détecteur de pannes récurrentes</h2>
          <p className="text-muted-foreground">
            Le bandeau rouge s'affiche quand une même pièce est remplacée au moins {concession.alerteMin} fois sur un équipement en {concession.alerteJours} jours. Réglage commun à
            toute la concession.
          </p>
        </div>
        {!admin && <LectureSeule />}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={ETIQUETTE}>
            Nombre minimum de remplacements
            <input type="number" inputMode="numeric" min={2} max={50} className="field font-normal" value={min} onChange={(e) => setMin(e.target.value)} readOnly={!admin} required />
          </label>
          <label className={ETIQUETTE}>
            Période glissante (jours)
            <input type="number" inputMode="numeric" min={1} max={3650} className="field font-normal" value={jours} onChange={(e) => setJours(e.target.value)} readOnly={!admin} required />
          </label>
        </div>
        {admin && (
          <button type="submit" className="tap tap-action w-full" disabled={enCours}>
            {enCours ? "Enregistrement…" : "Enregistrer le réglage"}
          </button>
        )}
      </form>

      <div className="panel flex flex-col gap-3 p-4">
        <div>
          <h2 className="text-2xl font-bold">Préférences terrain</h2>
          <p className="text-muted-foreground">Propres à votre compte sur cet appareil.</p>
        </div>
        <Interrupteur
          libelle="Mode sombre"
          aide="Thème nuit à haute lisibilité."
          actif={preferences.sombre}
          onChange={(sombre) => regler({ sombre })}
        />
        <Interrupteur
          libelle="Texte agrandi"
          aide="Lecture rapide en bâtiment sombre."
          actif={preferences.texteAgrandi}
          onChange={(texteAgrandi) => regler({ texteAgrandi })}
        />
        <Interrupteur
          libelle="Cocher « À commander » par défaut"
          aide="Pour chaque nouvelle pièce ajoutée à une intervention. Activé d'origine."
          actif={preferences.recommanderParDefaut}
          onChange={(recommanderParDefaut) => regler({ recommanderParDefaut })}
        />
        <div role="radiogroup" aria-labelledby="choix-gps" className="rounded-xl border-2 border-border bg-background p-3">
          <p id="choix-gps" className="text-lg font-semibold">Application GPS pour « Y aller »</p>
          <p className="text-sm text-muted-foreground">
            {preferences.gps ? "« Y aller » ouvre directement cette application." : "Pas encore choisie : la question sera posée au premier « Y aller »."}
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {APPLIS_GPS.map((a) => {
              const choisie = preferences.gps === a.id;
              return (
                <button key={a.id} type="button" role="radio" aria-checked={choisie} className={"tap " + (choisie ? "tap-primary" : "tap-outline")} onClick={() => regler({ gps: a.id })}>
                  {a.nom}
                </button>
              );
            })}
          </div>
        </div>
        <Interrupteur
          libelle="Notifications sur cet appareil"
          aide="Une vraie notification à chaque message, application ouverte ou fermée. Désactivé : plus rien n'arrive sur cet appareil."
          actif={preferences.notifications}
          onChange={(notifications) => {
            regler({ notifications });
            if (!notifications) return;
            // Réactivation : demande l'autorisation si elle manque encore, puis réinscrit l'appareil.
            if (typeof Notification !== "undefined" && Notification.permission === "granted") return;
            void activerAppareil().then((r) => {
              if (!r.ok) toast.error(r.erreur);
            });
          }}
        />
        <Interrupteur
          libelle="Son des messages"
          aide="Sonnerie et vibration quand un message arrive pendant que l'application est ouverte."
          actif={preferences.sonMessages}
          onChange={(sonMessages) => {
            regler({ sonMessages });
            if (sonMessages) sonnerMessage();
          }}
        />
        <ReglageNotifications />
      </div>

      <ChoixCouleurListe />
      <CouleursTechniciensSuperAdmin />
    </section>
  );
}
