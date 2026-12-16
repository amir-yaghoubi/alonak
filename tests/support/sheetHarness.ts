/**
 * Extension ↔ script contract harness (spec §11): the real sheet client, through a
 * fake transport, into the real script core over an in-memory sheet.
 *
 *   const h = createSheetHarness({ main: [[...headers], [...row]] });
 *   await h.client.call(h.connection, 'list', {});
 *   h.fail('network');            // the next call rejects like fetch offline
 *   h.env.schemaVersion = '2.0';  // the pasted script is a newer major
 *   h.store.main / h.store.meta   // the sheet after the calls
 *   h.requests                    // every request body the client sent
 */
import { handleRequest, type Cell, type CoreEnv } from '@/apps-script/core';
import { createMemoryStore } from '@/apps-script/memoryStore';
import { createSheetClient, type SheetConnection, type Transport } from '@/src/sheet/client';
import type { RequestBody } from '@/src/shared/sheetSchema';

export const EXEC_URL = 'https://script.google.com/macros/s/AKfycbTEST_deployment-id/exec';
export const HARNESS_SECRET = '0123456789abcdef0123456789abcdef';

/** One injected failure for the next call. */
export type Fault =
  | 'network'
  /** A Google sign-in page with HTTP 200: deployment not set to Anyone. */
  | 'login-html'
  | { status: number; text?: string };

const LOGIN_HTML = '<!DOCTYPE html><html><head><title>Sign in - Google Accounts</title></head><body></body></html>';

export function createSheetHarness(
  init: { main?: Cell[][]; meta?: Cell[][] | null; title?: string; secret?: string; now?: () => Date } = {},
) {
  const store = createMemoryStore({ main: init.main, meta: init.meta, title: init.title ?? 'پیگیری خانه' });
  const env: CoreEnv = { store, secret: init.secret ?? HARNESS_SECRET, now: init.now ?? (() => new Date()) };
  const faults: Fault[] = [];
  const requests: RequestBody[] = [];

  const transport: Transport = async (url, body) => {
    requests.push(JSON.parse(body) as RequestBody);
    const fault = faults.shift();
    if (fault === 'network') throw new TypeError('Failed to fetch');
    if (fault === 'login-html') return { status: 200, contentType: 'text/html; charset=utf-8', text: LOGIN_HTML };
    if (fault) return { status: fault.status, contentType: 'text/html', text: fault.text ?? 'error' };
    if (url !== EXEC_URL) return { status: 404, contentType: 'text/html', text: '<html>Not Found</html>' };
    return { status: 200, contentType: 'application/json; charset=utf-8', text: JSON.stringify(handleRequest(body, env)) };
  };

  const connection: SheetConnection = { url: EXEC_URL, secret: env.secret! };
  return {
    store,
    env,
    transport,
    connection,
    client: createSheetClient(transport),
    requests,
    /** Queue failures for the next calls, in order. */
    fail: (...f: Fault[]) => void faults.push(...f),
  };
}

export type SheetHarness = ReturnType<typeof createSheetHarness>;
