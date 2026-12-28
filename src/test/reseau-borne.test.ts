import { afterEach, describe, expect, it, vi } from 'vitest';
import { bornerAttente, bornerFetch } from '@/lib/reseau-borne';
afterEach(() => vi.useRealTimers());
describe('délais réseau', () => {
  it('interrompt en 10 secondes un appel sans réponse', async () => {
    vi.useFakeTimers(); let signal: AbortSignal | null | undefined;
    const f = bornerFetch((async (_input, init) => { signal = init?.signal; return new Promise<Response>(()=>{}); }) as typeof fetch);
    const p = f('https://exemple.test'); const assertion = expect(p).rejects.toThrow(/Délai/);
    await vi.advanceTimersByTimeAsync(10000); await assertion; expect(signal?.aborted).toBe(true);
  });
  it('une session sans réponse ne bloque pas indéfiniment', async () => {
    vi.useFakeTimers(); const p=bornerAttente(new Promise(()=>{})); const assertion=expect(p).rejects.toThrow(/Délai/);
    await vi.advanceTimersByTimeAsync(10000); await assertion;
  });
  it('préserve l’annulation de l’appelant', async () => {
    const controller=new AbortController(); controller.abort(); let signal: AbortSignal | null | undefined;
    await bornerFetch((async (_input, init)=>{signal=init?.signal;return new Response('ok');}) as typeof fetch)('https://exemple.test',{signal:controller.signal});
    expect(signal?.aborted).toBe(true);
  });
});
