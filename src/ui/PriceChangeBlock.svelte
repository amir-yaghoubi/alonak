<script lang="ts">
  /** The Detail panel's Price change block (spec §5.3 item 6, §8.6). */
  import type { CostSettings } from '@/src/cost/model';
  import { priceChangeView, type PriceChange } from '@/src/sheet/priceChange';

  interface Props {
    change: PriceChange;
    settings: CostSettings;
    /** `به‌روزرسانی در شیت`: an ordinary save at the current data. */
    onRefresh: () => void;
  }

  let { change, settings, onRefresh }: Props = $props();
  const view = $derived(priceChangeView(change, settings));
</script>

<div class="al-sec al-change" data-block="price-change">
  <h3>قیمت از زمان ذخیره تغییر کرده</h3>
  <dl class="al-lines">
    {#each view.lines as line (line.label)}
      <dt>{line.label}</dt>
      <dd><span class="al-old">{line.before}</span> ← <strong>{line.after}</strong></dd>
    {/each}
  </dl>
  {#if view.delta}
    <div class="al-delta">هزینهٔ واقعی ماهانه: {view.delta}</div>
  {/if}
  <div>
    <button type="button" class="al-refresh" data-act="price-refresh" onclick={onRefresh}>به‌روزرسانی در شیت</button>
  </div>
</div>

<style>
  .al-sec {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-block-start: 10px;
    border-block-start: 1px solid var(--al-rule);
  }
  h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 700;
    color: var(--al-amber);
  }
  .al-lines {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    margin: 0;
    font-size: 13px;
  }
  .al-lines dt,
  .al-lines dd {
    margin: 0;
  }
  .al-old {
    color: var(--al-sub);
    text-decoration: line-through;
  }
  .al-delta {
    font-size: 13px;
    font-weight: 600;
  }
  .al-refresh {
    padding: 5px 12px;
    border: 1px solid var(--al-accent);
    border-radius: 8px;
    background: none;
    color: var(--al-accent);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
</style>
