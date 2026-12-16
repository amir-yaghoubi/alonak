import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from '@/src/settings/defaults';
import { costSettingsItem } from '@/src/settings/storage';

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
      depositCommissionRate: 0.005,
      rentCommissionRate: 0.25,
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
});
