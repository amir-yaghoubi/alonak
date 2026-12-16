import { storage } from 'wxt/utils/storage';
import type { CostSettings } from '@/src/cost/model';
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
export const COST_SETTINGS_VERSION = 1;

/** Migration hook: version → function taking the previous version's value. */
export const COST_SETTINGS_MIGRATIONS: Record<number, (old: any) => StoredCostSettings> = {};

/** `costSettings` in storage.sync (spec §6). Validation lives in `costForm.ts`. */
export const costSettingsItem = storage.defineItem<StoredCostSettings>('sync:costSettings', {
  fallback: COST_SETTINGS_FALLBACK,
  version: COST_SETTINGS_VERSION,
  migrations: COST_SETTINGS_MIGRATIONS,
});
