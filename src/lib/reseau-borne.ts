/** Bounds transport inactivity, including authentication waits, while retaining the caller's cancellation. */
export const DELAI_RESEAU_MS = 10_000;
/** Safety ceiling for a response that keeps trickling in. */
export const PLAFOND_RESEAU_MS = 90_000;

/**
 * Coupe si les en-têtes n'arrivent pas sous `delai`, puis seulement après `delai` sans le moindre paquet du corps :
 * un chargement lent mais vivant va jusqu'au bout, dans la limite de `plafond`.
 */
export function bornerFetch(original: typeof fetch, delai = DELAI_RESEAU_MS, plafond = PLAFOND_RESEAU_MS): typeof fetch {
  return async (input, init) => {
    const controle = new AbortController();
    const annulation = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = annulation ? AbortSignal.any([annulation, controle.signal]) : controle.signal;
    let inactivite: ReturnType<typeof setTimeout> | undefined;
    let total: ReturnType<typeof setTimeout> | undefined;
    let couper = () => {};
    const limite = new Promise<never>((_, reject) => { couper = () => { controle.abort(); reject(new DOMException('Délai réseau dépassé', 'TimeoutError')); }; });
    const armer = () => { clearTimeout(inactivite); inactivite = setTimeout(couper, delai); };
    try {
      armer();
      total = setTimeout(couper, plafond);
      const lire = async () => {
        const reponse = await original(input, { ...init, signal });
        armer();
        const morceaux: Uint8Array[] = [];
        let taille = 0;
        const lecteur = reponse.body?.getReader();
        while (lecteur) {
          const { done, value } = await lecteur.read();
          if (done) break;
          // Délai déjà dépassé : on rend la lecture au lieu de relancer un minuteur.
          if (controle.signal.aborted) { void lecteur.cancel().catch(() => undefined); break; }
          armer();
          morceaux.push(value);
          taille += value.byteLength;
        }
        const corps = new Uint8Array(taille);
        let position = 0;
        for (const morceau of morceaux) { corps.set(morceau, position); position += morceau.byteLength; }
        return new Response([204, 205, 304].includes(reponse.status) ? null : corps, { status: reponse.status, statusText: reponse.statusText, headers: reponse.headers });
      };
      return await Promise.race([lire(), limite]);
    }
    finally { clearTimeout(inactivite); clearTimeout(total); }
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
