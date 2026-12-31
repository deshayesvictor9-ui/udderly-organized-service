// Envoi du rapport d'intervention au client par e-mail (Brevo) : règles pures, partagées par l'appareil et le serveur.
// Le mail ne contient que ce qui figure déjà sur le PDF : jamais les notes entre techs, les prêts entre collègues,
// les prix ni le stock.
import { z } from "zod";
import { formatDate, formatTemps, mentionPresenceClient, LONGUEUR_MAX_COMPTE_RENDU, LONGUEUR_MAX_REMARQUES } from "./traite";

export const EXPEDITEUR_SECOURS = { email: "rapports@sav.duvalservices.fr", nom: "Duval Services SAV" } as const;
/** Taille maximale du PDF joint (octets) ; au-delà, le rapport repart sans ses photos. */
export const PDF_JOINT_MAX = 7_000_000;

const ADRESSE = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"'.]{2,}$/;
/** Adresse e-mail utilisable comme destinataire (une seule adresse, sans espace). */
export function emailValide(adresse: string | null | undefined): boolean {
  const a = (adresse ?? "").trim();
  return a.length <= 320 && ADRESSE.test(a);
}

/** Ce que le serveur accepte d'un rapport : uniquement les champs repris dans le mail. */
export const rapportMail = z.object({
  concession: z.string().max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(["depannage", "preventif", "conseil_performance"]),
  numeroVisite: z.number().int().min(1).max(12).nullable(),
  technicien: z.string().max(200),
  ferme: z.string().max(300),
  ville: z.string().max(200),
  equipement: z.string().max(1000),
  dureeMinutes: z.number().int().min(0).max(2880).nullable(),
  probleme: z.string().max(LONGUEUR_MAX_COMPTE_RENDU),
  travaux: z.string().max(LONGUEUR_MAX_COMPTE_RENDU),
  remarques: z.string().max(LONGUEUR_MAX_REMARQUES),
  pieces: z.array(z.object({ reference: z.string().max(200), designation: z.string().max(300), quantite: z.number().min(0).max(1000000), robot: z.string().max(300).optional() })).max(200),
  clientPresent: z.boolean().optional(),
  reference: z.string().max(20).optional(),
  heureDebut: z.string().max(8).optional(),
  heureFin: z.string().max(8).optional(),
  astreinte: z.boolean().optional(),
});
export type RapportMail = z.infer<typeof rapportMail>;

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const paragraphe = (t: string) => echapper(t.trim()).replace(/\r?\n/g, "<br>");
const typeRapport = (d: Pick<RapportMail, "type" | "numeroVisite">) => (d.type === "depannage" ? "Dépannage" : d.type === "conseil_performance" ? "Conseil de performance" : `Maintenance préventive${d.numeroVisite ? ` — Visite ${d.numeroVisite}/12` : ""}`);

export function objetRapport(d: Pick<RapportMail, "ferme" | "date">): string {
  return `Rapport d'intervention - ${d.ferme.trim() || "Votre exploitation"} - ${formatDate(d.date)}`.replace(/[\r\n]+/g, " ").slice(0, 200);
}

const BLEU = "#004B93";
const TEXTE = "#1E293B";
const GRIS = "#64748B";
const FOND = "#F4F7FB";
const BORD = "#CBD5E1";

/** Mail HTML aux couleurs Lait's Track : récapitulatif complet de l'intervention, tout le texte saisi est échappé. */
export function htmlRapport(d: RapportMail, options: { pdfJoint: boolean }): string {
  const infos: [string, string][] = [
    ["Exploitation", [d.ferme, d.ville].filter((x) => x.trim()).join(" — ")],
    ["Date", formatDate(d.date)],
    ["Technicien", d.technicien],
    ["Robot / équipement", d.equipement],
    ["Type", typeRapport(d) + (d.astreinte ? " (astreinte)" : "")],
    ...(d.type === "depannage" && (d.dureeMinutes ?? 0) > 0 ? [["Temps passé", formatTemps({ type: "depannage", dureeMinutes: d.dureeMinutes })] as [string, string]] : []),
    ...(d.heureDebut && d.heureFin ? [["Horaires", `${d.heureDebut.slice(0, 5)} – ${d.heureFin.slice(0, 5)}`] as [string, string]] : []),
    ...(d.reference ? [["Référence", d.reference] as [string, string]] : []),
  ];
  const lignesInfos = infos
    .filter(([, v]) => v.trim())
    .map(([l, v]) => `<tr><td style="padding:6px 12px 6px 0;color:${GRIS};font-size:13px;white-space:nowrap;vertical-align:top">${echapper(l)}</td><td style="padding:6px 0;color:${TEXTE};font-size:15px;font-weight:bold">${echapper(v)}</td></tr>`)
    .join("");
  const section = (titre: string, corps: string) =>
    `<h2 style="margin:24px 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:${BLEU}">${echapper(titre)}</h2><div style="border-left:3px solid ${BLEU};padding:2px 0 2px 12px;color:${TEXTE};font-size:15px;line-height:1.5">${corps}</div>`;
  const cellule = `padding:8px;border-bottom:1px solid ${BORD};font-size:14px;color:${TEXTE};vertical-align:top`;
  const entete = `padding:8px;background:${BLEU};color:#ffffff;font-size:12px;text-align:left;text-transform:uppercase`;
  const avecRobot = d.pieces.some((p) => p.robot?.trim());
  const pieces =
    d.pieces.length === 0
      ? `<p style="margin:0;color:${GRIS};font-size:15px">Aucune pièce remplacée lors de cette intervention.</p>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><th style="${entete}">Référence</th><th style="${entete}">Désignation</th><th style="${entete};text-align:right">Qté</th>${avecRobot ? `<th style="${entete}">Robot</th>` : ""}</tr>${d.pieces
          .map((p) => `<tr><td style="${cellule};font-weight:bold">${echapper(p.reference)}</td><td style="${cellule}">${echapper(p.designation)}</td><td style="${cellule};text-align:right">${echapper(String(p.quantite))}</td>${avecRobot ? `<td style="${cellule}">${echapper(p.robot ?? "")}</td>` : ""}</tr>`)
          .join("")}</table>`;
  const presence = mentionPresenceClient(d.clientPresent);
  const emetteur = d.concession.trim() || "Lait's Track";
  return `<!doctype html><html lang="fr"><body style="margin:0;padding:0;background:${FOND};font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid ${BORD};border-radius:8px;overflow:hidden">
<tr><td style="background:${BLEU};padding:20px 24px;color:#ffffff"><div style="font-size:13px;letter-spacing:.06em;text-transform:uppercase;opacity:.9">${echapper(emetteur)}</div><div style="font-size:22px;font-weight:bold;margin-top:4px">Rapport d'intervention</div></td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 16px;color:${TEXTE};font-size:15px;line-height:1.5">Bonjour,<br>Veuillez trouver ci-dessous le compte-rendu de notre intervention du ${echapper(formatDate(d.date))}${options.pdfJoint ? ", ainsi que le rapport complet en pièce jointe (PDF)" : ""}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};border-radius:6px"><tr><td style="padding:10px 16px"><table role="presentation" cellpadding="0" cellspacing="0">${lignesInfos}</table></td></tr></table>
${section("Travaux effectués", paragraphe(d.probleme) || "—")}
${d.travaux.trim() ? section("Complément", paragraphe(d.travaux)) : ""}
${d.remarques.trim() ? section("Observations", paragraphe(d.remarques)) : ""}
<h2 style="margin:24px 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:${BLEU}">Pièces posées</h2>
${pieces}
${presence ? `<p style="margin:24px 0 0;padding:10px 12px;background:${FOND};border-radius:6px;color:${TEXTE};font-size:14px">${echapper(presence)}</p>` : ""}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${BORD};color:${GRIS};font-size:12px;line-height:1.5">Document généré via Lait's Track — ${echapper(emetteur)}.</td></tr>
</table></td></tr></table></body></html>`;
}

export type ReglageBrevo = { expediteurEmail?: string | undefined; expediteurNom?: string | undefined; repondreA?: string | undefined };
export type MessageBrevo = { destinataire: string; objet: string; html: string; pdf?: { nom: string; base64: string } | undefined };

/** Corps de l'appel Brevo : expéditeur de secours si les réglages manquent, « répondre à » seulement s'il est valide. */
export function chargeBrevo(reglage: ReglageBrevo, m: MessageBrevo) {
  const email = emailValide(reglage.expediteurEmail) ? (reglage.expediteurEmail ?? "").trim() : EXPEDITEUR_SECOURS.email;
  const nom = reglage.expediteurNom?.trim() || EXPEDITEUR_SECOURS.nom;
  return {
    sender: { email, name: nom },
    to: [{ email: m.destinataire.trim() }],
    subject: m.objet,
    htmlContent: m.html,
    ...(emailValide(reglage.repondreA) ? { replyTo: { email: (reglage.repondreA ?? "").trim() } } : {}),
    ...(m.pdf ? { attachment: [{ name: m.pdf.nom, content: m.pdf.base64 }] } : {}),
  };
}

/** Message d'erreur précis montré au technicien quand Brevo refuse l'envoi. */
export function erreurBrevo(statut: number, corps: string): string {
  let detail = "";
  try {
    const lu: unknown = JSON.parse(corps);
    if (typeof lu === "object" && lu !== null) {
      const code = "code" in lu && typeof lu.code === "string" ? lu.code : "";
      const message = "message" in lu && typeof lu.message === "string" ? lu.message : "";
      detail = [code, message].filter(Boolean).join(" : ");
    }
  } catch {
    detail = "";
  }
  // Réponse non lisible : on montre quand même ce que Brevo a renvoyé.
  if (!detail) detail = corps.replace(/\s+/g, " ").trim();
  const cause = statut === 401 ? "clé Brevo refusée" : statut === 402 ? "crédit Brevo épuisé" : statut === 429 ? "trop d'envois en peu de temps" : statut >= 500 ? "service Brevo indisponible" : "envoi refusé par Brevo";
  return `Le rapport n'a pas été envoyé : ${cause} (erreur ${statut}${detail ? ` — réponse Brevo : ${detail.slice(0, 300)}` : ""}).`;
}

export type ResultatEnvoiRapport = { ok: true; email: string; /** Faux : l'adresse n'a pas pu être gardée sur la fiche ferme. */ memorise: boolean } | { ok: false; erreur: string };

// ---------------------------------------------------------------------------
// Compte-rendu « Conseil de performance » : modèle distinct, sans pièces détachées ni vocabulaire de dépannage.
// ---------------------------------------------------------------------------

export const TITRE_CONSEIL = "Compte-rendu — Conseil de performance";

export type CompteRenduConseil = { concession: string; ferme: string; ville: string; robots: string; date: string; dureeMinutes: number | null; conseils: string; conseiller: string };

export function objetConseil(d: Pick<CompteRenduConseil, "ferme" | "date">): string {
  return `${TITRE_CONSEIL} - ${d.ferme.trim() || "Votre exploitation"} - ${formatDate(d.date)}`.replace(/[\r\n]+/g, " ").slice(0, 200);
}

export function htmlConseil(d: CompteRenduConseil): string {
  const infos: [string, string][] = [
    ["Exploitation", [d.ferme, d.ville].filter((x) => x.trim()).join(" — ")],
    ["Robot(s)", d.robots],
    ["Date", formatDate(d.date)],
    ["Temps passé", (d.dureeMinutes ?? 0) > 0 ? formatTemps({ type: "conseil_performance", dureeMinutes: d.dureeMinutes }) : ""],
    ["Conseiller", d.conseiller],
  ];
  const lignes = infos
    .filter(([, v]) => v.trim())
    .map(([l, v]) => `<tr><td style="padding:6px 12px 6px 0;color:${GRIS};font-size:13px;white-space:nowrap;vertical-align:top">${echapper(l)}</td><td style="padding:6px 0;color:${TEXTE};font-size:15px;font-weight:bold">${echapper(v)}</td></tr>`)
    .join("");
  const emetteur = d.concession.trim() || "Lait's Track";
  return `<!doctype html><html lang="fr"><body style="margin:0;padding:0;background:${FOND};font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid ${BORD};border-radius:8px;overflow:hidden">
<tr><td style="background:${BLEU};padding:20px 24px;color:#ffffff"><div style="font-size:13px;letter-spacing:.06em;text-transform:uppercase;opacity:.9">${echapper(emetteur)}</div><div style="font-size:22px;font-weight:bold;margin-top:4px">${echapper(TITRE_CONSEIL)}</div></td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 16px;color:${TEXTE};font-size:15px;line-height:1.5">Bonjour,<br>Voici le compte-rendu de notre visite de conseil du ${echapper(formatDate(d.date))}.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};border-radius:6px"><tr><td style="padding:10px 16px"><table role="presentation" cellpadding="0" cellspacing="0">${lignes}</table></td></tr></table>
<h2 style="margin:24px 0 8px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:${BLEU}">Conseils effectués</h2>
<div style="border-left:3px solid #059669;padding:2px 0 2px 12px;color:${TEXTE};font-size:15px;line-height:1.5">${paragraphe(d.conseils) || "—"}</div>
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${BORD};color:${GRIS};font-size:12px;line-height:1.5">Document généré via Lait's Track — ${echapper(emetteur)}.</td></tr>
</table></td></tr></table></body></html>`;
}
