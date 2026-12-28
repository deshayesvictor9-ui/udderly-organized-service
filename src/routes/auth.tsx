import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { preparerReseauSession } from "@/lib/session-locale";
import { bornerAttente } from "@/lib/reseau-borne";
import { supabase } from "@/integrations/supabase/client";

const DESCRIPTION = "Connectez-vous à Lait's Track ou créez le compte de votre concession.";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Connexion — Lait's Track" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Connexion — Lait's Track" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Auth,
});

type Mode = "connexion" | "inscription";

function messageErreur(brut: string): string {
  if (/invalid login credentials/i.test(brut)) return "E-mail ou mot de passe incorrect.";
  if (/email not confirmed/i.test(brut)) return "Confirmez d'abord votre adresse avec le lien reçu par e-mail.";
  if (/already registered|already exists/i.test(brut)) return "Un compte existe déjà avec cet e-mail.";
  if (/password/i.test(brut)) return "Mot de passe refusé : choisissez-en un plus long ou plus complexe.";
  if (/rate limit|too many/i.test(brut)) return "Trop de tentatives. Patientez quelques minutes.";
  return "L'opération a échoué. Vérifiez le réseau et réessayez.";
}

function Auth() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("connexion");
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [nomComplet, setNomComplet] = useState("");
  const [concession, setConcession] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [aConfirmer, setAConfirmer] = useState(false);
  const [resetEnvoye, setResetEnvoye] = useState(false);

  // Déjà connecté : on va directement aux fermes.
  useEffect(() => {
    preparerReseauSession();
    void bornerAttente(supabase.auth.getSession()).then(({ data }) => {
      if (data.session) void navigate({ to: "/", replace: true });
    }).catch(() => undefined);
  }, [navigate]);

  async function valider(e: FormEvent) {
    e.preventDefault();
    setErreur("");
    setEnCours(true);
    try {
      if (mode === "connexion") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: motDePasse });
        if (error) return setErreur(messageErreur(error.message));
        void navigate({ to: "/", replace: true });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: motDePasse,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: nomComplet.trim(), concession_name: concession.trim() },
          },
        });
        if (error) return setErreur(messageErreur(error.message));
        if (data.session) void navigate({ to: "/", replace: true });
        else setAConfirmer(true);
      }
    } finally {
      setEnCours(false);
    }
  }

  const etiquette = "flex flex-col gap-1.5 font-semibold";

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8">
      <div className="mb-6 flex items-center justify-center gap-3">
        <img src="/favicon.svg" alt="" width={48} height={48} className="size-12 rounded-xl" />
        <span className="font-display text-4xl font-bold tracking-wide text-primary">
          Lait's <span className="text-action">Track</span>
        </span>
      </div>

      {aConfirmer ? (
        <div className="panel p-6 text-center" role="status">
          <MailCheck className="mx-auto size-12 text-primary" aria-hidden />
          <h1 className="mt-3 text-3xl font-bold">Vérifiez votre e-mail</h1>
          <p className="mt-2 text-lg">
            Un lien de confirmation a été envoyé à <strong className="break-all">{email.trim()}</strong>. Ouvrez-le, puis connectez-vous.
          </p>
          <button
            type="button"
            className="tap tap-primary mt-5 w-full"
            onClick={() => {
              setAConfirmer(false);
              setMode("connexion");
              setMotDePasse("");
            }}
          >
            Aller à la connexion
          </button>
        </div>
      ) : (
        <div className="panel p-5">
          <div role="tablist" aria-label="Connexion ou inscription" className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-primary bg-card p-1.5">
            {(["connexion", "inscription"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  setErreur("");
                }}
                className={"tap min-h-14 px-2 " + (mode === m ? "tap-primary" : "text-primary hover:bg-secondary")}
              >
                {m === "connexion" ? "Connexion" : "Inscription"}
              </button>
            ))}
          </div>

          <h1 className="mt-5 text-3xl font-bold">{mode === "connexion" ? "Se connecter" : "Créer ma concession"}</h1>
          {mode === "inscription" && (
            <p className="mt-1 text-muted-foreground">Vous serez l'admin de la concession et pourrez ensuite ajouter votre équipe.</p>
          )}

          {mode === "connexion" && <button type="button" className="tap tap-outline mt-3 w-full" disabled={enCours} onClick={async () => {
            if (!email.trim()) { setErreur("Renseignez votre e-mail pour recevoir le lien de réinitialisation."); return; }
            setEnCours(true); setErreur("");
            try {
              const r = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reinitialiser-mot-de-passe` });
              if (r.error) setErreur(messageErreur(r.error.message)); else setResetEnvoye(true);
            } catch { setErreur("E-mail non envoyé. Vérifiez le réseau puis réessayez."); }
            finally { setEnCours(false); }
          }}>Mot de passe oublié</button>}
          {resetEnvoye && <p role="status" className="mt-3">Si un compte correspond à cet e-mail, un lien de réinitialisation a été envoyé.</p>}
          <form onSubmit={valider} className="mt-4 flex flex-col gap-4">
            {mode === "inscription" && (
              <>
                <label className={etiquette}>
                  Nom complet
                  <input className="field font-normal" value={nomComplet} onChange={(e) => setNomComplet(e.target.value)} autoComplete="name" maxLength={200} required />
                </label>
                <label className={etiquette}>
                  Nom de la concession
                  <input className="field font-normal" value={concession} onChange={(e) => setConcession(e.target.value)} autoComplete="organization" maxLength={200} required />
                </label>
              </>
            )}
            <label className={etiquette}>
              E-mail
              <input type="email" className="field font-normal" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <label className={etiquette}>
              Mot de passe
              <input
                type="password"
                className="field font-normal"
                value={motDePasse}
                onChange={(e) => setMotDePasse(e.target.value)}
                autoComplete={mode === "connexion" ? "current-password" : "new-password"}
                minLength={mode === "inscription" ? 8 : undefined}
                required
              />
              {mode === "inscription" && <span className="text-sm font-normal text-muted-foreground">8 caractères minimum.</span>}
            </label>
            {erreur && (
              <p role="alert" className="rounded-lg bg-destructive px-3 py-2.5 font-semibold text-destructive-foreground">
                {erreur}
              </p>
            )}
            <button type="submit" className="tap tap-action min-h-16 w-full text-xl" disabled={enCours}>
              {enCours ? "Un instant…" : mode === "connexion" ? "Se connecter" : "Créer mon compte"}
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
