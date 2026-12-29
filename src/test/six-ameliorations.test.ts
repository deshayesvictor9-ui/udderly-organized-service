// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => { const q: Record<string, unknown> = {}; q["middleware"] = () => q; q["inputValidator"] = () => q; q["handler"] = (h: unknown) => h; return q; } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: admin.from, rpc: vi.fn() } }));
const gemini = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dictee.server", () => ({ analyserAvecGemini: gemini }));
const brevo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rapport-mail.server", () => ({ envoyerParBrevo: brevo }));

import { analyserAudioIntervention } from "@/lib/dictee.functions";
import { envoyerRapportMail } from "@/lib/rapport-mail.functions";
import { repondre } from "@/lib/assistant.server";
import { DEMANDE_EN_ATTENTE, refusConcession } from "@/lib/acces-concession.server";
import { creerConseil, reglerDroitConseil } from "@/lib/conseil.server";
import { ajouterMembre } from "@/lib/equipe.functions";
import { voter } from "@/lib/avis-ia.server";
import { restaurer } from "@/lib/suppressions.server";
import { alerteRelais, renvoiDepuis } from "@/lib/relais-regles";
import { resumeDiagnostic, referencesMentionnees } from "@/lib/assistant-regles";
import { conseilsParFerme, droitsConseil, horsConseil, interventionsDuRobot, posePrecedente, voitSecretariat, type Intervention } from "@/lib/traite";

/** Requête Supabase simulée : chaque filtre rend la même chaîne, la réponse arrive à l'attente. */
function requete(reponse: unknown, appels: { table: string; action: string; valeur?: unknown }[] = [], table = "") {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "lte", "order", "limit", "range"]) q[m] = () => q;
  for (const m of ["insert", "update", "upsert", "delete"])
    q[m] = (valeur: unknown) => {
      appels.push({ table, action: m, valeur });
      return q;
    };
  q["maybeSingle"] = () => Promise.resolve(reponse);
  q["single"] = () => Promise.resolve(reponse);
  q["then"] = (ok: (v: unknown) => unknown) => Promise.resolve(reponse).then(ok);
  return q;
}
const acces = (plus: Record<string, unknown> = {}) => ({ concession_id: "c", concession_effective_id: "c", nom_complet: "Dorian", role: "tech", concession_active: true, ...plus });
function client(tables: Record<string, unknown[]>, rpcs: Record<string, unknown> = {}, appels: { table: string; action: string; valeur?: unknown }[] = []) {
  return {
    rpc: vi.fn(async (nom: string) => ({ data: nom in rpcs ? rpcs[nom] : null, error: null })),
    from: vi.fn((table: string) => {
      const file = tables[table] ?? [];
      return requete(file.length > 1 ? file.shift() : (file[0] ?? { data: null, error: null }), appels, table);
    }),
  } as never;
}

describe("concession « en attente » : aucun service payant", () => {
  const enAttente = () => client({}, { etat_acces: acces({ concession_statut: "en_attente", concession_effective_id: null }) });

  it("refuse, et laisse passer une concession acceptée", async () => {
    expect(await refusConcession(enAttente())).toBe(DEMANDE_EN_ATTENTE);
    expect(await refusConcession(client({}, { etat_acces: acces({ concession_statut: "active" }) }))).toBeNull();
  });

  it("n'appelle ni la dictée vocale, ni Gemini, ni Brevo", async () => {
    const dictee = analyserAudioIntervention as unknown as (x: unknown) => Promise<unknown>;
    expect(await dictee({ data: { audio: "AAAA", mimeType: "audio/webm" }, context: { supabase: enAttente() } })).toEqual({ ok: false, erreur: DEMANDE_EN_ATTENTE });
    expect(gemini).not.toHaveBeenCalled();

    const moteur = vi.fn();
    expect(await repondre(enAttente(), "u", { question: "Panne laser" } as never, "cle", moteur as never)).toMatchObject({ ok: false, erreur: DEMANDE_EN_ATTENTE });
    expect(moteur).not.toHaveBeenCalled();

    const envoi = envoyerRapportMail as unknown as (x: unknown) => Promise<unknown>;
    expect(await envoi({ data: { interventionId: "i" }, context: { supabase: enAttente(), userId: "u" } })).toMatchObject({ ok: false, erreur: DEMANDE_EN_ATTENTE });
    expect(brevo).not.toHaveBeenCalled();
  });
});

describe("restauration d'un robot supprimé", () => {
  const robot = { data: { id: "r", concession_id: "c", ferme_id: "f", name: "Robot 1 (supprimé)" }, error: null };

  it("un admin retrouve le nom d'origine, ou « (restauré) » si le nom a été repris", async () => {
    for (const [voisins, nom] of [[[{ name: "Robot 2" }], "Robot 1"], [[{ name: "Robot 1" }], "Robot 1 (restauré)"]] as const) {
      const appels: { table: string; action: string; valeur?: unknown }[] = [];
      admin.from.mockImplementation((t: string) => requete({ data: [{ id: "r" }], error: null }, appels, t));
      const r = await restaurer(client({ equipements: [robot, { data: voisins, error: null }] }, { has_role: true, is_super_admin: false, etat_acces: acces() }), "u", "r");
      expect(r).toMatchObject({ ok: true, nom });
      expect(appels).toEqual([{ table: "equipements", action: "update", valeur: { name: nom } }]);
    }
  });

  it("un technicien ne restaure rien", async () => {
    admin.from.mockReset();
    const r = await restaurer(client({ equipements: [robot] }, { has_role: false, is_super_admin: false, etat_acces: acces() }), "u", "r");
    expect(r.ok).toBe(false);
    expect(admin.from).not.toHaveBeenCalled();
  });
});

describe("pièce déjà posée sur le robot depuis moins de 12 mois", () => {
  const historique = [{ id: "a", date: "2026-01-10", equipementId: "r1", pieces: [{ reference: "9 876", designation: "Vanne", quantite: 1 }] }] as never;

  it("signale la date de la pose précédente, pour ce robot seulement et pendant 12 mois", () => {
    expect(posePrecedente(historique, "9876", "r1", "2026-12-29")).toBe("2026-01-10");
    expect(posePrecedente(historique, "9876", "r2", "2026-12-29")).toBeNull();
    expect(posePrecedente(historique, "9876", "r1", "2027-02-01")).toBeNull();
  });
});

describe("vote sur une réponse de l'IA", () => {
  const message = { data: { id: "m", role: "reponse", contenu: "Vérifier la vanne", conversation_id: "k", concession_id: "c", created_at: "2026-12-29T10:00:00Z" }, error: null };
  const question = { data: { contenu: "Fuite ?" }, error: null };

  it("enregistre le pouce bas et son commentaire, et efface le commentaire d'un pouce haut", async () => {
    for (const [vote, commentaire] of [[-1, "Faux"], [1, null]] as const) {
      const appels: { table: string; action: string; valeur?: unknown }[] = [];
      const serveur = client({ ia_votes: [{ data: null, error: null }] }, {}, appels);
      const r = await voter(client({ ia_messages: [message, question] }, { current_concession_id: "c", etat_acces: acces() }), serveur, "u", { messageId: "m", vote, commentaire: " Faux " });
      expect(r).toEqual({ ok: true });
      expect(appels[0]?.valeur).toMatchObject({ message_id: "m", user_id: "u", concession_id: "c", vote, commentaire, question: "Fuite ?" });
    }
  });

  it("refuse la réponse d'un autre compte", async () => {
    const appels: { table: string; action: string }[] = [];
    const r = await voter(client({ ia_messages: [{ data: null, error: null }] }, { current_concession_id: "c", etat_acces: acces() }), client({}, {}, appels), "u", { messageId: "m", vote: 1, commentaire: "" });
    expect(r.ok).toBe(false);
    expect(appels).toEqual([]);
  });

  it("pré-remplit un rapport avec le diagnostic sans les sources, et les références citées", () => {
    const reponse = "## Pistes\n**Contrôler** la vanne 9123456 [D1].\n## Sources\nManuel 7654321";
    expect(resumeDiagnostic(reponse)).toContain("Contrôler la vanne 9123456");
    expect(resumeDiagnostic(reponse)).not.toContain("Manuel");
    expect(referencesMentionnees("Remplacer la référence 9123456.").map((p) => p.reference)).toEqual(["9123456"]);
  });
});

const rapport = (plus: Partial<Intervention>): Intervention =>
  ({ id: "i", equipementId: "r1", equipementIds: ["r1"], fermeId: "f", date: "2026-12-29", type: "depannage", technicien: "Dorian", dureeMinutes: 60, probleme: "Réglage", travaux: "", remarques: "", pieces: [], photos: [], saisiErp: false, ...plus }) as never;

describe("rôle « Conseiller en performance »", () => {
  it("droits par défaut : case et onglet au conseiller, onglet seul au secrétariat, rien au technicien ; le Super-Admin peut tout changer", () => {
    expect(droitsConseil({ role: "conseiller_performance", superAdmin: false })).toEqual({ onglet: true, creer: true });
    expect(droitsConseil({ role: "secretaire", superAdmin: false })).toEqual({ onglet: true, creer: false });
    expect(droitsConseil({ role: "tech", superAdmin: false })).toEqual({ onglet: false, creer: false });
    expect(droitsConseil({ role: "secretaire", superAdmin: false, onglet: false })).toEqual({ onglet: false, creer: false });
    expect(droitsConseil({ role: "tech", superAdmin: false, creer: true })).toEqual({ onglet: false, creer: true });
    expect(voitSecretariat({ role: "conseiller_performance", superAdmin: false } as never)).toBe(false);
  });

  it("un conseil reste dans l'historique du robot pour tous, classé par ferme, mais hors de la file Secrétariat / Codial", () => {
    const tous = [rapport({ id: "d" }), rapport({ id: "k", type: "conseil_performance" })];
    expect(interventionsDuRobot(tous, "r1").map((i) => i.id)).toEqual(["d", "k"]);
    expect(horsConseil(tous).map((i) => i.id)).toEqual(["d"]);
    const groupes = conseilsParFerme(tous, [{ id: "r1", nom: "VMS 1", fermeId: "f" }] as never, [{ id: "f", nom: "GAEC", commune: "Vire" }] as never, { ferme: "", robot: "", q: "", du: "", au: "" });
    expect(groupes.map((g) => [g.fermeNom, g.conseils.map((i) => i.id)])).toEqual([["GAEC", ["k"]]]);
  });

  it("l'enregistrer n'écrit que la fiche, hors Codial : aucune échéance préventive, Optitraite, pièce ou astreinte", async () => {
    const appels: { table: string; action: string; valeur?: unknown }[] = [];
    admin.from.mockReset();
    const supabase = client(
      {
        profiles: [{ data: { acces_onglet_conseil: null, peut_creer_conseil: null }, error: null }],
        user_roles: [{ data: { role: "conseiller_performance" }, error: null }],
        interventions: [{ data: null, error: null }, { data: { id: "n" }, error: null }],
        fermes: [{ data: { id: "f" }, error: null }],
        equipements: [{ data: [{ id: "r1", ferme_id: "f" }], error: null }],
      },
      { current_concession_id: "c", etat_acces: acces({ role: "conseiller_performance" }), is_super_admin: false },
      appels,
    );
    const r = await creerConseil(supabase, "u", { demande: "d", fermeId: "f", equipementIds: ["r1"], autre: false, autreLibelle: "", date: "2026-12-29", dureeMinutes: 45, conseils: "Revoir le programme de traite", technicien: "Dorian", photos: [] });
    expect(r).toEqual({ ok: true, id: "n" });
    expect(appels.map((a) => `${a.table}:${a.action}`)).toEqual(["interventions:insert"]);
    expect(appels[0]?.valeur).toMatchObject({ type: "conseil_performance", processed_erp: true, is_on_call: false });
    expect(admin.from).not.toHaveBeenCalled();
  });

  it("un compte non autorisé ne crée pas de conseil", async () => {
    const appels: { table: string; action: string }[] = [];
    const supabase = client({ profiles: [{ data: { acces_onglet_conseil: null, peut_creer_conseil: null }, error: null }], user_roles: [{ data: { role: "tech" }, error: null }] }, { current_concession_id: "c", etat_acces: acces(), is_super_admin: false }, appels);
    const r = await creerConseil(supabase, "u", { demande: "d", fermeId: "f", equipementIds: [], autre: true, autreLibelle: "", date: "2026-12-29", dureeMinutes: null, conseils: "x", technicien: "T", photos: [] });
    expect(r.ok).toBe(false);
    expect(appels).toEqual([]);
  });

  it("un admin de concession ne peut pas donner le rôle qui ouvre le Conseil de performance", async () => {
    admin.from.mockReset();
    const ajouter = ajouterMembre as unknown as (x: unknown) => Promise<{ ok: boolean; erreur?: string }>;
    const supabase = client({}, { has_role: true, is_super_admin: false, current_concession_id: "c" });
    const r = await ajouter({ data: { nomComplet: "Dorian", email: "d@example.com", motDePasse: "secret1", role: "conseiller_performance" }, context: { supabase, userId: "u" } });
    expect(r).toMatchObject({ ok: false, erreur: expect.stringContaining("Super-Admin") });
    expect(admin.from).not.toHaveBeenCalled();
  });

  it("seul le Super-Admin active ou désactive l'onglet et la case", async () => {
    const appels: { table: string; action: string; valeur?: unknown }[] = [];
    const serveur = () => client({ user_roles: [{ data: { role: "secretaire" }, error: null }], profiles: [{ data: [{ id: "m" }], error: null }] }, {}, appels);
    expect((await reglerDroitConseil(client({}, { is_super_admin: false }), serveur(), { membreId: "m", droit: "onglet", actif: false })).ok).toBe(false);
    expect(appels).toEqual([]);
    expect(await reglerDroitConseil(client({}, { is_super_admin: true }), serveur(), { membreId: "m", droit: "onglet", actif: false })).toEqual({ ok: true });
    expect(appels[0]).toMatchObject({ table: "profiles", action: "update", valeur: { acces_onglet_conseil: false } });
  });
});

describe("supervision du relais d'astreinte", () => {
  const base = { configure: true, releve: "08:00", delaiMin: 60, attendu: { nom: "Pierre", telephone: "0611111111" }, confirme: "0622222222", confirmeLe: "2026-12-29T07:00:00Z", dernierContact: "2026-12-29T07:00:00Z" };
  // 29 décembre : Paris = UTC + 1.
  const a = (utc: string, plus = {}) => alerteRelais({ ...base, ...plus }, new Date(`2026-12-29T${utc}:00Z`))?.type ?? null;

  it("alerte quand le bon numéro n'est pas confirmé après le délai, ou quand le téléphone se tait plus de 3 h", () => {
    expect(a("07:30")).toBeNull();
    expect(a("08:05")).toBe("non-confirme");
    expect(a("08:05", { confirme: "+33 6 11 11 11 11" })).toBeNull();
    expect(a("10:30", { confirme: "0611111111" })).toBe("silencieux");
    expect(a("10:30", { configure: false })).toBeNull();
  });

  it("la confirmation d'hier ne vaut pas pour aujourd'hui, même si le téléphone continue de lire le numéro", () => {
    const hier = { confirme: "0611111111", confirmeLe: "2026-12-28T09:00:00Z", dernierContact: "2026-12-29T08:00:00Z" };
    expect(a("07:30", hier)).toBeNull();
    expect(a("08:05", hier)).toBe("non-confirme");
  });

  it("dit depuis quand les appels vont au numéro actuel", () => {
    const l = (recuLe: string, telephone: string) => ({ recuLe, origine: "confirmation", statut: 200, telephone });
    expect(renvoiDepuis([l("3", "0611111111"), l("2", "06 11 11 11 11"), l("1", "0622222222")], "0611111111")).toBe("2");
  });
});
