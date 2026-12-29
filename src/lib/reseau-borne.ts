/** Bounds transport, including authentication waits, while retaining the caller's cancellation. */
export const DELAI_RESEAU_MS = 10_000;
export function bornerFetch(original: typeof fetch, delai = DELAI_RESEAU_MS): typeof fetch {
  return async (input, init) => {
    const controle = new AbortController();
    const annulation = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = annulation ? AbortSignal.any([annulation, controle.signal]) : controle.signal;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_, reject) => { minuteur = setTimeout(() => { controle.abort(); reject(new DOMException('Délai réseau dépassé', 'TimeoutError')); }, delai); });
    try {
      const lire = async () => {
        const reponse = await original(input, { ...init, signal });
        // La borne couvre également un corps qui arrive après les en-têtes.
        const corps = await reponse.arrayBuffer();
        return new Response([204, 205, 304].includes(reponse.status) ? null : corps, { status: reponse.status, statusText: reponse.statusText, headers: reponse.headers });
      };
      return await Promise.race([lire(), limite]);
    }
    finally { clearTimeout(minuteur); }
  };
}
export async function bornerAttente<T>(promesse: Promise<T>, delai = DELAI_RESEAU_MS): Promise<T> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([promesse, new Promise<never>((_, reject) => { minuteur = setTimeout(() => reject(new Error('Délai réseau dépassé')), delai); })]); }
  finally { clearTimeout(minuteur); }
}

/** Ne borne pas la dictée ni l'assistant : seuls les envois de rapports portent cet en-tête. */
export const fetchRapports: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  return headers.get("x-laits-rapport") === "1" ? bornerFetch(fetch, 15_000)(input, init) : fetch(input, init);
};
