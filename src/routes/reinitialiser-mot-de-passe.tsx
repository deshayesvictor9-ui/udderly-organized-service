import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { preparerReseauSession } from '@/lib/session-locale';
import { bornerAttente } from '@/lib/reseau-borne';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/reinitialiser-mot-de-passe')({
  head: () => ({ meta: [{ title: "Nouveau mot de passe — Lait's Track" }, { name: 'description', content: 'Choisissez votre nouveau mot de passe Lait’s Track.' }, { property: 'og:title', content: "Nouveau mot de passe — Lait's Track" }, { property: 'og:description', content: 'Réinitialisation sécurisée du mot de passe.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: NouveauMotDePasse,
});
function NouveauMotDePasse() {
  const [pret, setPret] = useState(false), [mot, setMot] = useState(''), [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState(''), [enCours, setEnCours] = useState(false), [fait, setFait] = useState(false);
  useEffect(() => {
    preparerReseauSession();
    let actif = true;
    const r = supabase.auth.onAuthStateChange((event, session) => { if (actif && session && event === 'PASSWORD_RECOVERY') setPret(true); });
    // Supabase processes the recovery link before resolving getSession.
    void bornerAttente(supabase.auth.getSession()).then(({ data }) => { if (actif) setPret(!!data.session); }).catch(() => { if (actif) setErreur("Lien non vérifié. Vérifiez le réseau puis rouvrez-le."); });
    return () => { actif = false; r.data.subscription.unsubscribe(); };
  }, []);
  async function valider(e: FormEvent) {
    e.preventDefault(); if (!pret || enCours) return;
    if (mot.length < 8 || mot !== confirmation) { setErreur('Saisissez deux mots de passe identiques, de 8 caractères minimum.'); return; }
    setEnCours(true); setErreur('');
    try { const r = await supabase.auth.updateUser({ password: mot }); if (r.error) setErreur('Le mot de passe n’a pas pu être modifié. Réessayez avec un lien récent.'); else { setFait(true); setMot(''); setConfirmation(''); } }
    catch { setErreur('Vérifiez le réseau puis réessayez.'); }
    finally { setEnCours(false); }
  }
  return <main className="mx-auto max-w-md px-4 py-10"><section className="panel p-5"><h1 className="text-3xl font-bold">Nouveau mot de passe</h1>
    {fait ? <p role="status">Mot de passe modifié.</p> : !pret ? <p role="status">Ouvrez le lien reçu par e-mail. S’il a expiré, demandez un nouveau lien depuis « Mot de passe oublié ».</p> : <form onSubmit={valider} className="mt-4 flex flex-col gap-4">
      <label>Nouveau mot de passe<input type="password" autoComplete="new-password" className="field" required minLength={8} maxLength={72} value={mot} onChange={e => setMot(e.target.value)} /></label>
      <label>Confirmer le mot de passe<input type="password" autoComplete="new-password" className="field" required minLength={8} maxLength={72} value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
      {erreur && <p role="alert">{erreur}</p>}<button className="tap tap-primary" disabled={enCours}>{enCours ? 'Enregistrement…' : 'Enregistrer le mot de passe'}</button>
    </form>}<Link to="/auth" className="tap tap-outline mt-4">Retour à la connexion</Link>
  </section></main>;
}
