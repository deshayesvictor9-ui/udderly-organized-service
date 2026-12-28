import { bornerFetch } from './reseau-borne';
let installe = false;
/** Only Supabase transport is bounded; Gemini, PDF downloads and other providers retain their own deadlines. */
export function installerDelaiSupabase() {
  if (installe) return;
  const url = process.env['SUPABASE_URL'];
  if (!url) return;
  const hote = new URL(url).hostname;
  const original = globalThis.fetch.bind(globalThis);
  const borne = bornerFetch(original);
  globalThis.fetch = (input, init) => {
    const destination = input instanceof Request ? input.url : String(input);
    return new URL(destination).hostname === hote ? borne(input, init) : original(input, init);
  };
  installe = true;
}
