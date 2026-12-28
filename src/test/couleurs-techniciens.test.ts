import { beforeEach, describe, expect, it, vi } from "vitest";

const A = "00000000-0000-0000-0000-00000000000a";
const AUTRE = "00000000-0000-0000-0000-00000000000b";
const TECH = "00000000-0000-0000-0000-00000000000c";
const etat = vi.hoisted(() => ({
  superAdmin: true,
  concessionCible: "00000000-0000-0000-0000-00000000000a",
  role: "tech" as "tech" | "admin" | "secretaire" | null,
  ecrits: [] as { table: string; valeurs: unknown; filtres: Record<string, unknown> }[],
}));

// Requête Supabase minimale : les filtres restent disponibles jusqu'à maybeSingle().
function requete(table: string) {
  const filtres: Record<string, unknown> = {};
  const q: any = {};
  q.select = () => q;
  q.eq = (colonne: string, valeur: unknown) => {
    filtres[colonne] = valeur;
    return q;
  };
  q.update = (valeurs: unknown) => {
    etat.ecrits.push({ table, valeurs, filtres });
    return q;
  };
  q.maybeSingle = async () => {
    if (table === "profiles") {
      return { data: filtres["id"] === TECH && filtres["concession_id"] === etat.concessionCible ? { id: TECH } : null, error: null };
    }
    if (table === "user_roles") {
      return { data: filtres["user_id"] === TECH && etat.role ? { role: etat.role } : null, error: null };
    }
    return { data: null, error: null };
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => requete(table) } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chaine: any = {};
    chaine.middleware = () => chaine;
    chaine.inputValidator = () => chaine;
    chaine.handler = (h: unknown) => h;
    return chaine;
  },
}));

import { choisirCouleurTechnicien } from "@/lib/a-faire.functions";

function appelant() {
  return {
    rpc: async (nom: string) => ({
      data:
        nom === "is_super_admin" ? etat.superAdmin
        : nom === "current_concession_id" ? A
        : { concession_id: A, concession_active: true, role: "tech", est_super_admin: etat.superAdmin },
      error: null,
    }),
  } as never;
}

function appeler(data: { technicienId: string; couleur: string | null }) {
  return (choisirCouleurTechnicien as unknown as (x: unknown) => Promise<{ ok: boolean; erreur?: string }>)({ data, context: { supabase: appelant(), userId: "super-admin" } });
}

beforeEach(() => {
  etat.superAdmin = true;
  etat.concessionCible = A;
  etat.role = "tech";
  etat.ecrits = [];
});

describe("couleurs des techniciens — droits Super-Admin", () => {
  it("refuse un administrateur de concession, sans écrire", async () => {
    etat.superAdmin = false;
    expect(await appeler({ technicienId: TECH, couleur: "#059669" })).toEqual({ ok: false, erreur: "Réservé au Super-Admin." });
    expect(etat.ecrits).toEqual([]);
  });

  it("enregistre la couleur normalisée du technicien dans la concession visible", async () => {
    expect(await appeler({ technicienId: TECH, couleur: "#0088ce" })).toEqual({ ok: true });
    expect(etat.ecrits).toHaveLength(1);
    expect(etat.ecrits[0]?.valeurs).toEqual({ list_color: "#004B93" });
    expect(etat.ecrits[0]?.filtres).toMatchObject({ id: TECH, concession_id: A });
  });

  it("refuse un membre d'une autre concession", async () => {
    etat.concessionCible = AUTRE;
    expect(await appeler({ technicienId: TECH, couleur: "#059669" })).toEqual({ ok: false, erreur: "Technicien introuvable dans cette concession." });
    expect(etat.ecrits).toEqual([]);
  });

  it("refuse un administrateur ou une secrétaire comme cible", async () => {
    etat.role = "admin";
    expect(await appeler({ technicienId: TECH, couleur: "#059669" })).toEqual({ ok: false, erreur: "Technicien introuvable dans cette concession." });
    expect(etat.ecrits).toEqual([]);
  });

  it("permet de revenir à la couleur automatique", async () => {
    expect(await appeler({ technicienId: TECH, couleur: null })).toEqual({ ok: true });
    expect(etat.ecrits[0]?.valeurs).toEqual({ list_color: null });
  });
});
