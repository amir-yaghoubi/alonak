import { storage } from 'wxt/utils/storage';
import type { CostSettings } from '@/src/cost/model';
import type { SheetConnection } from '@/src/sheet/client';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from './defaults';

/** Stored Cost settings: the model inputs plus when the Dollar rate scenario was last edited. */
export interface StoredCostSettings extends CostSettings {
  /** ISO time of the last r0/r6/r12 change (spec §7.2). */
  dollarEditedAt: string;
}

export const COST_SETTINGS_FALLBACK: StoredCostSettings = {
  ...DEFAULT_COST_SETTINGS,
  dollarEditedAt: DEFAULTS_DATE,
};

/**
 * Schema version of `costSettings` (spec §6). WXT stores it in `costSettings$`
 * (`{ v }`) and runs `COST_SETTINGS_MIGRATIONS[n]` for every n above the stored
 * version on first read. To change the shape: bump this, and add
 * `[newVersion]: (old) => newShape` below.
 */
export const COST_SETTINGS_VERSION = 2;

/**
 * v1 → v2: the two Commission rates (a share of the Deposit and of one Monthly
 * rent) become the customary rule: Commission conversion rate and Commission share.
 * v1 rates do not map onto it, so the v2 defaults apply, except that a renter who
 * had zeroed both rates (no agent) keeps a zero Commission.
 */
export function migrateCostSettingsV2(old: any): StoredCostSettings {
  const { depositCommissionRate, rentCommissionRate, ...rest } = (old ?? {}) as Record<string, unknown>;
  const noAgent = depositCommissionRate === 0 && rentCommissionRate === 0;
  return {
    ...COST_SETTINGS_FALLBACK,
    ...(rest as Partial<StoredCostSettings>),
    commissionConversionRate: DEFAULT_COST_SETTINGS.commissionConversionRate,
    commissionShare: noAgent ? 0 : DEFAULT_COST_SETTINGS.commissionShare,
  };
}

/** Migration hook: version → function taking the previous version's value. */
export const COST_SETTINGS_MIGRATIONS: Record<number, (old: any) => StoredCostSettings> = {
  2: migrateCostSettingsV2,
};

/** `costSettings` in storage.sync (spec §6). Validation lives in `costForm.ts`. */
export const costSettingsItem = storage.defineItem<StoredCostSettings>('sync:costSettings', {
  fallback: COST_SETTINGS_FALLBACK,
  version: COST_SETTINGS_VERSION,
  migrations: COST_SETTINGS_MIGRATIONS,
});

/** Schema version of `sheetConnection`; same migration pattern as `costSettings`. */
export const SHEET_CONNECTION_VERSION = 1;
export const SHEET_CONNECTION_MIGRATIONS: Record<number, (old: any) => SheetConnection | null> = {};

/**
 * `sheetConnection` in storage.sync (spec §6, §7.3): the `/exec` URL and the
 * secret, or null when no sheet is connected. Written only after `ping` succeeds
 * (`src/sheet/connection.ts`).
 */
export const sheetConnectionItem = storage.defineItem<SheetConnection | null>('sync:sheetConnection', {
  fallback: null,
  version: SHEET_CONNECTION_VERSION,
  migrations: SHEET_CONNECTION_MIGRATIONS,
});
