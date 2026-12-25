import { describe, expect, it } from "vitest";
import { completerEnvSupabase } from "@/lib/env-supabase";

const publiques = { url: "https://exemple.supabase.co", cle: "cle-publique" };

describe("réglages Supabase du serveur", () => {
  it("complète les valeurs absentes ou vides", () => {
    const env: Record<string, string | undefined> = { SUPABASE_URL: "" };
    completerEnvSupabase(env, publiques);
    expect(env).toEqual({ SUPABASE_URL: publiques.url, SUPABASE_PUBLISHABLE_KEY: publiques.cle });
  });

  it("n'écrase jamais une valeur fournie par l'hébergeur", () => {
    const env = { SUPABASE_URL: "https://hebergeur", SUPABASE_PUBLISHABLE_KEY: "cle-hebergeur" };
    completerEnvSupabase(env, publiques);
    expect(env).toEqual({
      SUPABASE_URL: "https://hebergeur",
      SUPABASE_PUBLISHABLE_KEY: "cle-hebergeur",
    });
  });

  it("n'écrit rien quand aucune valeur publique n'est connue", () => {
    const env = {};
    completerEnvSupabase(env, {});
    expect(env).toEqual({});
  });
});
