<script lang="ts">
  import { onMount } from 'svelte';
  import type { DetailFetchResult } from '@/src/divar/fetchQueue';
  import type { StoredCostSettings } from '@/src/settings/storage';
  import { priceChangeView } from '@/src/sheet/priceChange';
  import type { Watchable } from '@/src/shared/storageItem';
  import { bandFigures, divarFields, type BandField } from './bandView';
  import { CardController } from './cardController.svelte';
  import type { SaveSources } from './saveControl.svelte';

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
    /** Saved state, outbox and the write message (spec §8.5). */
    saves: SaveSources;
    /** Opens the settings page (the `اول شیت را وصل کنید` and error links). */
    onOpenSettings: () => void;
    now?: () => number;
  }

  let { whenVisible, ...sources }: Props = $props();

  // svelte-ignore state_referenced_locally
  const card = new CardController(sources);

  onMount(() => card.start(whenVisible));

  const figures = $derived(
    card.result !== 'loading' && card.result.status === 'ok' && card.cost ? bandFigures(card.result.listing, card.cost) : null,
  );
  const changeTip = $derived(card.changed && card.cost ? priceChangeView(card.changed, card.cost).tooltip : '');
</script>

{#snippet fieldsRow(fields: BandField[])}
  <div class="al-fields">
    {#each fields as f, i (f.text)}
      {#if i > 0}<span class="al-dot">·</span>{/if}
      <span>
        {f.text}{#if f.mark !== undefined}&nbsp;<span class={f.mark ? 'al-yes' : 'al-no'}>{f.mark ? '✓' : '✗'}</span>{/if}
      </span>
    {/each}
  </div>
{/snippet}

{#if card.result === 'loading' || card.result.status !== 'not-rental'}
  <div class="al-root al-band" dir="rtl" lang="fa" aria-busy={card.loading} data-token={card.token}>
    <div class="al-body">
      <span class="al-mark">آلونک</span>
      {#if card.loading}
        <div class="al-skel" style="inline-size: 70%"></div>
        <div class="al-skel" style="inline-size: 45%"></div>
        {#if card.rateLimited}
          <div class="al-muted">دیوار محدود کرده، کمی صبر</div>
        {/if}
      {:else if card.result !== 'loading' && card.result.status === 'failed'}
        <div class="al-fail">
          اطلاعات بارگذاری نشد
          <button type="button" class="al-link" onclick={card.fetchNow}>تلاش دوباره</button>
        </div>
      {:else if card.result !== 'loading' && card.result.status === 'gone'}
        <div class="al-muted">آگهی دیگر در دیوار نیست</div>
      {:else if card.result !== 'loading' && card.result.status === 'broken'}
        <div class="al-muted">قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید</div>
        {#if card.result.fields}{@render fieldsRow(divarFields(card.result.fields))}{/if}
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
          {#if card.changed}
            <button
              type="button"
              class="al-changed"
              data-act="price-refresh"
              title={`${changeTip} · برای به‌روزرسانی در شیت کلیک کنید`}
              onclick={() => card.save.refresh(card.listing)}
            >
              قیمت تغییر کرده
            </button>
          {/if}
        </div>
        {@render fieldsRow(figures.fields)}
      {/if}
    </div>

    <div class="al-acts">
      <button
        type="button"
        class="al-icon"
        class:al-on={card.save.view.saved}
        data-act="save"
        disabled={!card.save.canToggle(card.mode)}
        aria-pressed={card.save.view.saved}
        title={card.save.view.saved ? 'حذف از ذخیره‌ها' : 'ذخیره'}
        aria-label={card.save.view.saved ? 'حذف از ذخیره‌ها' : 'ذخیره'}
        onclick={() => card.save.toggle(card.listing)}
      >
        <svg viewBox="0 0 24 24" fill={card.save.view.saved ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M6 3h12v18l-6-4-6 4z" />
        </svg>
        {#if card.save.view.syncing}<span class="al-sync" title="در حال همگام‌سازی"></span>{/if}
      </button>
      <button
        type="button"
        class="al-icon"
        data-act="note"
        disabled={!card.save.canNote(card.mode)}
        title="یادداشت"
        aria-label="یادداشت"
        aria-expanded={card.save.editing}
        onclick={() => (card.save.editing ? card.save.closeEditor() : card.save.openEditor())}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M4 20h4L19 9l-4-4L4 16z" />
        </svg>
      </button>
    </div>

    {#if card.save.view.saved && card.save.view.note && !card.save.editing}
      <div class="al-note" title={card.save.view.note}>✎ {card.save.view.note}</div>
    {/if}
    {#if card.save.view.pending && !card.save.view.syncing}
      <div class="al-pending">در انتظار همگام‌سازی</div>
    {/if}
    {#if card.save.message}
      <div class="al-msg" role="alert">
        {card.save.message.kind === 'no-sheet' ? 'اول شیت را وصل کنید' : card.save.message.text}
        <a href="#settings" class="al-link" onclick={card.openSettings}>تنظیمات</a>
      </div>
    {/if}
    {#if card.save.editing}
      <div class="al-editor">
        <!-- svelte-ignore a11y_autofocus -->
        <textarea bind:value={card.save.draft} rows="2" placeholder="یادداشت…" aria-label="یادداشت" autofocus></textarea>
        <div class="al-editor-acts">
          <button type="button" class="al-btn" data-act="note-save" onclick={() => card.save.saveNote(card.listing)}>ذخیره</button>
          <button type="button" class="al-link" data-act="note-cancel" onclick={() => card.save.closeEditor()}>انصراف</button>
        </div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .al-band {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 10px;
    align-items: center;
    /* The --al-band-* properties are set on the host by matchCardSurface when the
       card is see-through (Divar's map slider): the band then carries the card's
       surface itself. On ordinary cards it stays transparent on the card. */
    margin-block-start: var(--al-band-gap, 10px);
    padding-block-start: 8px;
    padding-inline: var(--al-band-pad, 12px);
    padding-block-end: 8px;
    border-block-start: 1px dashed var(--al-line);
    background: var(--al-band-bg, transparent);
    border-end-start-radius: var(--al-band-radius, 0);
    border-end-end-radius: var(--al-band-radius, 0);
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
  .al-changed {
    padding: 0 8px;
    border: 1px solid var(--al-amber);
    border-radius: 999px;
    background: none;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    color: var(--al-amber);
    cursor: pointer;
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
  .al-icon {
    position: relative;
  }
  .al-icon.al-on {
    background: var(--al-soft);
  }
  .al-sync {
    position: absolute;
    inset-block-start: -3px;
    inset-inline-end: -3px;
    inline-size: 7px;
    block-size: 7px;
    border-radius: 50%;
    background: var(--al-accent);
    animation: al-pulse 1s infinite ease-in-out alternate;
  }
  @keyframes al-pulse {
    to {
      opacity: 0.3;
    }
  }
  .al-note,
  .al-pending,
  .al-msg,
  .al-editor {
    grid-column: 1 / -1;
    font-size: 12px;
    color: var(--al-sub);
  }
  .al-note {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .al-pending {
    font-size: 11px;
  }
  .al-msg {
    display: flex;
    gap: 8px;
    color: var(--al-ink);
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
  .al-editor-acts {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .al-btn {
    padding: 3px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--al-accent);
    color: var(--al-bg);
    font: inherit;
    font-size: 12px;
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
