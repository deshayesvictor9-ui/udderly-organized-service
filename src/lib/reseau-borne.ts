/** Bounds transport, including authentication waits, while retaining the caller's cancellation. */
export const DELAI_RESEAU_MS = 10_000;
export function bornerFetch(original: typeof fetch, delai = DELAI_RESEAU_MS): typeof fetch {
  return async (input, init) => {
    const controle = new AbortController();
    const annulation = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = annulation ? AbortSignal.any([annulation, controle.signal]) : controle.signal;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_, reject) => { minuteur = setTimeout(() => { controle.abort(); reject(new DOMException('Délai réseau dépassé', 'TimeoutError')); }, delai); });
    try { return await Promise.race([original(input, { ...init, signal }), limite]); }
    finally { clearTimeout(minuteur); }
  };
}
export async function bornerAttente<T>(promesse: Promise<T>, delai = DELAI_RESEAU_MS): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promesse, new Promise<never>((_, reject) => { minuteur = setTimeout(() => reject(new Error('Délai réseau dépassé')), delai); })]); }
  finally { clearTimeout(minuteur); }
}
