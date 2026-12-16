<script lang="ts">
  import { onMount } from 'svelte';
  import { costSettingsItem, type StoredCostSettings } from '@/src/settings/storage';
  import { formatGrouped, toPersianDigits } from '@/src/format/persian';

  // Placeholder settings page: the Cost settings form arrives in slice 04.
  let settings = $state<StoredCostSettings | null>(null);

  onMount(() => {
    void costSettingsItem.getValue().then((v) => (settings = v));
    return costSettingsItem.watch((v) => (settings = v));
  });

  const pct = (fraction: number) => `${toPersianDigits(String(Math.round(fraction * 10000) / 100))}٪`;
</script>

<main dir="rtl">
  <h1>تنظیمات آلونک</h1>
  <p>فرم تنظیمات هزینه به‌زودی اضافه می‌شود. مقادیر فعلی:</p>
  {#if settings}
    <dl>
      <dt>مدت اجاره</dt><dd>{toPersianDigits(settings.leaseTermMonths)} ماه</dd>
      <dt>دلار امروز</dt><dd>{formatGrouped(settings.dollarRateNow)} تومان</dd>
      <dt>دلار ۶ ماه بعد</dt><dd>{formatGrouped(settings.dollarRate6m)} تومان</dd>
      <dt>دلار ۱۲ ماه بعد</dt><dd>{formatGrouped(settings.dollarRate12m)} تومان</dd>
      <dt>کمیسیون ودیعه</dt><dd>{pct(settings.depositCommissionRate)}</dd>
      <dt>کمیسیون اجاره</dt><dd>{pct(settings.rentCommissionRate)}</dd>
      <dt>مالیات بر ارزش افزوده</dt><dd>{pct(settings.vatRate)}</dd>
    </dl>
  {/if}
</main>

<style>
  main {
    max-width: 640px;
    margin: 32px auto;
    font-family: Vazirmatn, Tahoma, sans-serif;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 16px;
  }
  dd {
    margin: 0;
  }
</style>
