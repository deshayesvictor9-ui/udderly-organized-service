// Aides partagées entre les modules de traite/, volontairement absentes de la façade « @/lib/traite ».

import type { Intervention } from "./commun";

export type Robots = Pick<Intervention, "equipementId"> & { equipementIds?: readonly string[] | undefined };

export type Precision = { autreLibelle?: string | undefined };

export const joursEntre = (avant: string, apres: string) => Math.round((Date.parse(`${apres}T00:00:00Z`) - Date.parse(`${avant}T00:00:00Z`)) / 86_400_000);
