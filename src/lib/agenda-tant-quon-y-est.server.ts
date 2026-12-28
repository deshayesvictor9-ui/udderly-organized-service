// Côté serveur : lecture des fermes, robots et rappels ouverts d'UNE concession, puis écriture dans l'agenda externe.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { periodeSynchro, synchroniserAgenda, type AgendaExterne, type BilanSynchro, type DonneesConcession } from "./agenda-tant-quon-y-est";
import { jourParis } from "./relais-regles";
import { estSupprime } from "./traite";

export type ResultatSynchro = ({ etat: "ok" } & BilanSynchro) | { etat: "non-connecte" } | { etat: "refuse" } | { etat: "erreur" };

/**
 * Point de branchement de l'agenda externe (Google Calendar, Outlook, Alobees…) de la concession.
 * Aucun n'est relié aujourd'hui : rendre ici un `AgendaExterne` avec les vrais accès du compte, lus dans cette
 * fonction, puis passer `AGENDA_EXTERNE_BRANCHE` à `true`.
 */
export function agendaExterne(_concessionId: string): AgendaExterne | null {
  return null;
}

type Reponse = { data: unknown[] | null; error: { message: string } | null };

async function toutLire<T>(page: (de: number, a: number) => PromiseLike<Reponse>): Promise<T[]> {
  const lignes: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await page(de, de + 999);
    if (error) throw new Error(error.message);
    lignes.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) return lignes;
  }
}

export async function donneesDeLaConcession(concessionId: string): Promise<DonneesConcession> {
  const [fermes, equipements, rappels] = await Promise.all([
    toutLire<{ id: string; name: string }>((de, a) => supabaseAdmin.from("fermes").select("id, name").eq("concession_id", concessionId).order("id").range(de, a)),
    toutLire<{ id: string; ferme_id: string; name: string }>((de, a) => supabaseAdmin.from("equipements").select("id, ferme_id, name").eq("concession_id", concessionId).order("name").order("id").range(de, a)),
    toutLire<{ id: string; equipement_id: string; description: string; created_by_name: string; created_at: string }>((de, a) =>
      supabaseAdmin.from("equipment_followups").select("id, equipement_id, description, created_by_name, created_at").eq("concession_id", concessionId).eq("is_done", false).order("created_at").order("id").range(de, a),
    ),
  ]);
  return {
    concessionId,
    fermes: fermes.map((f) => ({ id: f.id, nom: f.name, concessionId })),
    equipements: equipements.filter((e) => !estSupprime({ nom: e.name })).map((e) => ({ id: e.id, fermeId: e.ferme_id, nom: e.name, concessionId })),
    rappels: rappels.map((r) => ({ id: r.id, equipementId: r.equipement_id, description: r.description, auteur: r.created_by_name, date: r.created_at.slice(0, 10), concessionId })),
  };
}

export async function synchroniserTantQuOnYEst(concessionId: string): Promise<ResultatSynchro> {
  const agenda = agendaExterne(concessionId);
  if (!agenda) return { etat: "non-connecte" };
  return { etat: "ok", ...(await synchroniserAgenda(agenda, await donneesDeLaConcession(concessionId), periodeSynchro(jourParis()))) };
}
