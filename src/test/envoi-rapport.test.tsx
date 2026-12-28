import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demanderEnvoiRapport, oublierDemandeEnvoi, useDemandesEnvoi } from "@/lib/envoi-rapport";

describe("File d'envoi des rapports", () => {
  it("deux rapports validés coup sur coup partent tous les deux, sans s'écraser", () => {
    const { result } = renderHook(() => useDemandesEnvoi());
    act(() => {
      demanderEnvoiRapport("premier");
      demanderEnvoiRapport("second");
    });
    expect(result.current).toEqual(["premier", "second"]);
    act(() => oublierDemandeEnvoi("premier"));
    expect(result.current).toEqual(["second"]);
    act(() => oublierDemandeEnvoi("second"));
    expect(result.current).toEqual([]);
  });
});
