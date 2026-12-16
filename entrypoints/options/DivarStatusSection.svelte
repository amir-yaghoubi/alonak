<script lang="ts">
  import { onMount } from 'svelte';
  import type { DivarBroken } from '@/src/divar/brokenState';
  import { diagnosticReport } from '@/src/divar/diagnostics';
  import { describeDollarStamp } from '@/src/settings/stamp';

  interface Watchable<T> {
    getValue(): Promise<T>;
    watch(cb: (value: T) => void): () => void;
  }

  interface Props {
    /** `divarBroken` (storage.local). */
    brokenItem: Watchable<DivarBroken | null>;
    /** Divar's last-seen `RELEASE_VERSION`. */
    releaseItem: Watchable<string | null>;
    /** `updateUrl` (storage.sync). */
    updateUrlItem: Watchable<string>;
    extensionVersion: string;
    copy: (text: string) => Promise<void>;
    now?: () => Date;
  }

  let { brokenItem, releaseItem, updateUrlItem, extensionVersion, copy, now = () => new Date() }: Props = $props();

  let broken = $state<DivarBroken | null>(null);
  let release = $state<string | null>(null);
  let updateUrl = $state<string>('');
  let copied = $state<'idle' | 'copied' | 'error'>('idle');

  onMount(() => {
    void brokenItem.getValue().then((v) => (broken = v));
    void releaseItem.getValue().then((v) => (release = v));
    void updateUrlItem.getValue().then((v) => (updateUrl = v));
    const stops = [
      brokenItem.watch((v) => (broken = v)),
      releaseItem.watch((v) => (release = v)),
      updateUrlItem.watch((v) => (updateUrl = v)),
    ];
    return () => stops.forEach((s) => s());
  });

  const since = $derived(broken ? describeDollarStamp(broken.firstSeenAt, now()) : null);

  async function copyReport() {
    try {
      await copy(diagnosticReport({ broken, extensionVersion, releaseVersion: release }));
      copied = 'copied';
    } catch {
      copied = 'error';
    }
  }
</script>

<section id="divar-status" aria-labelledby="divar-title">
  <h2 id="divar-title">وضعیت دیوار</h2>
  <div class="status" data-testid="divar-status">
    {#if broken}
      <p class="broken">
        <strong>قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید.</strong>
      </p>
      <dl>
        <dt>بخش</dt>
        <dd dir="ltr">{broken.dependency}</dd>
        <dt>از</dt>
        <dd>{since?.relative}{#if since?.jalali}&nbsp;({since.jalali}){/if}</dd>
        {#if broken.sampleToken}
          <dt>آگهی نمونه</dt>
          <dd dir="ltr">{broken.sampleToken}</dd>
        {/if}
      </dl>
    {:else}
      <p class="ok">سالم: آلونک با دیوار کار می‌کند.</p>
    {/if}
  </div>
  <div class="actions">
    <button type="button" onclick={copyReport}>کپی گزارش عیب‌یابی</button>
    {#if copied === 'copied'}
      <span class="help">کپی شد</span>
    {:else if copied === 'error'}
      <span class="help err">کپی نشد</span>
    {/if}
  </div>
  <p class="help">
    گزارش را برای نگه‌دارندهٔ آلونک بفرستید. نسخهٔ تازه:
    <a href={updateUrl} target="_blank" rel="noopener">دریافت نسخهٔ جدید</a>
  </p>
</section>

<style>
  .status p {
    margin: 0 0 8px;
  }
  .broken {
    color: var(--error);
  }
  .ok {
    color: var(--accent);
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 16px;
    margin: 0 0 12px;
    font-size: 14px;
  }
  dt {
    color: var(--sub);
  }
  dd {
    margin: 0;
    justify-self: start;
  }
  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
    margin-block-end: 8px;
  }
  button {
    padding: 6px 14px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--field);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .err {
    color: var(--error);
  }
</style>
