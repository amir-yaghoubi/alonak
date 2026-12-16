/** Which Divar page the content script is on (spec §4.1). */
export type PageKind = { kind: 'detail'; token: string } | { kind: 'list' } | { kind: 'other' };

const DETAIL = /^\/v\/[^/]+\/([^/]+)\/?$/;
const LIST = /^\/s\/[^/]+\/rent-apartment(\/|$)/;

export function detectPage(pathname: string): PageKind {
  const detail = DETAIL.exec(pathname);
  if (detail) return { kind: 'detail', token: decodeURIComponent(detail[1]!) };
  if (LIST.test(pathname)) return { kind: 'list' };
  return { kind: 'other' };
}

/** Same page kind and, for Detail pages, the same Listing: no need to remount. */
export function samePage(a: PageKind, b: PageKind): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind !== 'detail' || (b.kind === 'detail' && a.token === b.token);
}
