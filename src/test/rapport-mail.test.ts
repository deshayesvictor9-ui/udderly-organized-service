import { formatDate } from "@/lib/traite";
import { describe, expect, it } from "vitest";
import { chargeBrevo, emailValide, erreurBrevo, EXPEDITEUR_SECOURS, htmlRapport, objetRapport, rapportMail, type RapportMail } from "@/lib/rapport-mail";

const rapport: RapportMail = {
  concession: "Duval Services",
  date: "2026-12-24",
  type: "depannage",
  numeroVisite: null,
  technicien: "Victor D.",
  ferme: "GAEC <des> Prés",
  ville: "Vire",
  equipement: "Robot 1, Robot 2",
  dureeMinutes: 90,
  probleme: "Fuite d'air\nVanne changée",
  travaux: "",
  remarques: "",
  pieces: [{ reference: "98765", designation: "Vanne <3 voies>", quantite: 2, robot: "Robot 2" }],
  clientPresent: true,
};

describe("Rapport par e-mail (Brevo)", () => {
  it("le mail reprend ferme, date, technicien, robots, travaux et pièces posées, en échappant tout le texte saisi", () => {
    const html = htmlRapport(rapport, { pdfJoint: true });
    expect(html).toContain("#004B93");
    expect(html).toContain("GAEC &lt;des&gt; Prés — Vire");
    expect(html).toContain(formatDate("2026-12-24"));
    expect(html).toContain("Victor D.");
    expect(html).toContain("Robot 1, Robot 2");
    expect(html).toContain("Fuite d&#39;air<br>Vanne changée");
    expect(html).toContain("Vanne &lt;3 voies&gt;");
    expect(html).toContain("Le client était présent durant l&#39;intervention.");
    expect(html).toContain("pièce jointe (PDF)");
    expect(html).not.toContain("<des>");
    expect(htmlRapport({ ...rapport, pieces: [] }, { pdfJoint: false })).toContain("Aucune pièce remplacée");
    expect(objetRapport(rapport)).toBe(`Rapport d'intervention - GAEC <des> Prés - ${formatDate("2026-12-24")}`);
  });

  it("le serveur ne garde du rapport que les champs du mail : ni prêt entre collègues, ni prix, ni stock, ni notes", () => {
    const lu = rapportMail.parse({ ...rapport, notes: "interne", pieces: [{ reference: "1", designation: "Joint", quantite: 1, aRecommander: true, empruntA: "Aurélien", prixHt: 12, stock: 4 }] });
    expect(JSON.stringify(lu)).not.toMatch(/interne|Aurélien|prixHt|stock|aRecommander/);
  });

  it("expéditeur de secours si les réglages manquent, « répondre à » et PDF seulement s'ils existent", () => {
    const message = { destinataire: " client@orange.fr ", objet: "Objet", html: "<p>x</p>" };
    const secours = chargeBrevo({}, message);
    expect(secours.sender).toEqual({ email: EXPEDITEUR_SECOURS.email, name: "Duval Services SAV" });
    expect(secours.sender.email).toBe("rapports@sav.duvalservices.fr");
    expect(secours.to).toEqual([{ email: "client@orange.fr" }]);
    expect(secours).not.toHaveProperty("replyTo");
    expect(secours).not.toHaveProperty("attachment");
    const complet = chargeBrevo({ expediteurEmail: "sav@duval.fr", expediteurNom: "SAV Duval", repondreA: "secretariat@duval.fr" }, { ...message, pdf: { nom: "rapport.pdf", base64: "JVBERi0x" } });
    expect(complet.sender).toEqual({ email: "sav@duval.fr", name: "SAV Duval" });
    expect(complet.replyTo).toEqual({ email: "secretariat@duval.fr" });
    expect(complet.attachment).toEqual([{ name: "rapport.pdf", content: "JVBERi0x" }]);
    expect(chargeBrevo({ repondreA: "pas une adresse" }, message)).not.toHaveProperty("replyTo");
  });

  it("une adresse e-mail est vérifiée avant l'envoi, et l'erreur Brevo est rapportée précisément", () => {
    expect(emailValide("jerome@orange.fr")).toBe(true);
    for (const mauvaise of ["", "jerome", "jerome@orange", "a@b.fr, c@d.fr", "a b@c.fr", null]) expect(emailValide(mauvaise)).toBe(false);
    expect(erreurBrevo(400, '{"code":"invalid_parameter","message":"sender is not valid"}')).toBe("Le rapport n'a pas été envoyé : envoi refusé par Brevo (erreur 400 — réponse Brevo : invalid_parameter : sender is not valid).");
    expect(erreurBrevo(401, "non")).toContain("clé Brevo refusée (erreur 401 — réponse Brevo : non)");
  });
});
