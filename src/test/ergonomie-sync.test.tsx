import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Base de données en mémoire : juste ce que la messagerie et la note entre techniciens demandent. */
const base = vi.hoisted(() => {
  type Ligne = Record<string, unknown>;
  const tables: Record<string, Ligne[]> = {};
  function from(nom: string) {
    const filtres: ((l: Ligne) => boolean)[] = [];
    let maj: Ligne | null = null;
    let tri: { colonne: string; croissant: boolean } | null = null;
    let limite = Infinity;
    let compter = false;
    const resoudre = () => {
      let lignes = (tables[nom] ?? []).filter((l) => filtres.every((f) => f(l)));
      if (maj) lignes.forEach((l) => Object.assign(l, maj));
      const { colonne, croissant } = tri ?? { colonne: "", croissant: true };
      if (colonne) lignes = [...lignes].sort((a, b) => String(a[colonne]).localeCompare(String(b[colonne])) * (croissant ? 1 : -1));
      return { data: compter ? null : lignes.slice(0, limite).map((l) => ({ ...l })), count: lignes.length, error: null };
    };
    const q = {
      select: (_colonnes?: string, options?: { head?: boolean }) => { compter = options?.head === true; return q; },
      update: (valeurs: Ligne) => { maj = valeurs; return q; },
      eq: (c: string, v: unknown) => { filtres.push((l) => l[c] === v); return q; },
      neq: (c: string, v: unknown) => { filtres.push((l) => l[c] !== v); return q; },
      gt: (c: string, v: string) => { filtres.push((l) => String(l[c]) > v); return q; },
      is: (c: string, v: unknown) => { filtres.push((l) => (l[c] ?? null) === v); return q; },
      in: (c: string, v: unknown[]) => { filtres.push((l) => v.includes(l[c])); return q; },
      order: (colonne: string, o?: { ascending?: boolean }) => { tri ??= { colonne, croissant: o?.ascending !== false }; return q; },
      limit: (n: number) => { limite = n; return q; },
      single: async () => ({ data: resoudre().data?.[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: resoudre().data?.[0] ?? null, error: null }),
      then: (suite: (r: ReturnType<typeof resoudre>) => unknown) => Promise.resolve(resoudre()).then(suite),
    };
    return q;
  }
  const auth = { signOut: vi.fn(), _removeSession: vi.fn(), getSession: async () => ({ data: { session: null } }), storageKey: "session-test", storage: { getItem: (k: string) => window.localStorage.getItem(k), removeItem: (k: string) => window.localStorage.removeItem(k) } };
  // Fonction SQL de la liste de discussion pas encore installée : la messagerie lit fil par fil.
  const rpc = async () => ({ data: null, error: { code: "PGRST202", message: "introuvable" } });
  return { tables, client: { from, rpc, auth, rest: {}, channel: vi.fn(), removeChannel: vi.fn() } };
});
const faire = vi.hoisted(() => ({ charger: vi.fn(), prendre: vi.fn() }));
const notes = vi.hoisted(() => ({ enregistrer: vi.fn() }));
const dictee = vi.hoisted(() => ({ demarrer: vi.fn(), analyser: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({ supabase: base.client }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: base.client }));
vi.mock("@tanstack/react-start", async (original) => ({ ...(await original<object>()), useServerFn: (f: unknown) => f }));
vi.mock("@/lib/a-faire.functions", () => ({ chargerAFaire: faire.charger, prendreAFaire: faire.prendre, ajouterAFaire: vi.fn(), modifierAFaire: vi.fn(), cocherAFaire: vi.fn(), supprimerAFaire: vi.fn(), effacerCocheesAFaire: vi.fn(), choisirCouleurListe: vi.fn(), lierFermeAFaire: vi.fn() }));
vi.mock("@/lib/store", () => ({ useStore: () => ({ profil: { id: "moi", nomComplet: "Victor Deshayes", concessionId: "c1" }, enregistrerNote: notes.enregistrer }) }));
vi.mock("@/lib/dictee.functions", () => ({ analyserAudioIntervention: vi.fn() }));
vi.mock("@/lib/dictee", async (original) => ({ ...(await original<object>()), demarrerEnregistrement: dictee.demarrer, analyserDictee: dictee.analyser }));

import { DicteeVocale } from "@/components/dictee-vocale";
import { NotesTechs } from "@/components/notes-techs";
import { ChampDateBorne } from "@/components/stats/champ-date";
import { useAFaire } from "@/lib/a-faire";
import { chargerSalons } from "@/lib/chat.server";
import { ErreurDictee, MESSAGE_CONNEXION } from "@/lib/dictee";
import { enregistrerNote } from "@/lib/donnees";
import { fermerSessionLocale } from "@/lib/session-locale";
import { bornesPeriode, classementFermes, dateSaisieValide, debutsParFerme, moisDeLaPeriode, moyennesParc, selectionner } from "@/lib/stats";
import { fusionDictee, NoteModifiee, type AvantDictee, type ChampsDictes } from "@/lib/traite";

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  for (const nom of Object.keys(base.tables)) delete base.tables[nom];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dictes = (p: Partial<ChampsDictes>): ChampsDictes => ({ type: "depannage", sansType: true, heures: "", minutes: "", probleme: "", travaux: "", remarques: "", pieces: [], heureDebut: "", heureFin: "", ...p }) as ChampsDictes;

describe("Dictée vocale", () => {
  it("ajoute le texte et les nouvelles pièces sans écraser la saisie", () => {
    const filtre = { reference: "AB 12", designation: "Filtre", quantite: 2, aRecommander: false };
    const avant: AvantDictee = { type: "depannage", heures: "", minutes: "", probleme: "Fuite notée.", remarques: "", pieces: [filtre], heureDebut: "", heureFin: "" };
    const joint = { reference: "CD34", designation: "Joint", quantite: 1, aRecommander: false };
    const { champs } = fusionDictee(avant, dictes({ probleme: "Pulsateur changé.", pieces: [{ ...filtre, reference: "ab12", quantite: 1 }, joint] }));
    expect(champs.probleme).toBe("Fuite notée.\nPulsateur changé.");
    expect(champs.pieces).toEqual([filtre, joint]);
  });

  it("garde l'audio après une coupure et le renvoie avec « Réessayer la transcription »", async () => {
    const audio = new Blob(["audio"]);
    dictee.demarrer.mockResolvedValue({ arreter: vi.fn().mockResolvedValue(audio), annuler: vi.fn() });
    dictee.analyser.mockRejectedValueOnce(new ErreurDictee(MESSAGE_CONNEXION)).mockResolvedValueOnce(dictes({ probleme: "Détartrage." }));
    const onChamps = vi.fn();
    render(<DicteeVocale onChamps={onChamps} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Dicter le rapport" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Arrêter et analyser" })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "Réessayer la transcription" })); });
    expect(dictee.analyser.mock.calls.map((c) => c[0])).toEqual([audio, audio]);
    expect(onChamps).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Réessayer la transcription" })).not.toBeInTheDocument();
  });
});

describe("Statistiques", () => {
  it("ne calcule rien sur une année incomplète (inférieure à 2000)", () => {
    expect(dateSaisieValide("0002-03-01")).toBe(false);
    expect(dateSaisieValide("1999-12-31")).toBe(false);
    expect(dateSaisieValide("2026-03-01")).toBe(true);
    const jour = "2026-12-28";
    expect(bornesPeriode("perso", jour, { du: "0002-03-01", au: jour })).toEqual(bornesPeriode("12m", jour));
    expect(moisDeLaPeriode({ debut: "0002-03-01", fin: jour })).toEqual([]);
  });

  it("le champ « Du » n'envoie la date qu'une fois l'année entière", () => {
    const onValide = vi.fn();
    const { container } = render(<ChampDateBorne valeur="2026-01-01" onValide={onValide} />);
    const champ = container.querySelector("input")!;
    for (const saisie of ["0002-03-01", "0020-03-01", "0202-03-01"]) fireEvent.change(champ, { target: { value: saisie } });
    expect(onValide).not.toHaveBeenCalled();
    expect(champ.value).toBe("0202-03-01");
    fireEvent.change(champ, { target: { value: "2025-03-01" } });
    expect(onValide).toHaveBeenCalledWith("2025-03-01");
  });

  it("« Tout l'historique » d'une ferme récente part de sa première intervention", () => {
    const jour = "2026-12-28";
    const equipements = [{ id: "a", fermeId: "ancienne", categorie: "Station de traite" as const }, { id: "r", fermeId: "recente", categorie: "Station de traite" as const }];
    const inter = (id: string, equipementId: string, date: string) => ({ id, equipementId, fermeId: null, date, type: "depannage" as const, techId: "t", travaux: "", autreLibelle: "", clientPresent: null, technicien: "T", dureeMinutes: 600, probleme: "", pieces: [], numeroVisite: null, astreinte: false });
    const liste = [inter("1", "a", "2020-01-10"), inter("2", "r", "2026-10-01"), inter("3", "r", "2026-11-05")];
    const debuts = debutsParFerme(liste, equipements, jour, true);
    expect(bornesPeriode("tout", jour, {}, debuts.get("recente") ?? null)).toEqual({ debut: "2026-10-01", fin: jour });
    const globales = bornesPeriode("tout", jour, {}, "2020-01-10");
    const fermes = [{ id: "ancienne", nom: "A" }, { id: "recente", nom: "R" }];
    const classement = classementFermes(selectionner(liste, equipements, globales, true), fermes, equipements, globales, debuts);
    // 20 h sur 89 jours : la moyenne annuelle n'est pas diluée sur les 7 ans de la concession.
    expect(classement[1]!.heuresRobotAn).toBeCloseTo(20 / (89 / 365.25), 1);
    expect(moyennesParc(classement, globales).heuresRobotAn).toBeCloseTo(30 / ((2545 + 89) / 365.25), 1);
  });
});

describe("Messages non lus", () => {
  it("un message privé non lu reste compté derrière plus de 300 messages d'un autre fil", async () => {
    base.tables["chat_rooms"] = [
      { id: "general", concession_id: "c1", kind: "direct", title: "Chat Général", created_at: "2026-01-01" },
      { id: "prive", concession_id: "c1", kind: "direct", title: null, created_at: "2026-01-01" },
    ];
    base.tables["chat_members"] = [{ room_id: "prive", user_id: "moi" }, { room_id: "prive", user_id: "paul" }];
    base.tables["profiles"] = [{ id: "paul", full_name: "Paul" }];
    const date = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
    base.tables["chat_messages"] = [
      { id: "p", room_id: "prive", sender_id: "paul", body: "Tu peux passer ?", created_at: date(0) },
      ...Array.from({ length: 450 }, (_, n) => ({ id: `g${n}`, room_id: "general", sender_id: "paul", body: "info", created_at: date(n + 1) })),
    ];
    const salons = await chargerSalons({ concessionId: "c1", peutTechniciens: false }, "moi", { general: date(50) });
    expect(salons.find((s) => s.id === "prive")).toMatchObject({ nonLus: 1, dernier: { corps: "Tu peux passer ?" } });
    expect(salons.find((s) => s.id === "general")?.nonLus).toBe(400);
  });
});

describe("Note entre techniciens", () => {
  it("refuse d'écraser la version d'un collègue et la renvoie", async () => {
    base.tables["equipements"] = [{ id: "r1", tech_notes: "Version de Paul" }];
    await expect(enregistrerNote("r1", "Ma version", "Ancienne note")).rejects.toMatchObject({ version: "Version de Paul" });
    expect(base.tables["equipements"]![0]!["tech_notes"]).toBe("Version de Paul");
    await enregistrerNote("r1", "Version réunie", "Version de Paul");
    expect(base.tables["equipements"]![0]!["tech_notes"]).toBe("Version réunie");
  });

  it("une longue note enregistrée par deux techniciens en même temps n'est écrite qu'une fois", async () => {
    const longue = "é".repeat(2000);
    base.tables["equipements"] = [{ id: "r1", tech_notes: longue }];
    const essais = await Promise.allSettled([enregistrerNote("r1", `${longue} Paul`, longue), enregistrerNote("r1", `${longue} moi`, longue)]);
    expect(essais.map((e) => e.status).sort()).toEqual(["fulfilled", "rejected"]);
    await expect(enregistrerNote("r1", "é".repeat(3000), longue)).rejects.toThrow("note_trop_longue");
  });

  it("affiche les deux textes et n'enregistre la fusion que sur demande", async () => {
    notes.enregistrer.mockRejectedValueOnce(new NoteModifiee("Version de Paul")).mockResolvedValue(undefined);
    render(<NotesTechs equipementId="r1" initial="" userId="moi" />);
    const champ = screen.getByRole("textbox");
    fireEvent.change(champ, { target: { value: "Ma version" } });
    await act(async () => { fireEvent.blur(champ); });
    expect(screen.getByTestId("note-collegue")).toHaveTextContent("Version de Paul");
    expect(champ).toHaveValue("Ma version");
    fireEvent.click(screen.getByRole("button", { name: "Ajouter son texte au mien" }));
    expect(notes.enregistrer).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Enregistrer mon texte" })); });
    expect(notes.enregistrer).toHaveBeenLastCalledWith("r1", "Version de Paul\n\nMa version", "Version de Paul");
  });
});

describe("Je prends", () => {
  it("revient en arrière et explique l'échec quand le réseau est coupé", async () => {
    const ligne = { id: "l1", contenu: "Fuite", fait: false, faitPar: "", faitParId: null, faitLe: null, creePar: "Paul", creeLe: "2026-12-28", prisParId: null, prisPar: "", prisLe: null, fermeId: null };
    faire.charger.mockResolvedValueOnce({ etat: "ok", lignes: [ligne], equipe: [], maCouleur: null, canal: "", ecriture: true }).mockRejectedValue(new TypeError("Failed to fetch"));
    let couper!: () => void;
    faire.prendre.mockImplementation(() => new Promise((_, refus) => { couper = () => refus(new TypeError("Failed to fetch")); }));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useAFaire(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
    await waitFor(() => expect(result.current.lignes).toHaveLength(1));
    let envoi!: Promise<unknown>;
    act(() => { envoi = result.current.prendre(ligne, true).catch((e: Error) => e.message); });
    await waitFor(() => expect(result.current.lignes[0]?.prisParId).toBe("moi"));
    await act(async () => { couper(); });
    expect(await envoi).toMatch(/« Je prends » n'a pas été enregistré/);
    await waitFor(() => expect(result.current.lignes[0]?.prisParId).toBeNull());
  });
});

describe("Déconnexion", () => {
  const session = JSON.stringify({ refresh_token: "jeton-fictif", user: { id: "moi" } });

  it("ne ferme que la session de cet appareil", async () => {
    window.localStorage.setItem("session-test", session);
    base.client.auth.signOut.mockImplementation(async () => { window.localStorage.removeItem("session-test"); return { error: null }; });
    await fermerSessionLocale();
    expect(base.client.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(window.localStorage.getItem("session-test")).toBeNull();
  });

  it("vide la session même hors ligne ou quand le serveur ne répond pas", async () => {
    window.localStorage.setItem("session-test", session);
    base.client.auth.signOut.mockImplementation(() => new Promise(() => {}));
    await fermerSessionLocale(20);
    expect(window.localStorage.getItem("session-test")).toBeNull();

    window.localStorage.setItem("session-test", session);
    base.client.auth.signOut.mockClear();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await fermerSessionLocale(20);
    expect(base.client.auth.signOut).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("session-test")).toBeNull();
  });
});
