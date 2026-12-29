// @vitest-environment node
// Le socle gardé sur le téléphone est propre à chaque compte, part à la déconnexion, et ne fait jamais échouer l'application.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { effacerHorsLigne, fermerCompteHorsLigne, garderHorsLigne, lireHorsLigne, ouvrirCompteHorsLigne } from "@/lib/cache-hors-ligne";
import type { Ferme, Profil } from "@/lib/traite";
import { fauxIndexedDB } from "./faux-indexeddb";

const ferme = (id: string) => ({ id, nom: `Ferme ${id}` }) as Ferme;
const profil = (id: string) => ({ id, nomComplet: id }) as Profil;
let faux: ReturnType<typeof fauxIndexedDB>;

beforeEach(() => {
  faux = fauxIndexedDB();
  vi.stubGlobal("indexedDB", faux.indexedDB);
  ouvrirCompteHorsLigne("victor");
  ouvrirCompteHorsLigne("aurelien");
});

describe("cache hors ligne", () => {
  it("relit ce qui a été gardé, compte par compte", async () => {
    await garderHorsLigne("victor", "profil", profil("victor"));
    await garderHorsLigne("victor", "fermes", [ferme("a")]);
    await garderHorsLigne("aurelien", "fermes", [ferme("b")]);
    expect(await lireHorsLigne("victor")).toEqual({ profil: profil("victor"), fermes: [ferme("a")] });
    expect(await lireHorsLigne("aurelien")).toEqual({ fermes: [ferme("b")] });
  });

  it("ignore un profil d'un autre compte ou une donnée abîmée", async () => {
    faux.donnees.set("victor:profil", profil("aurelien"));
    faux.donnees.set("victor:fermes", "illisible");
    expect(await lireHorsLigne("victor")).toEqual({});
  });

  it("à la déconnexion, tout part et une écriture en retard ne recrée rien", async () => {
    await garderHorsLigne("victor", "fermes", [ferme("a")]);
    await garderHorsLigne("aurelien", "fermes", [ferme("b")]);
    const enRetard = garderHorsLigne("victor", "equipe", []);
    await Promise.all([fermerCompteHorsLigne("victor"), enRetard]);
    await garderHorsLigne("victor", "fermes", [ferme("a")]);
    expect(await lireHorsLigne("victor")).toEqual({});
    expect(await lireHorsLigne("aurelien")).toEqual({ fermes: [ferme("b")] });
    // Reconnexion : le cache reprend.
    ouvrirCompteHorsLigne("victor");
    await garderHorsLigne("victor", "fermes", [ferme("a")]);
    expect((await lireHorsLigne("victor")).fermes).toHaveLength(1);
  });

  it("reste silencieux quand le stockage est absent ou refuse", async () => {
    for (const casse of [undefined, { open: () => { throw new Error("interdit"); } }]) {
      vi.stubGlobal("indexedDB", casse);
      await expect(garderHorsLigne("victor", "fermes", [])).resolves.toBeUndefined();
      await expect(lireHorsLigne("victor")).resolves.toEqual({});
      await expect(effacerHorsLigne("victor")).resolves.toBeUndefined();
    }
  });
});
