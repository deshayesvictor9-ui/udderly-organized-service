import { describe, expect, it } from "vitest";
import { brouillonEnAttente, avecTrajet, separerTrajet, avecPresenceClient, separerPresenceClient, lignesFeuilleAstreinte, explicationAstreinte, segmentsAstreinte, minutesTrajet, astreinteAOuverture, champsManquants, heureComplete, menuAutorise, momentParis, ongletsQuiTiennent, reconnaitreHeure, reglageMenu } from "@/lib/traite";

describe("heure tapée au clavier", () => {
  it("reconnaît les chiffres seuls", () => {
    expect(reconnaitreHeure("830")).toBe("08:30");
    expect(reconnaitreHeure("0830")).toBe("08:30");
    expect(reconnaitreHeure("1830")).toBe("18:30");
    expect(reconnaitreHeure("18")).toBe("18:00");
    expect(reconnaitreHeure("9")).toBe("09:00");
    expect(reconnaitreHeure("0")).toBe("00:00");
    expect(reconnaitreHeure("2359")).toBe("23:59");
  });

  it("reconnaît h, H, point et deux-points", () => {
    for (const saisie of ["8h30", "8H30", "8.30", "8:30", " 08:30 ", "8 h 30"]) expect(reconnaitreHeure(saisie)).toBe("08:30");
    expect(reconnaitreHeure("18h")).toBe("18:00");
    expect(reconnaitreHeure("18H")).toBe("18:00");
    expect(reconnaitreHeure("9h")).toBe("09:00");
    expect(reconnaitreHeure("18:30")).toBe("18:30");
  });

  it("rejette les heures impossibles et ce qui n'est pas une heure", () => {
    for (const saisie of ["24", "2400", "25h", "1860", "8h75", "8:60", "960", "", "  ", "abc", "12345", "8h300", "-8", null, undefined]) expect(reconnaitreHeure(saisie)).toBeNull();
  });

  it("met au format pendant la frappe seulement quand la saisie est complète", () => {
    expect(heureComplete("1830")).toBe("18:30");
    expect(heureComplete("8h30")).toBe("08:30");
    expect(heureComplete("18:30")).toBe("18:30");
    // « 18 » peut encore devenir « 1830 » : rien n'est transformé avant de quitter le champ.
    for (const enCours of ["1", "18", "183", "8h", "8h3", "18:"]) expect(heureComplete(enCours)).toBeNull();
    expect(heureComplete("2575")).toBeNull();
  });
});

describe("astreinte cochée d'office à l'ouverture d'une nouvelle intervention", () => {
  // Heure d'hiver : Paris = UTC + 1. Le lundi 21 décembre 2026 est un jour de semaine.
  const paris = (jour: string, heure: string) => new Date(`${jour}T${heure}:00+01:00`);

  it("ne coche pas en semaine entre 8h00 et 17h00", () => {
    expect(astreinteAOuverture(paris("2026-12-21", "08:00"))).toBe(false);
    expect(astreinteAOuverture(paris("2026-12-22", "12:30"))).toBe(false);
    expect(astreinteAOuverture(paris("2026-12-24", "16:59"))).toBe(false);
  });

  it("coche en semaine avant 8h00 et à partir de 17h00", () => {
    expect(astreinteAOuverture(paris("2026-12-21", "07:59"))).toBe(true);
    expect(astreinteAOuverture(paris("2026-12-21", "17:00"))).toBe(true);
    expect(astreinteAOuverture(paris("2026-12-23", "23:30"))).toBe(true);
    expect(astreinteAOuverture(paris("2026-12-24", "02:15"))).toBe(true);
  });

  it("coche le samedi et le dimanche toute la journée", () => {
    expect(astreinteAOuverture(paris("2026-12-26", "10:00"))).toBe(true);
    expect(astreinteAOuverture(paris("2026-12-27", "14:00"))).toBe(true);
    expect(astreinteAOuverture(paris("2026-12-26", "00:05"))).toBe(true);
  });

  it("compte en heure de Paris, été comme hiver, quel que soit le fuseau de l'appareil", () => {
    // 15h30 en temps universel un mardi d'été : déjà 17h30 à Paris.
    expect(momentParis(new Date("2026-06-30T15:30:00Z"))).toEqual({ date: "2026-06-30", heure: "17:30" });
    expect(astreinteAOuverture(new Date("2026-06-30T15:30:00Z"))).toBe(true);
    expect(astreinteAOuverture(new Date("2026-06-30T14:30:00Z"))).toBe(false);
    // Vendredi 23h30 en temps universel : déjà samedi à Paris.
    expect(momentParis(new Date("2026-12-18T23:30:00Z"))).toEqual({ date: "2026-12-19", heure: "00:30" });
  });
});

describe("heures d'astreinte obligatoires", () => {
  const saisie = { type: "depannage" as const, technicien: "Victor", date: "2026-12-26", ferme: true, equipement: true, dureeMinutes: 60, compteRendu: "Pompe changée", clientPresent: true };

  it("bloque l'enregistrement tant qu'il manque une heure", () => {
    expect(champsManquants({ ...saisie, astreinte: true, heureDebut: null, heureFin: null })).toEqual(["heuresAstreinte"]);
    expect(champsManquants({ ...saisie, astreinte: true, heureDebut: "18:30", heureFin: null })).toEqual(["heuresAstreinte"]);
    expect(champsManquants({ ...saisie, astreinte: true, heureDebut: "18:30", heureFin: "25:00" })).toEqual(["heuresAstreinte"]);
  });

  it("laisse passer avec les deux heures, et ne demande rien hors astreinte", () => {
    expect(champsManquants({ ...saisie, astreinte: true, heureDebut: "18:30", heureFin: "20:00" })).toEqual([]);
    expect(champsManquants({ ...saisie, astreinte: false, heureDebut: null, heureFin: null })).toEqual([]);
    expect(champsManquants({ ...saisie, heureDebut: null, heureFin: null })).toEqual([]);
  });
});

describe("menu du secrétariat et barre du PC", () => {
  const secretaire = { role: "secretaire", superAdmin: false } as const;
  const tech = { role: "tech", superAdmin: false } as const;

  it("ouvre le menu d'un compte secrétariat dans l'ordre demandé, les autres onglets à la suite", () => {
    const menu = menuAutorise(secretaire);
    expect(menu.slice(0, 7)).toEqual(["fermes", "secretariat", "preventifs", "compresseurs", "optitraite", "chronologie", "messages"]);
    expect(menu.slice(7)).toEqual(["a-faire", "assistant", "a-redonner", "stock-camion", "agenda", "astreinte", "parametres"]);
    expect(reglageMenu(null, secretaire).map((l) => l.id)).toEqual(menu);
  });

  it("ne change pas l'ordre des techniciens ni un menu déjà personnalisé", () => {
    expect(menuAutorise(tech).slice(0, 5)).toEqual(["fermes", "preventifs", "a-faire", "assistant", "a-redonner"]);
    const perso = { ordre: ["messages", "secretariat", "fermes"], masques: [], actifs: [] };
    expect(reglageMenu(perso, secretaire).map((l) => l.id).filter((id) => perso.ordre.includes(id))).toEqual(["messages", "secretariat", "fermes"]);
  });

  it("garde tous les onglets quand ils tiennent, sinon réserve la place de « Plus »", () => {
    expect(ongletsQuiTiennent([100, 100, 100], 80, 308, 4)).toBe(3);
    expect(ongletsQuiTiennent([100, 100, 100], 80, 307, 4)).toBe(2);
    expect(ongletsQuiTiennent([100, 100, 100], 80, 287, 4)).toBe(1);
    expect(ongletsQuiTiennent([100, 100, 100], 80, 90, 4)).toBe(0);
    expect(ongletsQuiTiennent([], 80, 0, 4)).toBe(0);
  });
});


describe("trajet facultatif en astreinte", () => {
  it("ajoute 30 minutes de trajet à 60 minutes sur place, sans modifier les horaires", () => {
    const lignes = lignesFeuilleAstreinte("2026-12-30", "19:00", "20:00", 60, 30);
    expect(lignes).toEqual([
      { entry_date: "2026-12-30", start_time: "19:00", end_time: "20:00", duration_minutes: 60, period_type: "semaine_hors_horaires" },
      { entry_date: "2026-12-30", start_time: "", end_time: "", duration_minutes: 30, period_type: "semaine_hors_horaires" },
    ]);
    expect(lignes.reduce((n, l) => n + l.duration_minutes, 0)).toBe(90);
  });

  it("sans trajet, garde exactement le calcul habituel", () => {
    expect(lignesFeuilleAstreinte("2026-12-30", "19:00", "20:00", 60, 0)).toEqual(lignesFeuilleAstreinte("2026-12-30", "19:00", "20:00", 60));
    expect(avecTrajet("Réparation", 0)).toBe("Réparation");
  });

  it("garde le découpage semaine/week-end et ajoute le trajet une seule fois au jour de départ", () => {
    const lignes = lignesFeuilleAstreinte("2026-12-18", "22:00", "02:00", 240, 30);
    expect(lignes.map((l) => [l.entry_date, l.duration_minutes, l.period_type])).toEqual([
      ["2026-12-18", 120, "semaine_hors_horaires"], ["2026-12-19", 120, "weekend"], ["2026-12-18", 30, "semaine_hors_horaires"],
    ]);
  });

  it("les horaires mixtes ne comptent que leur partie astreinte, plus le trajet", () => {
    const lignes = lignesFeuilleAstreinte("2026-12-22", "16:00", "18:30", 150, 30);
    expect(lignes.reduce((n, l) => n + l.duration_minutes, 0)).toBe(120);
    expect(explicationAstreinte(segmentsAstreinte("2026-12-22", "16:00", "18:30", 150), "16:00", "18:30", 30)).toContain("Total astreinte : 2h00");
  });

  it("sans horaires connus, conserve la durée saisie et ajoute le trajet", () => {
    expect(lignesFeuilleAstreinte("2026-12-26", null, null, 60, 30).map((l) => l.duration_minutes)).toEqual([60, 30]);
  });

  it("borne les minutes de trajet, sans valeur négative ni infinie", () => {
    expect([-10, 30.6, 9999, NaN, Infinity].map(minutesTrajet)).toEqual([0, 31, 2880, 0, 0]);
  });

  for (const present of [true, false, null]) {
    it(`relit le trajet sans l’exposer dans le texte, présence client ${present}`, () => {
      const stocke = avecPresenceClient(avecTrajet("Réparation\nEssai OK", 30), present);
      const presence = separerPresenceClient(stocke);
      expect(presence.clientPresent).toBe(present);
      expect(separerTrajet(presence.texte)).toEqual({ texte: "Réparation\nEssai OK", trajetMinutes: 30 });
      expect(avecPresenceClient(avecTrajet(separerTrajet(presence.texte).texte, 45), present).match(/Temps de trajet astreinte/g)).toHaveLength(1);
    });
  }

  it("relit aussi un préventif encore dans work_done et les anciens textes sans trajet", () => {
    const workDone = avecPresenceClient(avecTrajet("Préventif fait", 15), false);
    expect(separerTrajet(separerPresenceClient(workDone).texte)).toEqual({ texte: "Préventif fait", trajetMinutes: 15 });
    expect(separerTrajet("Ancien rapport\nTest OK")).toEqual({ texte: "Ancien rapport\nTest OK", trajetMinutes: 0 });
  });
});


it("un trajet seul est une vraie saisie de brouillon, zéro ne crée pas un faux brouillon", () => {
  expect(brouillonEnAttente("r1", { type: "depannage", trajetMinutes: 30 })).not.toBeNull();
  expect(brouillonEnAttente("r1", { type: "depannage", trajetMinutes: 0 })).toBeNull();
});
