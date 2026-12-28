import { describe, expect, it } from "vitest";
import { dernieresDatesParFerme, estDeLaFerme } from "@/lib/traite";
import { inscriptionPushConfirmee } from "@/lib/push";
describe("Optimisation sans changer les résultats", () => {
 it("retrouve les dernières dates, y compris hors robot et multi-robots", () => {
  const eq = [{ id: "r1", fermeId: "f1" }, { id: "r2", fermeId: "f1" }, { id: "r3", fermeId: "f2" }];
  const lignes = [
   { equipementId: "r1", date: "2026-01-01" },
   { equipementId: "r2", equipementIds: ["r2", "r3"], date: "2026-02-01" },
   { equipementId: null, fermeId: "f1", date: "2026-03-01" },
   { equipementId: "inconnu", fermeId: "f3", date: "2026-04-01" },
  ];
  const dates = dernieresDatesParFerme(lignes, eq);
  expect([...dates]).toEqual([["f1", "2026-03-01"], ["f2", "2026-02-01"]]);
  for (const ferme of ["f1", "f2", "f3"]) {
   const ids = new Set(eq.filter((e) => e.fermeId === ferme).map((e) => e.id));
   expect(dates.get(ferme)).toBe(lignes.filter((i) => estDeLaFerme(i, ferme, ids)).map((i) => i.date).sort().at(-1));
  }
 });
 it("n’évite une inscription push que pour le même compte, le même abonnement et un reçu récent", () => {
  const recu = JSON.stringify({ userId: "victor", endpoint: "abc", date: 1000 });
  expect(inscriptionPushConfirmee(recu, "victor", "abc", 2000)).toBe(true);
  expect(inscriptionPushConfirmee(recu, "andy", "abc", 2000)).toBe(false);
  expect(inscriptionPushConfirmee(recu, "victor", "autre", 2000)).toBe(false);
  expect(inscriptionPushConfirmee(recu, "victor", "abc", 1000 + 24 * 60 * 60_000)).toBe(false);
  expect(inscriptionPushConfirmee(recu, "victor", "abc", 999)).toBe(false);
  expect(inscriptionPushConfirmee(null, "victor", "abc")).toBe(false);
  expect(inscriptionPushConfirmee("cassé", "victor", "abc")).toBe(false);
 });
});
