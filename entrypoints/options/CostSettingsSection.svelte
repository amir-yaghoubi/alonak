<script lang="ts">
  import { onMount } from 'svelte';
  import {
    applySave,
    commissionConversionHint,
    dollarHint,
    formatField,
    formTextsFrom,
    isDirty,
    parseField,
    resetToDefaults,
    validateForm,
    type FieldKey,
    type FormTexts,
  } from '@/src/settings/costForm';
  import { describeDollarStamp } from '@/src/settings/stamp';
  import type { StoredCostSettings } from '@/src/settings/storage';
  import type { StorageItem, Watchable } from '@/src/shared/storageItem';

  interface Props {
    /** The `costSettings` storage item (or a fake). */
    item: StorageItem<StoredCostSettings> & Watchable<StoredCostSettings>;
    /** Clock, for tests. */
    now?: () => Date;
  }

  let { item, now = () => new Date() }: Props = $props();

  let saved = $state<StoredCostSettings | null>(null);
  let texts = $state<FormTexts | null>(null);
  let confirmingReset = $state(false);
  let status = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  let clock = $state<Date>(new Date());

  onMount(() => {
    clock = now();
    void item.getValue().then(adopt);
    const unwatch = item.watch(adopt);
    const tick = setInterval(() => (clock = now()), 60_000);
    return () => {
      unwatch();
      clearInterval(tick);
    };
  });

  /** Take a stored value; keep the renter's unsaved edits if there are any. */
  function adopt(value: StoredCostSettings) {
    const keepEdits = texts !== null && saved !== null && isDirty(texts, saved);
    saved = value;
    if (!keepEdits) texts = formTextsFrom(value);
  }

  const validation = $derived(texts ? validateForm(texts) : null);
  const dirty = $derived(texts !== null && saved !== null && isDirty(texts, saved));
  const stamp = $derived(saved ? describeDollarStamp(saved.dollarEditedAt, clock) : null);

  function reformat(key: FieldKey) {
    if (!texts) return;
    const r = parseField(key, texts[key]);
    if (r.ok) texts[key] = formatField(key, r.value);
  }

  async function write(next: StoredCostSettings) {
    status = 'saving';
    try {
      await item.setValue(next);
      saved = next;
      texts = formTextsFrom(next);
      clock = now();
      status = 'saved';
    } catch (err) {
      console.error('[alonak] saving Cost settings failed', err);
      status = 'error';
    }
  }

  function save(e: SubmitEvent) {
    e.preventDefault();
    if (!saved || !validation?.ok || !dirty) return;
    void write(applySave(saved, validation.values, now()));
  }

  function discard() {
    if (saved) texts = formTextsFrom(saved);
    status = 'idle';
  }

  function confirmReset() {
    confirmingReset = false;
    void write(resetToDefaults());
  }

  $effect(() => {
    if (dirty) status = 'idle';
  });

  interface FieldDef {
    key: FieldKey;
    label: string;
    unit: string;
  }
  const termFields: FieldDef[] = [{ key: 'leaseTermMonths', label: 'مدت اجاره', unit: 'ماه' }];
  const dollarFields: FieldDef[] = [
    { key: 'dollarRateNow', label: 'دلار امروز', unit: 'تومان' },
    { key: 'dollarRate6m', label: 'دلار ۶ ماه بعد', unit: 'تومان' },
    { key: 'dollarRate12m', label: 'دلار ۱۲ ماه بعد', unit: 'تومان' },
  ];
  const commissionFields: FieldDef[] = [
    { key: 'commissionConversionRate', label: 'تبدیل ودیعه به اجاره', unit: '٪ در ماه' },
    { key: 'commissionShare', label: 'سهم شما از کمیسیون', unit: '٪ اجارهٔ معادل' },
    { key: 'vatRate', label: 'مالیات بر ارزش افزودهٔ کمیسیون', unit: '٪' },
  ];
</script>

{#snippet field(f: FieldDef, hint: string | null)}
  {#if texts}
    {@const error = validation?.errors[f.key]}
    <div class="field">
      <label for={`f-${f.key}`}>{f.label}</label>
      <div class="input">
        <input
          id={`f-${f.key}`}
          name={f.key}
          type="text"
          inputmode="decimal"
          autocomplete="off"
          dir="ltr"
          bind:value={texts[f.key]}
          onblur={() => reformat(f.key)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={`d-${f.key}`}
        />
        <span class="unit">{f.unit}</span>
      </div>
      <div id={`d-${f.key}`} class="note" class:error={!!error}>
        {#if error}{error}{:else if hint}{hint}{/if}
      </div>
    </div>
  {/if}
{/snippet}

<section id="cost-settings" aria-labelledby="cost-title">
  <h2 id="cost-title">تنظیمات هزینه</h2>

  {#if texts && saved}
    <form onsubmit={save} novalidate>
      <fieldset>
        <legend>مدت اجاره</legend>
        {#each termFields as f (f.key)}{@render field(f, null)}{/each}
      </fieldset>

      <fieldset>
        <legend>سناریوی نرخ دلار</legend>
        <p class="help">نرخ دلار تنها منبع تورم در محاسبه است. مبلغ کامل به تومان وارد شود.</p>
        {#each dollarFields as f (f.key)}{@render field(f, dollarHint(texts[f.key]))}{/each}
        {#if stamp}
          <p class="stamp" class:stale={stamp.stale} data-testid="dollar-stamp">
            آخرین ویرایش نرخ دلار: {stamp.relative}{#if stamp.jalali}&nbsp;({stamp.jalali}){/if}
            {#if stamp.stale}— بیش از ۳۰ روز گذشته؛ نرخ‌ها را به‌روز کنید.{/if}
          </p>
        {/if}
      </fieldset>

      <fieldset>
        <legend>کمیسیون</legend>
        <p class="help">
          طبق نرخ عرف، ودیعه به اجاره تبدیل و با اجاره جمع می‌شود (هر ۱ میلیون تومان ودیعه = ۳۰ هزار تومان اجاره)؛
          یک‌سوم این اجارهٔ معادل کمیسیون شماست و مالیات بر ارزش افزوده به آن اضافه می‌شود.
        </p>
        {#each commissionFields as f (f.key)}
          {@render field(f, f.key === 'commissionConversionRate' ? commissionConversionHint(texts[f.key]) : null)}
        {/each}
        <p class="help">برای آگهی‌های بدون مشاور املاک، سهم کمیسیون را صفر کنید.</p>
      </fieldset>

      <div class="actions">
        <button type="submit" class="primary" disabled={!dirty || !validation?.ok || status === 'saving'}>ذخیره</button>
        <button type="button" onclick={discard} disabled={!dirty}>لغو تغییرات</button>
        <span class="state" role="status">
          {#if dirty && !validation?.ok}
            <span class="error">خطاها را برطرف کنید</span>
          {:else if dirty}
            <span class="dirty">تغییرات ذخیره نشده</span>
          {:else if status === 'saved'}
            ذخیره شد
          {:else if status === 'error'}
            <span class="error">ذخیره نشد</span>
          {/if}
        </span>
        <span class="spacer"></span>
        {#if confirmingReset}
          <span class="confirm">
            همهٔ مقادیر به پیش‌فرض برگردند؟
            <button type="button" class="danger" onclick={confirmReset}>بله، برگردان</button>
            <button type="button" onclick={() => (confirmingReset = false)}>نه</button>
          </span>
        {:else}
          <button type="button" onclick={() => (confirmingReset = true)}>بازگشت به پیش‌فرض</button>
        {/if}
      </div>
    </form>
  {:else}
    <p class="help">در حال بارگذاری…</p>
  {/if}
</section>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 12px 16px 16px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  legend {
    padding-inline: 6px;
    font-weight: 700;
  }
  .field {
    display: grid;
    grid-template-columns: 200px 1fr;
    gap: 2px 12px;
    align-items: center;
  }
  .field label {
    font-size: 14px;
  }
  .input {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  input {
    inline-size: 180px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
    color: inherit;
    font: inherit;
    text-align: right;
  }
  input:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  input[aria-invalid='true'] {
    border-color: var(--error);
  }
  .unit {
    font-size: 13px;
    color: var(--sub);
  }
  .note {
    grid-column: 2;
    min-block-size: 18px;
    font-size: 12px;
    color: var(--sub);
  }
  .error {
    color: var(--error);
  }
  .help {
    margin: 0;
    font-size: 13px;
    color: var(--sub);
  }
  .stamp {
    margin: 0;
    font-size: 13px;
    color: var(--sub);
  }
  .stamp.stale {
    font-weight: 700;
    color: var(--amber);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .spacer {
    flex: 1;
  }
  .state {
    font-size: 13px;
    color: var(--sub);
  }
  .dirty {
    color: var(--amber);
  }
  .confirm {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
  }
  button {
    padding: 6px 14px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 700;
  }
  button.danger {
    border-color: var(--error);
    color: var(--error);
  }
  @media (max-width: 560px) {
    .field {
      grid-template-columns: 1fr;
    }
    .note {
      grid-column: 1;
    }
  }
</style>
