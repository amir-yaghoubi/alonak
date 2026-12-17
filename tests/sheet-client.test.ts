import { describe, expect, it, vi } from 'vitest';
import { classifyResponse, createSheetClient, fetchTransport, isRetryable } from '@/src/sheet/client';
import { HEADERS, SCHEMA_VERSION, SHEET_COLUMNS } from '@/src/shared/sheetSchema';
import { createSheetHarness, EXEC_URL } from './support/sheetHarness';

const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', text: JSON.stringify(body) });

describe('classifyResponse', () => {
  it('passes data through on ok', () => {
    expect(classifyResponse(json({ ok: true, data: { x: 1 } }))).toEqual({ ok: true, data: { x: 1 } });
  });

  it('maps the envelope error codes', () => {
    const err = (code: string, extra = {}) => classifyResponse(json({ ok: false, error: { code, message: 'm', ...extra } }));
    expect(err('bad_secret')).toEqual({ ok: false, error: { kind: 'bad_secret', detail: 'm' } });
    expect(err('schema_mismatch', { scriptVersion: '2.1' })).toEqual({
      ok: false,
      error: { kind: 'schema_mismatch', scriptVersion: '2.1', detail: 'm' },
    });
    expect(err('bad_request')).toEqual({ ok: false, error: { kind: 'bad_request', detail: 'm' } });
    expect(err('internal')).toEqual({ ok: false, error: { kind: 'retryable', cause: 'internal', detail: 'm' } });
  });

  it('calls a non-JSON 200 (a Google login page) misconfigured', () => {
    const r = classifyResponse({ status: 200, contentType: 'text/html', text: '<!DOCTYPE html><html>Sign in</html>' });
    expect(r).toMatchObject({ ok: false, error: { kind: 'misconfigured' } });
  });

  it('calls JSON that is not an envelope misconfigured', () => {
    expect(classifyResponse(json({ hello: 1 }))).toMatchObject({ ok: false, error: { kind: 'misconfigured' } });
    expect(classifyResponse(json({ ok: false, error: { code: 'weird' } }))).toMatchObject({
      ok: false,
      error: { kind: 'misconfigured' },
    });
  });

  it('calls HTTP 5xx and 429 retryable, other 4xx misconfigured', () => {
    expect(classifyResponse({ status: 503, contentType: 'text/html', text: 'x' })).toMatchObject({
      ok: false,
      error: { kind: 'retryable', cause: 'http' },
    });
    expect(classifyResponse({ status: 429, contentType: 'text/html', text: 'x' })).toMatchObject({
      ok: false,
      error: { kind: 'retryable', cause: 'quota' },
    });
    expect(classifyResponse({ status: 404, contentType: 'text/html', text: 'x' })).toMatchObject({
      ok: false,
      error: { kind: 'misconfigured' },
    });
  });

  it('isRetryable only for the retryable class', () => {
    expect(isRetryable({ kind: 'retryable', cause: 'network', detail: '' })).toBe(true);
    expect(isRetryable({ kind: 'bad_secret', detail: '' })).toBe(false);
    expect(isRetryable({ kind: 'misconfigured', detail: '' })).toBe(false);
    expect(isRetryable({ kind: 'schema_mismatch', scriptVersion: '2.0', detail: '' })).toBe(false);
  });
});

describe('fetchTransport', () => {
  it('POSTs the body as text/plain and follows redirects', async () => {
    const fetchImpl = vi.fn(async () => new Response('{"ok":true,"data":1}', { headers: { 'content-type': 'application/json' } }));
    const res = await fetchTransport({ fetch: fetchImpl as typeof fetch })(EXEC_URL, '{"a":1}');
    expect(res).toEqual({ status: 200, contentType: 'application/json', text: '{"ok":true,"data":1}' });
    expect(fetchImpl).toHaveBeenCalledWith(
      EXEC_URL,
      expect.objectContaining({
        method: 'POST',
        body: '{"a":1}',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      }),
    );
  });
});

describe('sheet client → script core (contract)', () => {
  it('sends secret, action and the expected schema version', async () => {
    const h = createSheetHarness();
    await h.client.call(h.connection, 'ping', {});
    expect(h.requests).toEqual([{ secret: h.connection.secret, action: 'ping', schemaVersion: SCHEMA_VERSION }]);
  });

  it('ping on a blank sheet: connected, schema and title, headers created', async () => {
    const h = createSheetHarness({ title: 'خانه ۱۴۰۵' });
    expect(await h.client.call(h.connection, 'ping', {})).toEqual({
      ok: true,
      data: { schemaVersion: SCHEMA_VERSION, title: 'خانه ۱۴۰۵', meta: null },
    });
    expect(h.store.main[0]).toEqual(SHEET_COLUMNS.map((c) => c.header));
  });

  it('list returns the rows with their recorded prices', async () => {
    const h = createSheetHarness({
      main: [
        [HEADERS.token, HEADERS.note, HEADERS.deposit, HEADERS.rent, HEADERS.removedAt],
        ['tok1', 'خوب', 100_000_000, 5_000_000, ''],
        ['tok2', '', 'توافقی', '', '2026-12-10T00:00:00.000Z'],
      ],
    });
    const r = await h.client.call(h.connection, 'list', {});
    expect(r.ok && r.data.rows.map((x) => [x.token, x.note, x.removedAt, x.price.deposit, x.price.sentinel])).toEqual([
      ['tok1', 'خوب', null, 100_000_000, null],
      ['tok2', '', '2026-12-10T00:00:00.000Z', null, { field: 'deposit', kind: 'negotiable' }],
    ]);
  });

  it('a wrong secret is bad_secret', async () => {
    const h = createSheetHarness();
    expect(await h.client.call({ ...h.connection, secret: 'nope' }, 'ping', {})).toMatchObject({
      ok: false,
      error: { kind: 'bad_secret' },
    });
  });

  it('a newer script major is schema_mismatch, and nothing is written', async () => {
    const h = createSheetHarness();
    h.env.schemaVersion = '3.0';
    expect(await h.client.call(h.connection, 'list', {})).toEqual({
      ok: false,
      error: { kind: 'schema_mismatch', scriptVersion: '3.0', detail: expect.any(String) },
    });
    expect(h.store.writes).toBe(0);
  });

  it('a newer minor is accepted', async () => {
    const h = createSheetHarness();
    h.env.schemaVersion = '2.3';
    expect(await h.client.call(h.connection, 'ping', {})).toMatchObject({ ok: true, data: { schemaVersion: '2.3' } });
  });

  it('a ping answered by a script that skipped the check but reports another major is schema_mismatch', async () => {
    const client = createSheetClient(async () =>
      json({ ok: true, data: { schemaVersion: '3.0', title: 't', meta: null } }),
    );
    expect(await client.call({ url: EXEC_URL, secret: 's' }, 'ping', {})).toMatchObject({
      ok: false,
      error: { kind: 'schema_mismatch', scriptVersion: '3.0' },
    });
  });

  it('classifies transport failures', async () => {
    const h = createSheetHarness();
    h.fail('network', 'login-html', { status: 500 });
    expect(await h.client.call(h.connection, 'ping', {})).toMatchObject({
      ok: false,
      error: { kind: 'retryable', cause: 'network' },
    });
    expect(await h.client.call(h.connection, 'ping', {})).toMatchObject({ ok: false, error: { kind: 'misconfigured' } });
    expect(await h.client.call(h.connection, 'ping', {})).toMatchObject({
      ok: false,
      error: { kind: 'retryable', cause: 'http' },
    });
    expect(await h.client.call(h.connection, 'ping', {})).toMatchObject({ ok: true });
  });
});
