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
 * `costSettings` in storage.sync (spec §6). Read-only with defaults in slice 01;
 * the settings form (04) adds validation and migrations on top of `version`.
 */
export const costSettingsItem = storage.defineItem<StoredCostSettings>('sync:costSettings', {
  fallback: COST_SETTINGS_FALLBACK,
  version: 1,
});
