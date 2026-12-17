import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from '@/src/settings/defaults';
import {
  COST_SETTINGS_MIGRATIONS,
  COST_SETTINGS_VERSION,
  costSettingsItem,
  migrateCostSettingsV2,
} from '@/src/settings/storage';

describe('costSettings storage item', () => {
  beforeEach(() => fakeBrowser.reset());

  it('falls back to the defaults stamped with defaultsDate', async () => {
    expect(await costSettingsItem.getValue()).toEqual({
      ...DEFAULT_COST_SETTINGS,
      dollarEditedAt: DEFAULTS_DATE,
    });
  });

  it('defaults match spec §3.1', () => {
    expect(DEFAULT_COST_SETTINGS).toEqual({
      leaseTermMonths: 12,
      dollarRateNow: 293_000,
      dollarRate6m: 450_000,
      dollarRate12m: 600_000,
      commissionConversionRate: 0.03,
      commissionShare: 1 / 3,
      vatRate: 0.1,
    });
  });

  it('lives in storage.sync and notifies watchers', async () => {
    const seen: number[] = [];
    const unwatch = costSettingsItem.watch((v) => seen.push(v.leaseTermMonths));
    await costSettingsItem.setValue({ ...(await costSettingsItem.getValue()), leaseTermMonths: 24 });
    expect(await fakeBrowser.storage.sync.get('costSettings')).toMatchObject({
      costSettings: { leaseTermMonths: 24 },
    });
    expect(seen).toEqual([24]);
    unwatch();
  });

  it('stores its schema version next to the first value written', async () => {
    // The item checks for a version on definition, so load a fresh module over empty storage.
    vi.resetModules();
    const fresh = await import('@/src/settings/storage');
    await fresh.costSettingsItem.setValue(fresh.COST_SETTINGS_FALLBACK);
    expect(await fakeBrowser.storage.sync.get('costSettings$')).toEqual({
      costSettings$: { v: COST_SETTINGS_VERSION },
    });
  });

  it('has a migration for every version after 1, and none past the current one', () => {
    const keys = Object.keys(COST_SETTINGS_MIGRATIONS).map(Number).sort((a, b) => a - b);
    const expected = Array.from({ length: COST_SETTINGS_VERSION - 1 }, (_, i) => i + 2);
    expect(keys).toEqual(expected);
  });
});

describe('costSettings v1 → v2 (customary Commission rule)', () => {
  beforeEach(() => fakeBrowser.reset());

  const v1 = {
    leaseTermMonths: 24,
    dollarRateNow: 300_000,
    dollarRate6m: 400_000,
    dollarRate12m: 500_000,
    depositCommissionRate: 0.005,
    rentCommissionRate: 0.25,
    vatRate: 0.09,
    dollarEditedAt: '2026-12-01T00:00:00.000Z',
  };

  it('keeps the other settings and switches to the customary Commission defaults', async () => {
    await fakeBrowser.storage.sync.set({ costSettings: v1, costSettings$: { v: 1 } });
    await costSettingsItem.migrate(); // runs once at startup in the extension
    const { depositCommissionRate: _d, rentCommissionRate: _r, ...rest } = v1;
    expect(await costSettingsItem.getValue()).toEqual({
      ...rest,
      commissionConversionRate: 0.03,
      commissionShare: 1 / 3,
    });
  });

  it('keeps a zero Commission for a renter who had zeroed both rates', () => {
    const next = migrateCostSettingsV2({ ...v1, depositCommissionRate: 0, rentCommissionRate: 0 });
    expect(next.commissionShare).toBe(0);
    expect(next).not.toHaveProperty('depositCommissionRate');
  });
});
