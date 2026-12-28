import { describe, expect, it } from "vitest";
import type { Creneau, Surcharge } from "@/lib/agenda-regles";
import { destinataireAppels, reponseDuJour, telephoneLisible, transfertActif, gardeDuJour, jetonValide, jourParis, libelleConfirmation, nettoyerTelephone, nomRelais, rangDuJour, reponseRelais, telephoneValide, voyantRelais, webhookValide } from "@/lib/relais-regles";

const REF = "2026-12-14";
const victor = { id: "victor", nom: "Victor Deshayes" };
const desvages = { id: "desvages", nom: "Aurélien Desvages" };
const CYCLE: Creneau[] = [
  { ordre: 1, reference: REF, techs: [{ id: "pierre", nom: "Pierre Papillon" }] },
  { ordre: 2, reference: REF, techs: [victor, desvages] },
];

describe("relais téléphonique d'astreinte", () => {
  it("retire les espaces et les points du numéro à l'enregistrement", () => {
    expect(nettoyerTelephone(" 06 12 34 56 78 ")).toBe("0612345678");
    expect(nettoyerTelephone("06.12.34.56.78")).toBe("0612345678");
    expect(nettoyerTelephone("+33 6 12 34 56 78")).toBe("+33612345678");
    expect(telephoneValide("0612345678")).toBe(true);
    expect(telephoneValide("")).toBe(true);
    expect(telephoneValide("06")).toBe(false);
  });

  it("prend la date du jour à Paris, même quand le serveur est encore la veille en heure universelle", () => {
    expect(jourParis(new Date("2026-12-25T23:30:00Z"))).toBe("2026-12-26");
    expect(jourParis(new Date("2026-06-30T22:30:00Z"))).toBe("2026-07-01");
    expect(rangDuJour("2026-12-26")).toBe(5);
    expect(rangDuJour("2026-12-21")).toBe(0);
  });

  it("désigne le technicien seul de la semaine, sans réglage jour par jour", () => {
    expect(gardeDuJour("2026-12-16", CYCLE, [])?.nom).toBe("Pierre Papillon");
  });

  it("en binôme, suit la garde du jour et reste à définir tant qu'elle n'est pas calée", () => {
    const gardes: Surcharge[] = [{ semaine: "2026-12-21", jour: 5, techs: [], garde: 2 }];
    expect(gardeDuJour("2026-12-26", CYCLE, gardes)?.nom).toBe("Aurélien Desvages");
    expect(gardeDuJour("2026-12-25", CYCLE, gardes)).toBeNull();
  });

  it("suit le remplacement exceptionnel de la semaine", () => {
    const remplacement: Surcharge[] = [{ semaine: "2026-12-14", jour: -1, techs: [victor], garde: null }];
    expect(gardeDuJour("2026-12-16", CYCLE, remplacement)?.nom).toBe("Victor Deshayes");
  });

  it("renvoie le format lu par MacroDroid", () => {
    expect(reponseRelais("2026-12-26", victor, "06 12 34 56 78")).toEqual({ telephone: "0612345678", nom: "Victor D", date: "2026-12-26", a_definir: false });
    expect(nomRelais("Aurélien Leroy (Junior)")).toBe("Aurélien L");
  });

  it("ne casse pas un renvoi existant : jour à définir ou technicien sans numéro", () => {
    expect(reponseRelais("2026-12-25", null, null)).toEqual({ telephone: "", nom: "", date: "2026-12-25", a_definir: true });
    expect(reponseRelais("2026-12-26", victor, null)).toEqual({ telephone: "", nom: "Victor D", date: "2026-12-26", a_definir: true });
    expect(reponseRelais("2026-12-26", victor, "abc")).toMatchObject({ telephone: "", a_definir: true });
  });

  it("refuse tout jeton absent, différent ou non configuré", () => {
    expect(jetonValide("secret-123", "secret-123")).toBe(true);
    expect(jetonValide("secret-124", "secret-123")).toBe(false);
    expect(jetonValide("secret-1234", "secret-123")).toBe(false);
    expect(jetonValide("secret", "secret-123")).toBe(false);
    expect(jetonValide(null, "secret-123")).toBe(false);
    expect(jetonValide("", "")).toBe(false);
    expect(jetonValide("x", undefined)).toBe(false);
  });

  it("n'accepte qu'une adresse sécurisée de MacroDroid", () => {
    expect(webhookValide("https://trigger.macrodroid.com/abc-123/astreinte")).toBe(true);
    expect(webhookValide("http://trigger.macrodroid.com/abc-123/astreinte")).toBe(false);
    expect(webhookValide("https://exemple.fr/abc")).toBe(false);
    expect(webhookValide("https://macrodroid.com.exemple.fr/abc")).toBe(false);
    expect(webhookValide("")).toBe(false);
  });

  it("voyant gris sans téléphone relais, vert si confirmé depuis moins de 2 heures, orange sinon", () => {
    const maintenant = new Date("2026-12-26T12:00:00Z");
    expect(voyantRelais(false, "2026-12-26T11:59:00Z", maintenant)).toBe("attente");
    expect(voyantRelais(true, "2026-12-26T10:30:00Z", maintenant, "0612345678", "0612345678")).toBe("vert");
    expect(voyantRelais(true, "2026-12-26T09:59:00Z", maintenant)).toBe("orange");
    expect(voyantRelais(true, null, maintenant)).toBe("orange");
  });

  it("écrit l'heure de la confirmation, avec le jour si ce n'est pas aujourd'hui", () => {
    const maintenant = new Date(2026, 11, 26, 12, 0);
    expect(libelleConfirmation(new Date(2026, 11, 26, 8, 5).toISOString(), maintenant)).toBe("confirmé à 08:05");
    expect(libelleConfirmation(new Date(2026, 11, 25, 18, 30).toISOString(), maintenant)).toBe("confirmé le 25/12 à 18:30");
  });

  describe("transfert d'appel manuel (GET /api/astreinte-relais)", () => {
    const MARDI = "2026-12-29"; // semaine de Pierre Papillon, seul
    const numeros = { pierre: "0611111111", victor: "06 22 22 22 22" };
    const versVictor = { userId: "victor", nom: "Victor Deshayes", jour: MARDI };

    it("sans transfert, renvoie le numéro du technicien prévu au planning", () => {
      expect(reponseDuJour(MARDI, CYCLE, [], null, numeros)).toEqual({ telephone: "0611111111", nom: "Pierre P", date: MARDI, a_definir: false });
    });
    it("un transfert manuel du jour prime sur le roulement et sur un remplacement de la semaine", () => {
      expect(reponseDuJour(MARDI, CYCLE, [], versVictor, numeros)).toEqual({ telephone: "0622222222", nom: "Victor D", date: MARDI, a_definir: false });
      const remplacement: Surcharge[] = [{ semaine: "2026-12-28", jour: -1, techs: [desvages], garde: null }];
      expect(destinataireAppels(MARDI, CYCLE, remplacement, null)).toEqual({ personne: desvages, manuel: false });
      expect(destinataireAppels(MARDI, CYCLE, remplacement, versVictor)).toEqual({ personne: { id: "victor", nom: "Victor Deshayes" }, manuel: true });
    });
    it("ne vaut que pour sa journée : le lendemain, le planning reprend tout seul", () => {
      expect(transfertActif(versVictor, "2026-12-30")).toBeNull();
      expect(reponseDuJour("2026-12-30", CYCLE, [], versVictor, numeros).nom).toBe("Pierre P");
    });
    it("personne choisie sans numéro : téléphone vide et a_definir vrai, pour ne pas casser le renvoi en place", () => {
      expect(reponseDuJour(MARDI, CYCLE, [], { userId: "desvages", nom: "Aurélien Desvages", jour: MARDI }, numeros)).toEqual({ telephone: "", nom: "Aurélien D", date: MARDI, a_definir: true });
    });
    it("affiche le numéro par paires", () => {
      expect(telephoneLisible("0612345678")).toBe("06 12 34 56 78");
      expect(telephoneLisible("+33612345678")).toBe("+33612345678");
      expect(telephoneLisible(null)).toBe("");
    });
  });
});
