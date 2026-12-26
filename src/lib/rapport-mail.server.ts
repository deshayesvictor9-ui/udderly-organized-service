// Appel de l'API Brevo, côté serveur uniquement : la clé ne quitte jamais le serveur.
import { chargeBrevo, erreurBrevo, type MessageBrevo } from "./rapport-mail";

const BREVO = "https://api.brevo.com/v3/smtp/email";

/** Réponses : l'adresse de la concession d'abord ; la variable globale BREVO_REPLY_TO seulement si elle n'en a pas. */
export async function envoyerParBrevo(m: MessageBrevo, repondreAConcession: string): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const cle = process.env["BREVO_API_KEY"];
  if (!cle) return { ok: false, erreur: "Le rapport n'a pas été envoyé : la clé Brevo (BREVO_API_KEY) n'est pas enregistrée dans les secrets du projet Lovable (les secrets des Edge Functions Supabase ne sont pas lus par l'application)." };
  const corps = chargeBrevo({ expediteurEmail: process.env["BREVO_SENDER_EMAIL"], expediteurNom: process.env["BREVO_SENDER_NAME"], repondreA: repondreAConcession.trim() || process.env["BREVO_REPLY_TO"]?.trim() || "" }, m);
  try {
    const reponse = await fetch(BREVO, { method: "POST", headers: { "api-key": cle, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(corps), signal: AbortSignal.timeout(20000) });
    if (reponse.ok) return { ok: true };
    const texte = await reponse.text();
    console.error(`Brevo [${reponse.status}]: ${texte.slice(0, 500)}`);
    return { ok: false, erreur: erreurBrevo(reponse.status, texte) };
  } catch (e) {
    console.error("Brevo (réseau):", e instanceof Error ? e.message : e);
    return { ok: false, erreur: "Le rapport n'a pas été envoyé : Brevo n'a pas répondu à temps. Réessayez." };
  }
}
