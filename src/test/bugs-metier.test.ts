import { describe, expect, it } from "vitest";
import { semainesAConserver, semainesModifiees, type Creneau, type Surcharge } from "@/lib/agenda-regles";
import { lignesDeLaPiece, mouvementsStock, posesHorsEmprunt } from "@/lib/stock-regles";
import {
  donneesRapport,
  estSupprime,
  identiteRapportChangee,
  interventionsDuRobot,
  kitDeCampagne,
  lignesSaisieAstreinte,
  nomEquipementDe,
  piecesDesCibles,
  recalculPreventif,
  robotsAProposer,
  suiviNouveauPreventif,
  SUFFIXE_SUPPRIME,
  totauxAstreinte,
  type Intervention,
  type PeriodeAstreinte,
} from "@/lib/traite";

describe("Saisie manuelle d'astreinte", () => {
  const saisie = (date: string) => ({ date, debut: "22:00", fin: "02:00", minutes: 240, periode: "semaine_hors_horaires" as PeriodeAstreinte });

  it("un vendredi 22 h – 2 h compte 2 h de semaine et 2 h de week-end", () => {
    const lignes = lignesSaisieAstreinte(saisie("2026-12-11"));
    expect(lignes.map((l) => [l.date, l.debut, l.fin, l.minutes, l.periode])).toEqual([
      ["2026-12-11", "22:00", "00:00", 120, "semaine_hors_horaires"],
      ["2026-12-12", "00:00", "02:00", 120, "weekend"],
    ]);
    expect(totauxAstreinte(lignes)).toEqual({ semaine: 120, weekend: 120, total: 240 });
  });

  it("la nuit qui entre dans un jour férié compte en férié après minuit", () => {
    // Jeudi 24/12 22 h → vendredi 25/12 (Noël) 2 h.
    expect(totauxAstreinte(lignesSaisieAstreinte(saisie("2026-12-24")))).toEqual({ semaine: 120, weekend: 120, total: 240 });
  });
});

describe("Préventifs : campagne et recalcul", () => {
  const ferme = { dernierEntretien: "2026-12-01", dernierKit: 3 };

  it("deux robots faits sur deux jours gardent le même kit, sans en sauter un", () => {
    expect(kitDeCampagne(ferme, "2026-12-02")).toBe(3);
    const lendemain = suiviNouveauPreventif(ferme, "2026-12-02", 3);
    expect(lendemain).toEqual({ dernierEntretien: "2026-12-02", prochainEntretien: "2027-04-02" });
  });

  it("la campagne suivante, quatre mois plus tard, avance bien au kit suivant", () => {
    expect(kitDeCampagne(ferme, "2027-04-01")).toBeNull();
    expect(suiviNouveauPreventif(ferme, "2027-04-01", 4)).toMatchObject({ dernierKit: 4, prochainKit: 5 });
  });

  it("supprimer le dernier préventif repart de celui qui reste en base", () => {
    const avant = { type: "preventif" as const, date: "2026-12-01", kit: 3 };
    expect(recalculPreventif(ferme, avant, null, [{ date: "2026-08-01", kit: 2 }])).toEqual({ dernierEntretien: "2026-08-01", prochainEntretien: "2026-12-01", dernierKit: 2, prochainKit: 3 });
  });

  it("corriger la date ou passer le rapport en dépannage recalcule aussi l'échéance", () => {
    const avant = { type: "preventif" as const, date: "2026-12-01", kit: 3 };
    expect(recalculPreventif(ferme, avant, { ...avant, date: "2026-11-20" }, [{ date: "2026-11-20", kit: 3 }])).toMatchObject({ dernierEntretien: "2026-11-20", prochainEntretien: "2027-03-20" });
    expect(recalculPreventif(ferme, avant, { ...avant, type: "depannage", kit: null }, [{ date: "2026-08-01", kit: 2 }])).toMatchObject({ dernierEntretien: "2026-08-01", prochainKit: 3 });
  });

  it("une échéance plus récente saisie à la main n'est pas écrasée par la suppression d'un vieux rapport", () => {
    expect(recalculPreventif(ferme, { type: "preventif", date: "2026-08-01", kit: 2 }, null, [])).toBeNull();
  });

  it("sans aucun préventif restant, la visite supprimée reste à faire avec son kit", () => {
    expect(recalculPreventif(ferme, { type: "preventif", date: "2026-12-01", kit: 3 }, null, [])).toEqual({ dernierEntretien: null, prochainEntretien: "2026-12-01", dernierKit: null, prochainKit: 3 });
  });
});

describe("Rapport déjà saisi dans Codial", () => {
  const base = { date: "2026-12-01", type: "depannage", equipementIds: ["a"], autre: null, astreinte: false };
  it("signale un changement de date, de robot, de type ou d'astreinte, et rien d'autre", () => {
    for (const changement of [{ date: "2026-12-02" }, { equipementIds: ["b"] }, { type: "preventif" }, { astreinte: true }]) expect(identiteRapportChangee(base, { ...base, ...changement }), JSON.stringify(changement)).toBe(true);
    expect(identiteRapportChangee(base, { ...base })).toBe(false);
  });
});

describe("Robot supprimé", () => {
  const supprime = { id: "r1", nom: `Robot 1${SUFFIXE_SUPPRIME}`, numeroSerie: "S1" };
  const voisin = { id: "r2", nom: "Robot 2", numeroSerie: "S2" };
  const piece = { reference: "AB12", designation: "Joint", quantite: 1, aRecommander: false, equipementId: "r1", sousGarantie: true };
  const rapport = { id: "i1", equipementId: "r1", equipementIds: ["r1"], date: "2026-06-01", type: "depannage", pieces: [piece], photos: [], probleme: "Panne", travaux: "", remarques: "", technicien: "Victor" } as unknown as Intervention;

  it("garde son historique et ses garanties sous « Robot 1 (supprimé) », sans basculer sur le voisin", () => {
    expect(nomEquipementDe(rapport, supprime)).toBe("Robot 1 (supprimé)");
    expect(donneesRapport("Concession", rapport, supprime, undefined, [supprime, voisin]).equipement).toContain("Robot 1 (supprimé)");
    expect(interventionsDuRobot([rapport], "r1")[0]?.pieces).toHaveLength(1);
    expect(interventionsDuRobot([rapport], "r2")).toEqual([]);
  });

  it("n'est plus proposé à la saisie, sauf sur une fiche qui le portait déjà", () => {
    expect(estSupprime(supprime)).toBe(true);
    expect(robotsAProposer([supprime, voisin]).map((e) => e.id)).toEqual(["r2"]);
    const gardes = robotsAProposer([supprime, voisin], ["r1"]).map((e) => e.id);
    expect(piecesDesCibles([piece], gardes, false)).toEqual([piece]);
  });
});

describe("Stock camion par référence", () => {
  const aucune = () => null;
  it("une pièce ajoutée au catalogue après coup est bien débitée de la ligne saisie avant", () => {
    const camion = [{ id: "s1", quantity: 3, part_key: "ref:AB12", part_reference: "ab 12", part_id: null }];
    // Depuis, la pièce a une fiche catalogue : sa clé est devenue son identifiant.
    const [posee] = posesHorsEmprunt([{ reference: "AB12", designation: "Joint", quantite: 2 }], [], () => "fiche-catalogue");
    const lignes = lignesDeLaPiece(camion, posee!);
    expect(mouvementsStock(lignes, -posee!.quantite)).toEqual([{ id: "s1", avant: 3, apres: 1 }]);
  });

  it("sort de plusieurs lignes de la même référence sans passer sous 0", () => {
    const camion = [
      { id: "s1", quantity: 1, part_key: "ref:AB12", part_reference: "AB12", part_id: null },
      { id: "s2", quantity: 2, part_key: "uuid", part_reference: "AB12", part_id: "uuid" },
    ];
    const [posee] = posesHorsEmprunt([{ reference: "AB12", designation: "Joint", quantite: 5 }], [], aucune);
    expect(mouvementsStock(lignesDeLaPiece(camion, posee!), -5).map((m) => m.apres)).toEqual([0, 0]);
  });
});

describe("Nouveau roulement d'astreinte", () => {
  const creneau = (ordre: number, nom: string, second?: string): Creneau => ({ ordre, reference: "2026-12-07", techs: [{ id: nom, nom }, ...(second ? [{ id: second, nom: second }] : [])] });
  const avant = [creneau(1, "Paul", "Luc"), creneau(2, "Andy")];
  const apres = [creneau(1, "Marc"), creneau(2, "Andy")];
  // La semaine du 04/01 a un jour de garde déjà réglé.
  const surcharges: Surcharge[] = [{ semaine: "2027-01-04", jour: 2, techs: [], garde: 2 }];

  it("annonce les gardes qui changeraient, jours réglés compris", () => {
    const changees = semainesModifiees(avant, apres, surcharges, "2026-12-28", 4);
    expect(changees.map((s) => [s.lundi, s.joursRegles])).toEqual([["2027-01-04", 1], ["2027-01-18", 0]]);
  });

  it("à partir d'une date, garde les semaines d'avant et celles déjà réglées", () => {
    const gardees = semainesAConserver(avant, apres, surcharges, "2027-02-01", "2026-12-28").map((s) => s.lundi);
    expect(gardees).toContain("2026-12-21");
    expect(gardees).toContain("2027-01-04");
    expect(gardees.filter((l) => l >= "2027-02-01")).toEqual([]);
  });
});
