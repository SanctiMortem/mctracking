/**
 * Polite fetch for the rules data scripts.
 *
 * Scryfall asks for a descriptive User-Agent, an Accept header and 50–100 ms
 * between API calls (scryfall.com/docs/api). Bulk files come from
 * data.scryfall.io and aren't rate-limited, but are big: download them once,
 * never per card. Wizards' media server gets the same User-Agent.
 */

// Same identity the app uses in services/scryfall.ts.
export const USER_AGENT = 'MTGSliverTracker/1.0 (+mailto:support@aboutagency.com)';

const API_GAP_MS = 120;
let lastApiCall = 0;

export async function politeFetch(url: string, accept = 'application/json'): Promise<Response> {
  if (url.startsWith('https://api.scryfall.com')) {
    const wait = lastApiCall + API_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastApiCall = Date.now();
  }
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

export async function fetchJson<T>(url: string): Promise<T> {
  return (await politeFetch(url)).json() as Promise<T>;
}
