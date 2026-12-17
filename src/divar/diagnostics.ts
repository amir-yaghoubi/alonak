import { storage } from 'wxt/utils/storage';
import type { DivarBroken } from './brokenState';

/** Where to get a new version of the (unpacked) extension; placeholder until the repo is public. */
export const DEFAULT_UPDATE_URL = 'https://github.com/amir-yaghoubi/alonak/releases';

/** `updateUrl` in storage.sync (spec §6): the "where to get the new version" link (§7.4). */
export const updateUrlItem = storage.defineItem<string>('sync:updateUrl', { fallback: DEFAULT_UPDATE_URL });

export interface DiagnosticInputs {
  broken: DivarBroken | null;
  extensionVersion: string;
  /** Divar's `RELEASE_VERSION`, or null when never seen. */
  releaseVersion: string | null;
}

/** The "copy diagnostic report" text (spec §7.4), plain ASCII labels for the maintainer. */
export function diagnosticReport(i: DiagnosticInputs): string {
  const lines = [
    'Alonak diagnostic report',
    `Status: ${i.broken ? 'BROKEN' : 'OK'}`,
    `Dependency: ${i.broken?.dependency ?? '-'}`,
    `Since: ${i.broken?.firstSeenAt ?? '-'}`,
    `Sample token: ${i.broken?.sampleToken ?? '-'}`,
    `Extension version: ${i.extensionVersion}`,
    `Divar RELEASE_VERSION: ${i.releaseVersion ?? 'unknown'}`,
    'Sample response:',
    i.broken?.sample ?? '-',
  ];
  return lines.join('\n');
}
