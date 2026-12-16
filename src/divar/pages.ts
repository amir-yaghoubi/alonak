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
