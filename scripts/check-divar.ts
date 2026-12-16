/**
 * pnpm check:divar [<token> …]
 *
 * Drift check against live Divar (spec §4.7). Fetches 2–3 Listings through the
 * same detail fetcher the service worker uses, runs parseListing on each, and
 * exits non-zero when any parses Broken (or none could be checked). Without
 * tokens it takes the first rental Listings from a live `postlist/w/search`
 * call for Tehran. Opt-in: never run by the pre-commit hook.
 */
import { createDetailFetcher, type DetailFetchResult } from '../src/divar/fetchQueue';

const SEARCH_API = 'https://api.divar.ir/v8/postlist/w/search';
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const CHECK_COUNT = 3;

/** Listing tokens from a `postlist/w/search` response, in order, without repeats. */
export function tokensFromSearch(body: unknown): string[] {
  const widgets = (body as { list_widgets?: unknown[] } | null)?.list_widgets;
  const tokens: string[] = [];
  for (const w of Array.isArray(widgets) ? widgets : []) {
    const token = (w as { data?: { action?: { payload?: { token?: unknown } } } })?.data?.action?.payload?.token;
    if (typeof token === 'string' && !tokens.includes(token)) tokens.push(token);
  }
  return tokens;
}

async function searchTokens(): Promise<string[]> {
  const res = await fetch(SEARCH_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      city_ids: ['1'],
      search_data: { form_data: { data: { category: { str: { value: 'apartment-rent' } } } } },
    }),
  });
  if (!res.ok) throw new Error(`postlist/w/search: HTTP ${res.status}`);
  const tokens = tokensFromSearch(await res.json());
  if (!tokens.length) throw new Error('postlist/w/search: no Listing tokens in the response (its shape may have changed)');
  return tokens;
}

function describe(r: DetailFetchResult): string {
  switch (r.status) {
    case 'ok': {
      const p = r.listing.price;
      return `ok  deposit=${p.deposit} rent=${p.rent}${p.convertible ? ' convertible' : ''}${p.sentinel ? ` sentinel=${p.sentinel.kind}` : ''}`;
    }
    case 'broken':
      return `BROKEN  ${r.reason}`;
    case 'failed':
      return `failed  ${r.reason}`;
    case 'gone':
      return 'gone';
    case 'not-rental':
      return `not-rental  ${r.category}`;
  }
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const candidates = args.length ? args : await searchTokens();
  const fetcher = createDetailFetcher({
    concurrency: 1,
    fetch: (input, init) => fetch(input, { ...init, headers: { ...init?.headers, 'User-Agent': UA } }),
    onPauseChange: (until) => until && console.log(`rate-limited, waiting until ${new Date(until).toISOString()}`),
  });

  let checked = 0;
  let broken = 0;
  for (const token of candidates) {
    if (!args.length && checked >= CHECK_COUNT) break;
    const r = await fetcher.fetchListing(token);
    console.log(`${token}  ${describe(r)}`);
    if (r.status === 'ok') checked++;
    if (r.status === 'broken') {
      checked++;
      broken++;
    }
  }
  if (broken) {
    console.error(`check:divar: ${broken} of ${checked} Listings parse Broken: Divar has changed.`);
    return 1;
  }
  if (!checked) {
    console.error('check:divar: no Listing could be checked.');
    return 1;
  }
  console.log(`check:divar: ${checked} Listings parse cleanly.`);
  return 0;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`check:divar: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    },
  );
}
