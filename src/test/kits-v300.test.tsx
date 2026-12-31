import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KITS_V300, kitPourEquipement, kitV300, optionKitEquipee } from "@/lib/kits-v300";
import { kitDeVisite, type Intervention } from "@/lib/traite";
import { ContenuKitV300, KitIntervention, ResumeKitV300 } from "@/components/contenu-kit";

vi.mock("@/lib/store", () => ({ useStore: () => ({ tousEquipements: [
  { id: "classic", modele: "VMS Classic", options: [], fermeId: "f" },
  { id: "v310", modele: "VMS V310", options: ["OCC"], fermeId: "f" },
], fermes: [] }) }));
afterEach(cleanup);

describe("carnet officiel VMS V300/V310", () => {
  it("contient les 12 kits complets, dans l'ordre et avec les références officielles", () => {
    expect(KITS_V300.map((k) => k.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(KITS_V300.map((k) => k.refKit)).toEqual(["2150025306", "2150025307", "2150025308", "2150025309", "2150025310", "2150025311", "2150025312", "2150025313", "2150025314", "2150025315", "2150025316", "2150025317"]);
    expect(KITS_V300.map((k) => k.pointsCles.length)).toEqual([8, 7, 6, 8, 6, 9, 10, 7, 6, 8, 6, 8]);
    for (const kit of KITS_V300) {
      expect(kit.titreCourt.trim().length).toBeGreaterThan(20);
      expect(kit.pointsCles.every((p) => p.trim().length > 0)).toBe(true);
      expect(kitDeVisite("VMS V300", kit.numero)?.elements).toEqual(kit.pointsCles);
      expect(new Set(kit.options.map((o) => o.option)).size).toBe(kit.options.length);
      expect(kit.options.every((o) => o.libelle && o.pointsCles.length > 0)).toBe(true);
    }
    expect(kitV300(7)?.titreCourt).toBe("1ers jets, piège sanitaire, bagues vérin bras & tuyaux air/puls.");
  });
  it("réserve le test complet avec calibration aux kits 3, 6, 9 et 12", () => {
    expect(KITS_V300.filter((k) => k.testVms.type === "complet").map((k) => k.numero)).toEqual([3, 6, 9, 12]);
    expect(KITS_V300.filter((k) => k.testVms.calibrationCompteurs).map((k) => k.numero)).toEqual([3, 6, 9, 12]);
    expect(KITS_V300.filter((k) => k.testVms.type === "court").map((k) => k.numero)).toEqual([1, 2, 4, 5, 7, 8, 10, 11]);
  });
  it("répartit les options du carnet sans en inventer sur les fiches", () => {
    const numeros = (option: string) => KITS_V300.filter((k) => k.options.some((o) => o.option === option)).map((k) => k.numero);
    expect(numeros("occ")).toEqual([2, 5, 8, 11]);
    expect(numeros("hn100")).toEqual([2, 4, 6, 8, 10, 12]);
    expect(numeros("pcfTca")).toEqual([3, 6, 9, 12]);
    expect(numeros("bvv")).toEqual([3, 6, 9, 12]);
    expect(optionKitEquipee("hn100", ["HN"])).toBe(true);
    expect(optionKitEquipee("pcfTca", ["MCA"])).toBe(false);
    expect(optionKitEquipee("bvv", [])).toBe(false);
    expect(kitV300(12)?.options.find((o) => o.option === "bvv")?.pointsCles).toEqual(["Tuyau + kit n°1 + kit n°2"]);
  });
  it.each(["VMS V300", "VMS V310", "V300", "V310"])("reconnaît %s", (modele) => {
    expect(kitPourEquipement(modele, 7)?.numero).toBe(7);
  });
  it.each(["VMS Classic", "VMS Classic V300", "Autre", null, undefined])("exclut %s", (modele) => {
    expect(kitPourEquipement(modele, 7)).toBeNull();
  });
  it.each([0, 13, 1.5, null, undefined])("exclut le numéro invalide %s", (numero) => {
    expect(kitPourEquipement("VMS V300", numero)).toBeNull();
  });
  it("montre le résumé sur V310 et aucun résumé sur Classic", () => {
    const { rerender } = render(<ResumeKitV300 modele="VMS V310" numero={7} />);
    expect(screen.getByText(/^Kit 7 : 1ers jets/)).toBeTruthy();
    rerender(<ResumeKitV300 modele="VMS Classic" numero={7} />);
    expect(screen.queryByText(/^Kit 7/)).toBeNull();
  });
  it("montre le contenu complet et distingue les options renseignées", () => {
    const kit = kitV300(6);
    if (!kit) throw new Error("Kit 6 absent");
    render(<ContenuKitV300 kit={kit} options={["HN"]} />);
    expect(screen.getByRole("heading", { name: "Contenu du Kit 6 (réf. 2150025311)" })).toBeTruthy();
    expect(screen.getByText("Test VMS complet + calibration")).toBeTruthy();
    expect(screen.getByText("HN100 · Équipé :")).toBeTruthy();
    expect(screen.getByText("PCF/TCA · Si équipé :")).toBeTruthy();
  });
  it("reconnaît un V310 secondaire sans afficher le contenu sur un dépannage", () => {
    const i = { type: "preventif", numeroVisite: 7, equipementId: "classic", equipementIds: ["classic", "v310"] } as Intervention;
    const { rerender } = render(<KitIntervention intervention={i} />);
    expect(screen.getByText(/^Kit 7 :/)).toBeTruthy();
    rerender(<KitIntervention intervention={{ ...i, type: "depannage" }} />);
    expect(screen.queryByText(/^Kit 7 :/)).toBeNull();
    rerender(<KitIntervention intervention={{ ...i, equipementIds: ["classic"] }} />);
    expect(screen.queryByText(/^Kit 7 :/)).toBeNull();
  });
});
