<script lang="ts">
  import { onMount } from 'svelte';
  import { toPersianDigits } from '@/src/format/persian';
  import type { SheetConnection } from '@/src/sheet/client';
  import type { ReadItem } from '@/src/shared/storageItem';
  import { SETUP_GUIDE_URL, validateExecUrl, type ConnectionStatus, type ConnectOutcome } from '@/src/sheet/connection';
  import { execUrlErrorText, statusLine } from '@/src/ui/sheetText';

  interface Props {
    /** The `sheetConnection` storage item (or a fake). */
    connectionItem: ReadItem<SheetConnection | null>;
    /** `تست اتصال`: ping, store on success, reload savedState (service worker). */
    connect: (connection: SheetConnection) => Promise<ConnectOutcome>;
    /** Ping the stored connection (service worker). */
    check: () => Promise<ConnectionStatus>;
  }

  let { connectionItem, connect, check }: Props = $props();

  let url = $state('');
  let secret = $state('');
  let reveal = $state(false);
  let urlTouched = $state(false);
  let status = $state<ConnectionStatus>({ kind: 'testing' });
  let listed = $state<number | null>(null);
  let justConnected = $state(false);

  const unreachable = (err: unknown): ConnectionStatus => ({ kind: 'unreachable', detail: String(err) });

  onMount(() => {
    void connectionItem.getValue().then((stored) => {
      if (!stored) {
        status = { kind: 'not-configured' };
        return;
      }
      url = stored.url;
      secret = stored.secret;
      void check().then(
        (s) => (status = s),
        (err) => (status = unreachable(err)),
      );
    });
  });

  const urlCheck = $derived(validateExecUrl(url));
  const canTest = $derived(urlCheck.ok && secret.trim() !== '' && status.kind !== 'testing');
  const line = $derived(statusLine(status));

  async function test(e: SubmitEvent) {
    e.preventDefault();
    urlTouched = true;
    if (!urlCheck.ok || !canTest) return;
    status = { kind: 'testing' };
    justConnected = false;
    try {
      const out = await connect({ url: urlCheck.url, secret: secret.trim() });
      status = out.status;
      listed = out.listed;
      justConnected = out.status.kind === 'connected';
    } catch (err) {
      status = unreachable(err);
    }
  }
</script>

<section id="sheet-connection" aria-labelledby="sheet-title">
  <h2 id="sheet-title">اتصال به شیت پیگیری</h2>
  <p class="help">
    آگهی‌های ذخیره‌شده در گوگل‌شیت خودتان نگه داشته می‌شوند. برای ساختن شیت و گرفتن آدرس و رمز،
    <a href={SETUP_GUIDE_URL} target="_blank" rel="noopener">راهنمای راه‌اندازی</a> را ببینید.
  </p>

  <form onsubmit={test} novalidate>
    <div class="field">
      <label for="sheet-url">آدرس اسکریپت (/exec)</label>
      <input
        id="sheet-url"
        name="url"
        type="url"
        dir="ltr"
        autocomplete="off"
        spellcheck="false"
        placeholder="https://script.google.com/macros/s/…/exec"
        bind:value={url}
        onblur={() => (urlTouched = true)}
        aria-invalid={urlTouched && !urlCheck.ok ? 'true' : undefined}
        aria-describedby="sheet-url-note"
      />
      <div id="sheet-url-note" class="note error">
        {#if urlTouched && !urlCheck.ok}{execUrlErrorText(urlCheck.error)}{/if}
      </div>
    </div>

    <div class="field">
      <label for="sheet-secret">رمز</label>
      <div class="input">
        <input
          id="sheet-secret"
          name="secret"
          type={reveal ? 'text' : 'password'}
          dir="ltr"
          autocomplete="off"
          spellcheck="false"
          bind:value={secret}
        />
        <button type="button" onclick={() => (reveal = !reveal)} aria-pressed={reveal}>
          {reveal ? 'پنهان' : 'نمایش'}
        </button>
      </div>
      <div class="note"></div>
    </div>

    <div class="actions">
      <button type="submit" class="primary" disabled={!canTest}>تست اتصال</button>
      <span class="hint">اتصال فقط پس از تست موفق ذخیره می‌شود.</span>
    </div>
  </form>

  <p class="status {line.tone}" role="status" data-testid="sheet-status">
    {line.text}
    {#if line.link}
      <a href={line.link.href} target="_blank" rel="noopener">{line.link.text}</a>
    {/if}
    {#if justConnected && status.kind === 'connected'}
      <span class="sub">
        {#if listed === null}
          فهرست آگهی‌های ذخیره‌شده خوانده نشد؛ بعداً دوباره خوانده می‌شود.
        {:else}
          ذخیره شد. {toPersianDigits(listed)} ردیف از شیت خوانده شد.
        {/if}
      </span>
    {/if}
  </p>
</section>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-block-start: 12px;
    padding: 12px 16px 16px;
    border: 1px solid var(--line);
    border-radius: 10px;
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
    gap: 8px;
    align-items: center;
  }
  input {
    flex: 1;
    min-inline-size: 0;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--field);
    color: inherit;
    font: inherit;
    font-size: 14px;
  }
  input:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  input[aria-invalid='true'] {
    border-color: var(--error);
  }
  .note {
    grid-column: 2;
    min-block-size: 18px;
    font-size: 12px;
  }
  .error {
    color: var(--error);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
  }
  .hint {
    font-size: 13px;
    color: var(--sub);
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
  .status {
    margin: 12px 0 0;
    font-size: 14px;
  }
  .status.neutral,
  .status.busy {
    color: var(--sub);
  }
  .status.ok {
    color: var(--accent);
    font-weight: 700;
  }
  .status.error {
    color: var(--error);
  }
  .sub {
    display: block;
    font-weight: 400;
    color: var(--sub);
  }
  a {
    color: var(--accent);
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
