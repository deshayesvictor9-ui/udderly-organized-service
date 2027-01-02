import { describe, expect, it } from "vitest";
import { cleNom, creneauDeLaSemaine, estLundi, gardeSuivante, libelleSemaine, lundiDe, nomCourt, personneDuJour, peutAttribuerJour, planningAstreinte, relierPersonne, resumeAstreinte, semaineAstreinte, type Creneau, type Surcharge } from "@/lib/agenda-regles";
import { avecAstreinte, figureAuPlanning } from "@/lib/agenda-vue";
import { menuAutorise, ongletsAutorises } from "@/lib/traite";

const REF = "2026-12-14";
const pierre = { id: "pierre", nom: "Pierre Papillon" };
const victor = { id: "victor", nom: "Victor Deshayes" };
const desvages = { id: "desvages", nom: "Aurélien Desvages" };
const leroy = { id: "leroy", nom: "Aurélien Leroy (Junior)" };
const andy = { id: "andy", nom: "Andy Viot" };
const christophe = { id: "christophe", nom: "Christophe Groult" };
/** Roulement demandé : 4 semaines à partir du lundi 14 décembre 2026. */
const CYCLE: Creneau[] = [
  { ordre: 1, reference: REF, techs: [pierre] },
  { ordre: 2, reference: REF, techs: [victor, desvages] },
  { ordre: 3, reference: REF, techs: [leroy, andy] },
  { ordre: 4, reference: REF, techs: [christophe] },
];
const noms = (jour: string, surcharges: Surcharge[] = []) => semaineAstreinte(jour, CYCLE, surcharges).techs.map((t) => t.nom);

describe("roulement d'astreinte sur 4 semaines", () => {
  it("suit les quatre semaines demandées à partir du 14 décembre 2026", () => {
    expect(noms("2026-12-14")).toEqual(["Pierre Papillon"]);
    expect(noms("2026-12-21")).toEqual(["Victor Deshayes", "Aurélien Desvages"]);
    expect(noms("2026-12-28")).toEqual(["Aurélien Leroy (Junior)", "Andy Viot"]);
    expect(noms("2027-01-04")).toEqual(["Christophe Groult"]);
  });

  it("recommence après la semaine 4, et remonte aussi avant le lundi de référence", () => {
    expect(noms("2027-01-11")).toEqual(["Pierre Papillon"]);
    expect(noms("2027-01-18")).toEqual(["Victor Deshayes", "Aurélien Desvages"]);
    expect(noms("2026-12-07")).toEqual(["Christophe Groult"]);
    expect(noms("2026-11-16")).toEqual(["Pierre Papillon"]);
  });

  it("donne la même équipe du lundi au dimanche, y compris à cheval sur deux années", () => {
    expect(noms("2026-12-27")).toEqual(noms("2026-12-21"));
    expect(noms("2027-01-03")).toEqual(["Aurélien Leroy (Junior)", "Andy Viot"]);
    expect(semaineAstreinte("2027-01-01", CYCLE, [])).toMatchObject({ lundi: "2026-12-28", dimanche: "2027-01-03", binome: true, remplacee: false });
  });

  it("ne dépend pas de l'ordre de lecture des créneaux et reste vide sans roulement", () => {
    expect(creneauDeLaSemaine("2026-12-21", [...CYCLE].reverse())?.ordre).toBe(2);
    expect(semaineAstreinte("2026-12-21", [], [])).toMatchObject({ techs: [], binome: false, jours: [null, null, null, null, null, null, null] });
  });

  it("affiche la semaine précédente, la semaine en cours et les 12 suivantes", () => {
    const planning = planningAstreinte("2026-12-16", 14, CYCLE, []);
    expect(planning).toHaveLength(14);
    expect(planning[0]?.lundi).toBe("2026-12-14");
    expect(planning[13]?.lundi).toBe("2027-03-15");
  });
});

describe("remplacement d'une semaine", () => {
  const conges: Surcharge[] = [{ semaine: "2026-12-21", jour: -1, techs: [christophe], garde: null }];

  it("remplace l'équipe de cette semaine sans décaler le reste du roulement", () => {
    expect(semaineAstreinte("2026-12-23", CYCLE, conges)).toMatchObject({ techs: [christophe], remplacee: true, binome: false });
    expect(noms("2026-12-14", conges)).toEqual(["Pierre Papillon"]);
    expect(noms("2026-12-28", conges)).toEqual(["Aurélien Leroy (Junior)", "Andy Viot"]);
    expect(noms("2027-01-18", conges)).toEqual(["Victor Deshayes", "Aurélien Desvages"]);
  });

  it("un remplacement sans nom ne retire pas l'équipe du roulement", () => {
    expect(semaineAstreinte("2026-12-21", CYCLE, [{ semaine: "2026-12-21", jour: -1, techs: [], garde: null }])).toMatchObject({ techs: [victor, desvages], remplacee: false });
  });
});

describe("garde jour par jour en binôme", () => {
  const gardes: Surcharge[] = [
    { semaine: "2026-12-21", jour: 0, techs: [], garde: 1 },
    { semaine: "2026-12-21", jour: 1, techs: [], garde: 2 },
    { semaine: "2026-12-21", jour: 6, techs: [], garde: 2 },
    // Une autre semaine : ne doit jamais déborder sur celle-ci.
    { semaine: "2026-12-28", jour: 2, techs: [], garde: 1 },
  ];
  const semaine = semaineAstreinte("2026-12-21", CYCLE, gardes);

  it("attribue chaque jour réglé et laisse les autres sur « À définir »", () => {
    expect(semaine.jours).toEqual([1, 2, null, null, null, null, 2]);
    expect(personneDuJour(semaine, 0)).toEqual(victor);
    expect(personneDuJour(semaine, 1)).toEqual(desvages);
    expect(personneDuJour(semaine, 2)).toBeNull();
    expect(personneDuJour(semaine, 6)).toEqual(desvages);
  });

  it("un technicien seul assure tous les jours, même si d'anciennes gardes traînent", () => {
    const seul = semaineAstreinte("2026-12-14", CYCLE, [{ semaine: "2026-12-14", jour: 3, techs: [], garde: 2 }]);
    expect(seul.jours).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(personneDuJour(seul, 3)).toEqual(pierre);
  });

  it("bascule Technicien 1 → Technicien 2 → À définir → Technicien 1", () => {
    expect(gardeSuivante(null)).toBe(1);
    expect(gardeSuivante(1)).toBe(2);
    expect(gardeSuivante(2)).toBeNull();
  });

  it("réserve le réglage aux deux techniciens du binôme et à l'administration", () => {
    expect(peutAttribuerJour(semaine, "victor", false)).toBe(true);
    expect(peutAttribuerJour(semaine, "desvages", false)).toBe(true);
    expect(peutAttribuerJour(semaine, "pierre", false)).toBe(false);
    expect(peutAttribuerJour(semaine, "pierre", true)).toBe(true);
    // Semaine à un seul technicien : rien à répartir, même pour un admin.
    expect(peutAttribuerJour(semaineAstreinte("2026-12-14", CYCLE, []), "pierre", true)).toBe(false);
  });

  it("les gardes suivent l'équipe de remplacement de la semaine", () => {
    const echange: Surcharge[] = [...gardes, { semaine: "2026-12-21", jour: -1, techs: [pierre, andy], garde: null }];
    expect(personneDuJour(semaineAstreinte("2026-12-21", CYCLE, echange), 1)).toEqual(andy);
  });
});

describe("bandeau de Mon agenda", () => {
  it("annonce l'astreinte de la semaine, le collègue du binôme et mes jours de garde", () => {
    const gardes: Surcharge[] = [{ semaine: "2026-12-21", jour: 0, techs: [], garde: 1 }, { semaine: "2026-12-21", jour: 4, techs: [], garde: 2 }];
    const r = resumeAstreinte("victor", "2026-12-26", CYCLE, gardes);
    expect(r).toMatchObject({ type: "cette-semaine", collegue: desvages, mesJours: [0], aDefinir: 5 });
  });

  it("sans binôme, aucun collègue", () => {
    expect(resumeAstreinte("pierre", "2026-12-15", CYCLE, [])).toMatchObject({ type: "cette-semaine", collegue: null, mesJours: [0, 1, 2, 3, 4, 5, 6], aDefinir: 0 });
  });

  it("sinon donne la prochaine semaine d'astreinte, remplacements compris", () => {
    const r = resumeAstreinte("pierre", "2026-12-26", CYCLE, []);
    expect(r.type === "prochaine" && r.semaine.lundi).toBe("2027-01-11");
    const remplace = resumeAstreinte("pierre", "2026-12-26", CYCLE, [{ semaine: "2026-12-28", jour: -1, techs: [pierre, andy], garde: null }]);
    expect(remplace).toMatchObject({ type: "prochaine", collegue: andy, semaine: { lundi: "2026-12-28" } });
    expect(resumeAstreinte("secretaire", "2026-12-26", CYCLE, [])).toEqual({ type: "aucune" });
  });
});

describe("noms du roulement reliés aux comptes", () => {
  const membres = [
    { id: "p1", nom: "Pierre papillon" },
    { id: "p2", nom: "Deshayes Victor" },
    { id: "p3", nom: "Desvages Aurélien" },
    { id: "p4", nom: "Aurelien Leroy" },
    { id: "p5", nom: "Aurelien Duval" },
  ];

  it("retrouve le compte malgré l'ordre, les accents, la casse et la mention entre parenthèses", () => {
    expect(cleNom("Aurélien Leroy (Junior)")).toBe("aurelien leroy");
    expect(relierPersonne({ id: null, nom: "Pierre Papillon" }, membres)).toEqual({ id: "p1", nom: "Pierre Papillon" });
    expect(relierPersonne({ id: null, nom: "Victor Deshayes" }, membres).id).toBe("p2");
    expect(relierPersonne({ id: null, nom: "Aurélien Desvages" }, membres).id).toBe("p3");
    expect(relierPersonne({ id: null, nom: "Aurélien Leroy (Junior)" }, membres).id).toBe("p4");
  });

  it("garde le libellé en secours quand aucun compte ne correspond ou qu'il a disparu", () => {
    expect(relierPersonne({ id: null, nom: "Christophe Groult" }, membres)).toEqual({ id: null, nom: "Christophe Groult" });
    expect(relierPersonne({ id: "parti", nom: "Andy Viot" }, membres)).toEqual({ id: null, nom: "Andy Viot" });
    expect(relierPersonne({ id: "p2", nom: "Victor Deshayes" }, membres)).toEqual({ id: "p2", nom: "Victor Deshayes" });
  });

  it("ne choisit pas au hasard entre deux comptes du même nom", () => {
    expect(relierPersonne({ id: null, nom: "Jean Martin" }, [{ id: "a", nom: "Jean Martin" }, { id: "b", nom: "Martin Jean" }]).id).toBeNull();
  });
});

describe("affichage et menu", () => {
  it("écrit les semaines comme dans la demande", () => {
    expect(libelleSemaine("2026-12-14")).toBe("14–20 déc. 2026");
    expect(libelleSemaine("2026-12-28")).toBe("28 déc. 2026 – 3 janv. 2027");
    expect(libelleSemaine("2026-11-30")).toBe("30 nov. – 6 déc. 2026");
  });

  it("reconnaît un lundi et ramène n'importe quel jour à son lundi", () => {
    expect(estLundi("2026-12-14")).toBe(true);
    expect(estLundi("2026-12-15")).toBe(false);
    expect(estLundi("lundi")).toBe(false);
    expect(lundiDe("2026-12-20")).toBe("2026-12-14");
  });

  it("abrège au prénom sauf si les deux techniciens ont le même", () => {
    expect(nomCourt(victor, desvages)).toBe("Victor");
    expect(nomCourt(desvages, { id: null, nom: "Aurelien Leroy" })).toBe("Aurélien Desvages");
  });

  it("propose l'onglet Agenda à tous les rôles, dans le menu et pour la barre du bas", () => {
    for (const role of ["tech", "secretaire", "admin"] as const) {
      const compte = { role, superAdmin: false };
      expect(menuAutorise(compte)).toContain("agenda");
      expect(ongletsAutorises(compte)).toContain("agenda");
    }
  });
});

describe("Astreinte posée d'après le roulement", () => {
  // Semaine du 4 janvier 2027 : le tour de Christophe.
  const semaine = semaineAstreinte("2027-01-04", CYCLE, []);

  it("met l'équipe d'astreinte en « Astreinte + Dépannage » du lundi au vendredi, sans planning importé", () => {
    expect(avecAstreinte([], semaine, "2027-01-04", "christophe")).toEqual(["Astreinte + Dépannage"]);
    expect(avecAstreinte([], semaine, "2027-01-08", "christophe")).toEqual(["Astreinte + Dépannage"]);
    expect(avecAstreinte([], semaine, "2027-01-09", "christophe")).toEqual([]);
    expect(avecAstreinte([], semaine, "2027-01-04", "andy")).toEqual([]);
  });

  it("ne répète pas un rôle déjà lu dans le planning et garde les autres", () => {
    expect(avecAstreinte(["Dépannage", "Entretien"], semaine, "2027-01-05", "christophe")).toEqual(["Astreinte + Dépannage", "Entretien"]);
  });

  it("ne liste pas au planning un technicien hors roulement sans rien cette semaine (Dorian Hamel)", () => {
    const dorian = { id: "dorian", terrain: true, technicien: true };
    expect(figureAuPlanning(dorian, CYCLE, false)).toBe(false);
    expect(figureAuPlanning(dorian, CYCLE, true)).toBe(true);
    expect(figureAuPlanning({ id: "andy", terrain: true, technicien: true }, CYCLE, false)).toBe(true);
  });
});
