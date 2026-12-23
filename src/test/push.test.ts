// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildPushPayload } from "@block65/webcrypto-web-push";
import { alerteDansAppli, chargeMessage, doitAfficherBandeau, endpointPushAccepte, etatPush, filDuLien, octetsBase64Url } from "@/lib/push-regles";

const b64url = (o: Uint8Array | ArrayBuffer) => Buffer.from(o instanceof Uint8Array ? o : new Uint8Array(o)).toString("base64url");

describe("notifications push", () => {
  it("donne l'état réel de l'appareil", () => {
    expect(etatPush({ supporte: true, permission: "granted", inscrit: true })).toBe("actives");
    expect(etatPush({ supporte: true, permission: "granted", inscrit: false })).toBe("non-inscrit");
    expect(etatPush({ supporte: true, permission: "default", inscrit: false })).toBe("non-activees");
    expect(etatPush({ supporte: true, permission: "denied", inscrit: true })).toBe("bloquees");
    expect(etatPush({ supporte: false, permission: "granted", inscrit: true })).toBe("indisponible");
  });

  it("met le prénom de l'expéditeur en titre, un aperçu court et le lien vers le fil", () => {
    expect(chargeMessage({ id: "abc", type: "direct" }, "Aurélien Martin", "Tu as la pompe ?")).toEqual({ title: "Aurélien", body: "Tu as la pompe ?", url: "/messages?fil=abc", tag: "abc" });
    expect(chargeMessage({ id: "abc", type: "general" }, "Aurélien Martin", "x").title).toBe("Aurélien · Chat Général");
    expect(chargeMessage({ id: "abc", type: "technicians" }, "Aurélien Martin", "x").title).toBe("Aurélien · Chat Techniciens");
    const long = chargeMessage({ id: "abc", type: "direct" }, "Aurélien", "a".repeat(500)).body;
    expect(long).toHaveLength(120);
    expect(long.endsWith("…")).toBe(true);
    expect(filDuLien("/messages?fil=abc")).toBe("abc");
    expect(filDuLien("/messages")).toBeNull();
    expect(filDuLien("/parametres?fil=abc")).toBeNull();
  });

  it("n'affiche le bandeau que pour le message d'un autre, application à l'écran et fil fermé", () => {
    const base = { auteurId: "lui", moi: "moi", salonId: "a", filOuvert: null, pageVisible: true };
    expect(doitAfficherBandeau(base)).toBe(true);
    expect(doitAfficherBandeau({ ...base, auteurId: "moi" })).toBe(false);
    expect(doitAfficherBandeau({ ...base, filOuvert: "a" })).toBe(false);
    expect(doitAfficherBandeau({ ...base, pageVisible: false })).toBe(false);
  });

  it("sonne dans l'application ouverte pour chaque message d'un autre, sauf si le son est coupé", () => {
    const base = { auteurId: "lui", moi: "moi", salonId: "a", filOuvert: null, pageVisible: true, son: true, pushActif: true };
    // Vraie notification active : l'application sonne, sans bandeau en double.
    expect(alerteDansAppli(base)).toEqual({ son: true, bandeau: false });
    // Même dans la conversation ouverte, le message sonne.
    expect(alerteDansAppli({ ...base, filOuvert: "a" })).toEqual({ son: true, bandeau: false });
    // Réglage « Son des messages » désactivé.
    expect(alerteDansAppli({ ...base, son: false }).son).toBe(false);
    // Ses propres messages et l'application en arrière-plan ne sonnent pas ici.
    expect(alerteDansAppli({ ...base, auteurId: "moi" }).son).toBe(false);
    expect(alerteDansAppli({ ...base, pageVisible: false }).son).toBe(false);
    // Appareil sans vraie notification : le bandeau prend le relais.
    expect(alerteDansAppli({ ...base, pushActif: false })).toEqual({ son: true, bandeau: true });
  });

  it("montre les notifications coupées par l'utilisateur", () => {
    expect(etatPush({ supporte: true, permission: "granted", inscrit: false, coupe: true })).toBe("coupees");
    expect(etatPush({ supporte: false, permission: "granted", inscrit: false, coupe: true })).toBe("indisponible");
  });

  it("n'accepte que les services de notification connus, en https", () => {
    expect(endpointPushAccepte("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(endpointPushAccepte("https://web.push.apple.com/abc")).toBe(true);
    expect(endpointPushAccepte("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(endpointPushAccepte("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(endpointPushAccepte("https://fcm.googleapis.com.exemple.fr/abc")).toBe(false);
    expect(endpointPushAccepte("https://localhost/abc")).toBe(false);
    expect(endpointPushAccepte("pas une adresse")).toBe(false);
  });

  it("convertit la clé publique base64url en octets", () => {
    expect([...octetsBase64Url("AQID-_8")]).toEqual([1, 2, 3, 251, 255]);
    expect(() => octetsBase64Url("pas une clé !")).toThrow();
    expect(() => octetsBase64Url("")).toThrow();
  });

  it("chiffre une notification que seul l'appareil abonné peut lire, signée avec la clé du serveur", async () => {
    const ec = { name: "ECDH", namedCurve: "P-256" } as const;
    // Clés du serveur (VAPID) au format habituel : publique brute sur 65 octets, privée sur 32 octets.
    const serveur = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const publique = b64url(await crypto.subtle.exportKey("raw", serveur.publicKey));
    const privee = (await crypto.subtle.exportKey("jwk", serveur.privateKey)).d ?? "";
    // Abonnement d'un appareil.
    const appareil = await crypto.subtle.generateKey(ec, true, ["deriveBits"]);
    const uaPublique = new Uint8Array(await crypto.subtle.exportKey("raw", appareil.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const charge = chargeMessage({ id: "abc", type: "direct" }, "Aurélien Martin", "Tu as la pompe ?");

    const requete = await buildPushPayload(
      { data: charge, options: { ttl: 3600, urgency: "high" } },
      { endpoint: "https://fcm.googleapis.com/fcm/send/abc", expirationTime: null, keys: { auth: b64url(auth), p256dh: b64url(uaPublique) } },
      { subject: "mailto:test@exemple.fr", publicKey: publique, privateKey: privee },
    );
    expect(requete.headers.authorization).toContain(`k=${publique}`);
    expect(requete.headers["content-encoding"]).toBe("aes128gcm");

    // Déchiffrement côté appareil (RFC 8291).
    const corps = requete.body;
    const sel = corps.slice(0, 16);
    const longueurCle = corps[20] ?? 0;
    const asPublique = corps.slice(21, 21 + longueurCle);
    const chiffre = corps.slice(21 + longueurCle);
    const cleServeur = await crypto.subtle.importKey("raw", asPublique, ec, false, []);
    const partage = await crypto.subtle.deriveBits({ name: "ECDH", public: cleServeur }, appareil.privateKey, 256);
    const hkdf = async (salt: Uint8Array, ikm: ArrayBuffer | Uint8Array, info: Uint8Array, bits: number) =>
      crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]), bits);
    const texte = new TextEncoder();
    const infoCle = new Uint8Array([...texte.encode("WebPush: info\0"), ...uaPublique, ...asPublique]);
    const ikm = await hkdf(auth, partage, infoCle, 256);
    const cek = await hkdf(sel, ikm, texte.encode("Content-Encoding: aes128gcm\0"), 128);
    const nonce = await hkdf(sel, ikm, texte.encode("Content-Encoding: nonce\0"), 96);
    const clair = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), chiffre));
    const fin = clair.lastIndexOf(2);
    expect(JSON.parse(new TextDecoder().decode(clair.slice(0, fin)))).toEqual(charge);
  });
});
