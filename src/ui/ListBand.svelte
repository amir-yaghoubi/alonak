<script lang="ts">
  import { onMount } from 'svelte';
  import type { DetailFetchResult } from '@/src/divar/fetchQueue';
  import type { StoredCostSettings } from '@/src/settings/storage';
  import { bandFigures } from './bandView';

  interface Watchable<T> {
    getValue(): Promise<T>;
    watch(cb: (value: T) => void): () => void;
  }

  interface Props {
    token: string;
    /** Fetch the Listing through the service worker (List pages read the 30-minute cache). */
    load: (token: string) => Promise<DetailFetchResult>;
    /** The `costSettings` storage item (or a fake). */
    settings: Watchable<StoredCostSettings>;
    /** The queue's 429 pause (`fetchPauseItem`): epoch ms it resumes at, or null. */
    pause: Watchable<number | null>;
    /** Calls back once the band is near the viewport; only then is the Listing fetched. */
    whenVisible: (cb: () => void) => void;
    now?: () => number;
  }

  let { token, load, settings, pause, whenVisible, now = Date.now }: Props = $props();

  let result = $state<DetailFetchResult | 'loading'>('loading');
  let cost = $state<StoredCostSettings | null>(null);
  let pausedUntil = $state<number | null>(null);

  async function fetchNow() {
    result = 'loading';
    result = await load(token);
  }

  onMount(() => {
    whenVisible(() => void fetchNow());
    void settings.getValue().then((v) => (cost ??= v));
    void pause.getValue().then((v) => (pausedUntil = v));
    // Live refresh (spec §5.5): recompute in place when Cost settings change.
    const stopSettings = settings.watch((v) => (cost = v));
    const stopPause = pause.watch((v) => (pausedUntil = v));
    return () => {
      stopSettings();
      stopPause();
    };
  });

  const figures = $derived(
    result !== 'loading' && result.status === 'ok' && cost ? bandFigures(result.listing, cost) : null,
  );
  const loading = $derived(result === 'loading' || (result.status === 'ok' && !cost));
  const rateLimited = $derived(loading && pausedUntil !== null && pausedUntil > now());
</script>

{#if result === 'loading' || result.status !== 'not-rental'}
  <div class="al-root al-band" dir="rtl" lang="fa" aria-busy={loading} data-token={token}>
    <div class="al-body">
      <span class="al-mark">آلونک</span>
      {#if loading}
        <div class="al-skel" style="inline-size: 70%"></div>
        <div class="al-skel" style="inline-size: 45%"></div>
        {#if rateLimited}
          <div class="al-muted">دیوار محدود کرده، کمی صبر</div>
        {/if}
      {:else if result !== 'loading' && result.status === 'failed'}
        <div class="al-fail">
          اطلاعات بارگذاری نشد
          <button type="button" class="al-link" onclick={fetchNow}>تلاش دوباره</button>
        </div>
      {:else if result !== 'loading' && result.status === 'gone'}
        <div class="al-muted">آگهی دیگر در دیوار نیست</div>
      {:else if result !== 'loading' && result.status === 'broken'}
        <div class="al-muted">قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید</div>
      {:else if figures}
        <div class="al-row1">
          {#if figures.kind === 'sentinel'}
            <span class="al-dash">—</span> <span class="al-sub">{figures.reason}</span>
          {:else}
            <span class="al-head">{figures.headline}</span>
            <span class="al-sub">در ماه</span>
            {#if figures.perM2}<span class="al-sub">· {figures.perM2} / م²</span>{/if}
            {#if figures.hint}<span class="al-hint">{figures.hint}</span>{/if}
          {/if}
        </div>
        <div class="al-fields">
          {#each figures.fields as f, i (f.text)}
            {#if i > 0}<span class="al-dot">·</span>{/if}
            <span>
              {f.text}{#if f.mark !== undefined}&nbsp;<span class={f.mark ? 'al-yes' : 'al-no'}>{f.mark ? '✓' : '✗'}</span>{/if}
            </span>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Save and Note arrive in slice 07; until then they are disabled placeholders. -->
    <div class="al-acts">
      <button type="button" class="al-icon" data-act="save" disabled title="ذخیره (به‌زودی)" aria-label="ذخیره">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M6 3h12v18l-6-4-6 4z" />
        </svg>
      </button>
      <button type="button" class="al-icon" data-act="note" disabled title="یادداشت (به‌زودی)" aria-label="یادداشت">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M4 20h4L19 9l-4-4L4 16z" />
        </svg>
      </button>
    </div>
  </div>
{/if}

<style>
  .al-band {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 10px;
    align-items: center;
    margin-block-start: 10px;
    padding-block-start: 8px;
    padding-inline: 12px;
    padding-block-end: 8px;
    border-block-start: 1px dashed var(--al-line);
    color: var(--al-ink);
    cursor: default;
  }
  .al-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-inline-size: 0;
  }
  .al-mark {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    font-weight: 700;
    color: var(--al-accent);
  }
  .al-mark::before {
    content: '';
    inline-size: 6px;
    block-size: 6px;
    border-radius: 2px;
    background: var(--al-accent);
  }
  .al-row1 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
  }
  .al-head {
    font-size: 16px;
    font-weight: 800;
    color: var(--al-ink);
  }
  .al-sub {
    font-size: 12px;
    color: var(--al-sub);
  }
  .al-hint {
    padding: 0 8px;
    border-radius: 999px;
    background: var(--al-soft);
    font-size: 11px;
    font-weight: 600;
    color: var(--al-accent);
  }
  .al-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 6px;
    font-size: 12px;
    color: var(--al-sub);
  }
  .al-dot {
    opacity: 0.6;
  }
  .al-yes {
    color: var(--al-accent);
    font-weight: 700;
  }
  .al-no {
    color: var(--al-sub);
    opacity: 0.7;
  }
  .al-acts {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .al-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 30px;
    block-size: 30px;
    padding: 0;
    border: 1px solid var(--al-line);
    border-radius: 6px;
    background: none;
    color: var(--al-accent);
    cursor: pointer;
  }
  .al-icon:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .al-icon svg {
    inline-size: 16px;
    block-size: 16px;
  }
  .al-fail {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 12px;
    color: var(--al-sub);
  }
  .al-link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--al-accent);
    text-decoration: underline;
    cursor: pointer;
  }
  .al-muted {
    font-size: 12px;
    color: var(--al-sub);
  }
  .al-dash {
    font-size: 18px;
    font-weight: 800;
    color: var(--al-sub);
  }
  .al-skel {
    block-size: 12px;
    margin-block: 3px;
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
