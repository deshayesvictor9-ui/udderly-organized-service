// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { cleBrouillon, definirCompteBrouillons, listerBrouillons } from "@/lib/brouillon";
import { cleEnvoiPreventif, demandeEnvoiPreventif, oublierEnvoisPreventif } from "@/lib/envois-preventif";
import { compteDepuisSession } from "@/lib/session-locale";
import { aResaisir, estPanneReseau, lireFileAttente } from "@/lib/traite";

const ROBOT = "11111111-1111-4111-8111-111111111111";
const ALICE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BRUNO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("Réseau faible et hors ligne", () => {
  it("distingue une panne de réseau d'un refus du serveur", () => {
    expect(estPanneReseau(new TypeError("Failed to fetch"))).toBe(true);
    expect(estPanneReseau(new Error("n'importe quoi"), false)).toBe(true);
    expect(estPanneReseau(new Error("Les robots de l'intervention n'ont pas pu être enregistrés"))).toBe(false);
  });
  it("garde une action en échec dans la file relue, avec son motif", () => {
    const file = [{ id: "a", creeLe: "2026-12-26T00:00:00Z", essais: 5, echec: "Refusée", action: { type: "secteur", fermeId: "f", secteur: "Nord" } }];
    expect(lireFileAttente(JSON.stringify(file))).toEqual(file);
  });
  it("ne reconnaît une session que si elle porte un compte et de quoi la renouveler", () => {
    expect(compteDepuisSession(JSON.stringify({ refresh_token: "r", user: { id: ALICE, email: "a@b.fr" } }))).toEqual({ id: ALICE, email: "a@b.fr" });
    expect(compteDepuisSession(JSON.stringify({ user: { id: ALICE } }))).toBeNull();
    expect(compteDepuisSession(null)).toBeNull();
    expect(compteDepuisSession("pas du json")).toBeNull();
  });
});

describe("Brouillons séparés par compte", () => {
  beforeEach(() => window.localStorage.clear());
  it("ne montre pas le brouillon d'un compte à un autre sur le même appareil", async () => {
    await definirCompteBrouillons(ALICE);
    window.localStorage.setItem(cleBrouillon(ROBOT), JSON.stringify({ probleme: "Fuite sur le bras", pieces: [] }));
    expect(cleBrouillon(ROBOT)).toContain(ALICE);
    expect(listerBrouillons().map((b) => b.equipementId)).toEqual([ROBOT]);
    await definirCompteBrouillons(BRUNO);
    expect(listerBrouillons()).toEqual([]);
    expect(window.localStorage.getItem(cleBrouillon(ROBOT))).toBeNull();
    await definirCompteBrouillons(ALICE);
    expect(listerBrouillons().map((b) => b.equipementId)).toEqual([ROBOT]);
  });
  it("reprend une fois un brouillon enregistré avant la séparation par compte", async () => {
    await definirCompteBrouillons(BRUNO);
    window.localStorage.setItem(`traitetrack:brouillon:${ROBOT}`, JSON.stringify({ probleme: "Ancien brouillon", pieces: [] }));
    await definirCompteBrouillons(ALICE);
    expect(window.localStorage.getItem(`traitetrack:brouillon:${ROBOT}`)).toBeNull();
    expect(listerBrouillons().map((b) => b.equipementId)).toEqual([ROBOT]);
  });
});

describe("Anti-doublons préventifs", () => {
  it("garde le même identifiant d'envoi par robot jusqu'à la réussite complète", () => {
    const cle = cleEnvoiPreventif(ALICE, "ferme", "2026-12-26", 3, ROBOT);
    let n = 0;
    const creer = () => `id-${++n}`;
    expect(demandeEnvoiPreventif(cle, creer)).toBe("id-1");
    expect(demandeEnvoiPreventif(cle, creer)).toBe("id-1");
    expect(demandeEnvoiPreventif(cleEnvoiPreventif(ALICE, "ferme", "2026-12-26", 3, "autre-robot"), creer)).toBe("id-2");
    oublierEnvoisPreventif([cle]);
    expect(demandeEnvoiPreventif(cle, creer)).toBe("id-3");
  });
});

describe("Modification après saisie Codial", () => {
  it("n'affiche le badge que tant que le rapport n'a pas été ressaisi", () => {
    expect(aResaisir({ saisiCodial: false, modifieApresSaisie: true })).toBe(true);
    expect(aResaisir({ saisiCodial: true, modifieApresSaisie: true })).toBe(false);
    expect(aResaisir({ saisiCodial: false })).toBe(false);
  });
});
