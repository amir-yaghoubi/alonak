/**
 * The extension's Tracking sheet client (spec §8.1). Transport-agnostic: the
 * service worker uses `fetchTransport()`; tests use the contract harness, whose
 * transport runs the real script core over an in-memory sheet.
 */
import {
  SCHEMA_VERSION,
  sameMajor,
  type ActionName,
  type Envelope,
  type ErrorCode,
  type SheetActions,
} from '@/src/shared/sheetSchema';

/** The stored connection (`sheetConnection`, spec §6). */
export interface SheetConnection {
  /** The web app's `/exec` URL. */
  url: string;
  secret: string;
}

export interface TransportResponse {
  status: number;
  contentType: string | null;
  text: string;
}

/** POST `body` to `url` and return the final response; rejects on a network failure. */
export type Transport = (url: string, body: string) => Promise<TransportResponse>;

/**
 * Why a call failed (spec §8.1 "Error classes").
 * Non-retryable: misconfigured, bad_secret, schema_mismatch, bad_request (a bug on
 * one side; retrying will not help). Retryable: network, HTTP 5xx, quota, internal.
 */
export type SheetError =
  | { kind: 'misconfigured'; detail: string }
  | { kind: 'bad_secret'; detail: string }
  | { kind: 'schema_mismatch'; scriptVersion: string | null; detail: string }
  | { kind: 'bad_request'; detail: string }
  | { kind: 'retryable'; cause: 'network' | 'http' | 'quota' | 'internal'; detail: string };

export type SheetResult<T> = { ok: true; data: T } | { ok: false; error: SheetError };

/** A failure inside the extension itself (a thrown error, a lost message), as a retryable `internal` error. */
export function internalError(err: unknown, context?: string): SheetError {
  return { kind: 'retryable', cause: 'internal', detail: context ? `${context}: ${String(err)}` : String(err) };
}

export function isRetryable(error: SheetError): boolean {
  return error.kind === 'retryable';
}

const CODES: ErrorCode[] = ['bad_secret', 'bad_request', 'schema_mismatch', 'internal'];

function snippet(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** Classify one HTTP response (after redirects) into data or a `SheetError`. */
export function classifyResponse(res: TransportResponse): SheetResult<unknown> {
  if (res.status === 429) return { ok: false, error: { kind: 'retryable', cause: 'quota', detail: 'HTTP 429' } };
  if (res.status >= 500) return { ok: false, error: { kind: 'retryable', cause: 'http', detail: `HTTP ${res.status}` } };

  let body: unknown;
  try {
    body = JSON.parse(res.text);
  } catch {
    return {
      ok: false,
      error: { kind: 'misconfigured', detail: `HTTP ${res.status}, not JSON: ${snippet(res.text)}` },
    };
  }
  const env = body as Partial<Envelope> | null;
  if (env && env.ok === true && 'data' in env) return { ok: true, data: env.data };
  if (env && env.ok === false && env.error && CODES.includes(env.error.code)) {
    const { code, message = '', scriptVersion } = env.error;
    const detail = String(message);
    switch (code) {
      case 'bad_secret':
        return { ok: false, error: { kind: 'bad_secret', detail } };
      case 'schema_mismatch':
        return { ok: false, error: { kind: 'schema_mismatch', scriptVersion: scriptVersion ?? null, detail } };
      case 'bad_request':
        return { ok: false, error: { kind: 'bad_request', detail } };
      case 'internal':
        return { ok: false, error: { kind: 'retryable', cause: 'internal', detail } };
    }
  }
  return { ok: false, error: { kind: 'misconfigured', detail: `HTTP ${res.status}, not an envelope: ${snippet(res.text)}` } };
}

export interface SheetClient {
  call<A extends ActionName>(
    connection: SheetConnection,
    action: A,
    args: SheetActions[A]['args'],
  ): Promise<SheetResult<SheetActions[A]['data']>>;
}

export function createSheetClient(transport: Transport, opts: { schemaVersion?: string } = {}): SheetClient {
  const schemaVersion = opts.schemaVersion ?? SCHEMA_VERSION;
  return {
    async call(connection, action, args) {
      const body = JSON.stringify({ ...args, secret: connection.secret, action, schemaVersion });
      let res: TransportResponse;
      try {
        res = await transport(connection.url, body);
      } catch (err) {
        return { ok: false, error: { kind: 'retryable', cause: 'network', detail: String(err) } };
      }
      const result = classifyResponse(res);
      // Defence in depth: a script that skipped its own check still reports its version.
      if (result.ok && action === 'ping') {
        const v = (result.data as { schemaVersion?: unknown } | null)?.schemaVersion;
        if (!sameMajor(v, schemaVersion)) {
          return {
            ok: false,
            error: {
              kind: 'schema_mismatch',
              scriptVersion: typeof v === 'string' ? v : null,
              detail: `script schema ${String(v)}, extension schema ${schemaVersion}`,
            },
          };
        }
      }
      return result as SheetResult<SheetActions[typeof action]['data']>;
    },
  };
}

/** The real transport: `fetch` POST, JSON as text/plain (no CORS preflight), redirects followed. */
export function fetchTransport(opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): Transport {
  const fetchImpl = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const timeoutMs = opts.timeoutMs ?? 30_000;
  return async (url, body) => {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, contentType: res.headers.get('content-type'), text: await res.text() };
  };
}
