<script lang="ts">
  import { onMount } from 'svelte';
  import { readable, type Readable } from 'svelte/store';
  import type { DetailFetchResult } from '@/src/divar/fetchQueue';
  import type { StoredCostSettings } from '@/src/settings/storage';
  import ComparisonLine from './ComparisonLine.svelte';
  import { assumptions, detailFigures } from './detailView';
  import { SaveControl, type SaveMode, type SaveSources } from './saveControl.svelte';
  import PriceChangeBlock from './PriceChangeBlock.svelte';

  interface SettingsSource {
    getValue(): Promise<StoredCostSettings>;
    watch(cb: (value: StoredCostSettings) => void): () => void;
  }

  interface Props {
    token: string;
    /** Fetch the Listing through the service worker. */
    load: (token: string) => Promise<DetailFetchResult>;
    /** The `costSettings` storage item (or a fake). */
    settings: SettingsSource;
    /** Saved state, outbox and the write message (spec §8.5). */
    saves: SaveSources;
    onOpenSettings: () => void;
    /** True while the panel sits at the fallback anchor (spec §4.6): shows the marker. */
    fallback?: Readable<boolean>;
  }

  let { token, load, settings, saves, onOpenSettings, fallback = readable(false) }: Props = $props();
  const atFallback = $derived(fallback);

  // svelte-ignore state_referenced_locally
  const save = new SaveControl(token, saves);

  let result = $state<DetailFetchResult | 'loading'>('loading');
  let cost = $state<StoredCostSettings | null>(null);

  async function fetchNow() {
    result = 'loading';
    result = await load(token);
  }

  onMount(() => {
    void fetchNow();
    void settings.getValue().then((v) => (cost ??= v));
    // Live refresh (spec §5.5): recompute in place when Cost settings change.
    const stopSettings = settings.watch((v) => (cost = v));
    const stopSaves = save.start();
    return () => {
      stopSettings();
      stopSaves();
    };
  });

  const figures = $derived(
    result !== 'loading' && result.status === 'ok' && cost ? detailFigures(result.listing, cost) : null,
  );
  const footer = $derived(cost ? assumptions(cost, new Date()) : null);
  const loading = $derived(result === 'loading' || (result.status === 'ok' && !cost));

  const listing = $derived(result !== 'loading' && result.status === 'ok' ? result.listing : null);
  /** Spec §5.4: disabled while loading or failed; Gone and Broken allow only unsave. */
  const mode = $derived<SaveMode>(
    listing && cost ? 'full' : result !== 'loading' && (result.status === 'gone' || result.status === 'broken') ? 'unsave-only' : 'off',
  );

  /** Spec §8.6: flagged only for a parsed Listing that is saved. */
  const changed = $derived(listing && cost ? save.priceChange(listing.price) : null);

  function openSettings(e: MouseEvent) {
    e.preventDefault();
    onOpenSettings();
  }
</script>

{#if result === 'loading' || result.status !== 'not-rental'}
  <section class="al-root al-panel" dir="rtl" lang="fa" aria-busy={loading}>
    <span class="al-mark">آلونک · هزینهٔ واقعی</span>
    {#if $atFallback}
      <span class="al-fallback">جای‌گذاری جایگزین</span>
    {/if}

    {#if loading}
      <div class="al-skel" style="inline-size: 60%"></div>
      <div class="al-skel" style="inline-size: 40%"></div>
      <div class="al-skel" style="inline-size: 75%"></div>
    {:else if result !== 'loading' && result.status === 'failed'}
      <div class="al-fail">
        اطلاعات بارگذاری نشد
        <button type="button" class="al-link" onclick={fetchNow}>تلاش دوباره</button>
      </div>
    {:else if result !== 'loading' && result.status === 'gone'}
      <div class="al-muted">آگهی دیگر در دیوار نیست</div>
    {:else if result !== 'loading' && result.status === 'broken'}
      <div class="al-muted">قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید</div>
    {:else if figures?.kind === 'sentinel'}
      <div><span class="al-dash">—</span> <span class="al-sub">{figures.reason}</span></div>
    {:else if figures?.kind === 'figures'}
      <div>
        <div class="al-big">{figures.headline} <span class="al-sub">در ماه</span></div>
        <div class="al-sub">
          ≈ ${figures.dollars} در ماه به دلار امروز{#if figures.perM2}&nbsp;· {figures.perM2} / م²{/if}
        </div>
      </div>

      <div class="al-total">
        <span>هزینهٔ واقعی {figures.term}</span>
        <span class="al-v">{figures.total}</span>
      </div>

      {#if listing && cost}
        <ComparisonLine {token} price={listing.price} {cost} {saves} />
      {/if}

      <div class="al-sec">
        <h3>جزئیات</h3>
        <dl class="al-break">
          {#each figures.breakdown as line (line.label)}
            <dt>{line.label}</dt>
            <dd>{line.value}</dd>
          {/each}
        </dl>
      </div>

      {#if figures.convertible}
        <div class="al-sec">
          <h3>تبدیل ودیعه و اجاره</h3>
          <table class="al-tbl">
            <thead>
              <tr><th></th><th>ودیعه</th><th>اجاره</th><th>هزینهٔ ماهانه</th></tr>
            </thead>
            <tbody>
              {#each figures.convertible.rows as r (r.label)}
                <tr class:al-best={r.cheapest}>
                  <th scope="row">{r.label}{#if r.cheapest}&nbsp;★{/if}</th>
                  <td>{r.deposit}</td>
                  <td>{r.rent}</td>
                  <td>{r.monthly}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          <div class="al-sub">ارقام به میلیون تومان · {figures.convertible.breakEven}</div>
        </div>
      {/if}
    {/if}

    {#if changed && cost && !loading}
      <PriceChangeBlock change={changed} settings={cost} onRefresh={() => save.refresh(listing)} />
    {/if}

    {#if !loading && (mode !== 'off' || save.view.saved)}
      <div class="al-sec al-save">
        <div class="al-save-row">
          <button
            type="button"
            class="al-sbtn"
            class:al-on={save.view.saved}
            data-act="save"
            disabled={!save.canToggle(mode)}
            aria-pressed={save.view.saved}
            onclick={() => save.toggle(listing)}
          >
            <svg viewBox="0 0 24 24" fill={save.view.saved ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M6 3h12v18l-6-4-6 4z" />
            </svg>
            {save.view.saved ? 'ذخیره شده' : 'ذخیره'}
          </button>
          <button
            type="button"
            class="al-sbtn"
            data-act="note"
            disabled={!save.canNote(mode)}
            aria-expanded={save.editing}
            onclick={() => (save.editing ? save.closeEditor() : save.openEditor())}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 20h4L19 9l-4-4L4 16z" />
            </svg>
            {save.view.note ? 'ویرایش یادداشت' : 'افزودن یادداشت'}
          </button>
          {#if save.view.syncing}
            <span class="al-sync" title="در حال همگام‌سازی"></span>
          {:else if save.view.pending}
            <span class="al-sub">در انتظار همگام‌سازی</span>
          {/if}
        </div>
        {#if save.view.saved && save.view.note && !save.editing}
          <p class="al-note">{save.view.note}</p>
        {/if}
        {#if save.message}
          <div class="al-msg" role="alert">
            {save.message.kind === 'no-sheet' ? 'اول شیت را وصل کنید' : save.message.text}
            <a href="#settings" onclick={openSettings}>تنظیمات</a>
          </div>
        {/if}
        {#if save.editing}
          <div class="al-editor">
            <!-- svelte-ignore a11y_autofocus -->
            <textarea bind:value={save.draft} rows="3" placeholder="یادداشت…" aria-label="یادداشت" autofocus></textarea>
            <div class="al-save-row">
              <button type="button" class="al-sbtn al-primary" data-act="note-save" onclick={() => save.saveNote(listing)}>
                ذخیره یادداشت
              </button>
              <button type="button" class="al-link" data-act="note-cancel" onclick={() => save.closeEditor()}>انصراف</button>
            </div>
          </div>
        {/if}
      </div>
    {/if}

    {#if footer && !loading}
      <div class="al-sec al-foot">
        <span>{footer.text}</span>
        <span>·</span>
        <span class:al-stale={footer.stale}>{footer.edited}</span>
        <span>·</span>
        <a href="#cost-settings" onclick={openSettings}>تنظیمات هزینه</a>
      </div>
    {/if}
  </section>
{/if}

<style>
  .al-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-block: 12px;
    padding: 14px;
    border: 2px solid var(--al-line);
    border-radius: 10px;
    background: var(--al-bg);
    color: var(--al-ink);
  }
  .al-mark {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 700;
    color: var(--al-accent);
  }
  .al-mark::before {
    content: '';
    inline-size: 8px;
    block-size: 8px;
    border-radius: 2px;
    background: var(--al-accent);
  }
  .al-fallback {
    align-self: flex-start;
    padding: 1px 6px;
    border: 1px dashed var(--al-sub);
    border-radius: 4px;
    font-size: 11px;
    color: var(--al-sub);
  }
  .al-big {
    font-size: 26px;
    font-weight: 800;
    line-height: 1.3;
  }
  .al-sub {
    font-size: 12px;
    font-weight: 400;
    color: var(--al-sub);
  }
  .al-total {
    display: flex;
    justify-content: space-between;
    font-size: 14px;
  }
  .al-v {
    font-weight: 700;
  }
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
    font-weight: 600;
    color: var(--al-sub);
  }
  .al-break {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 12px;
    margin: 0;
    font-size: 13px;
  }
  .al-break dt {
    margin: 0;
  }
  .al-break dd {
    margin: 0;
    font-weight: 600;
  }
  .al-tbl {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .al-tbl th,
  .al-tbl td {
    padding: 4px 6px;
    text-align: start;
  }
  .al-tbl thead th {
    font-size: 11px;
    font-weight: 600;
    color: var(--al-sub);
  }
  .al-tbl tbody th {
    font-weight: 600;
  }
  .al-tbl tr.al-best th,
  .al-tbl tr.al-best td {
    background: var(--al-soft);
    font-weight: 700;
  }
  .al-save-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .al-sbtn {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    padding: 5px 12px;
    border: 1px solid var(--al-line);
    border-radius: 8px;
    background: none;
    color: var(--al-accent);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .al-sbtn svg {
    inline-size: 16px;
    block-size: 16px;
  }
  .al-sbtn.al-on {
    background: var(--al-soft);
  }
  .al-sbtn.al-primary {
    border-color: var(--al-accent);
    background: var(--al-accent);
    color: var(--al-bg);
  }
  .al-sbtn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .al-sync {
    inline-size: 8px;
    block-size: 8px;
    border-radius: 50%;
    background: var(--al-accent);
    animation: al-pulse 1s infinite ease-in-out alternate;
  }
  @keyframes al-pulse {
    to {
      opacity: 0.3;
    }
  }
  .al-note {
    margin: 0;
    font-size: 13px;
    white-space: pre-wrap;
    color: var(--al-sub);
  }
  .al-msg {
    display: flex;
    gap: 8px;
    font-size: 13px;
  }
  .al-msg a {
    color: var(--al-accent);
    text-decoration: underline;
    cursor: pointer;
  }
  .al-editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .al-editor textarea {
    box-sizing: border-box;
    inline-size: 100%;
    padding: 6px 8px;
    border: 1px solid var(--al-line);
    border-radius: 6px;
    background: var(--al-bg);
    color: var(--al-ink);
    font: inherit;
    font-size: 13px;
    resize: vertical;
  }
  .al-foot {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 4px 8px;
    font-size: 11px;
    color: var(--al-sub);
  }
  .al-stale {
    font-weight: 700;
    color: var(--al-amber);
  }
  .al-foot a,
  .al-link {
    color: var(--al-accent);
    text-decoration: underline;
    cursor: pointer;
  }
  .al-link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
  }
  .al-fail {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: var(--al-sub);
  }
  .al-muted {
    font-size: 13px;
    color: var(--al-sub);
  }
  .al-dash {
    font-size: 22px;
    font-weight: 800;
    color: var(--al-sub);
  }
  .al-skel {
    block-size: 14px;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--al-skel-a), var(--al-skel-b), var(--al-skel-a));
    background-size: 200% 100%;
    animation: al-sk 1.2s infinite linear;
  }
  @keyframes al-sk {
    to {
      background-position: -200% 0;
    }
  }
</style>
