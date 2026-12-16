<script lang="ts">
  import { onMount } from 'svelte';
  import type { RecomputeFailure, RecomputeOutcome } from '@/src/sheet/recompute';

  interface Props {
    /** The `recomputeFailure` storage item (or a fake). */
    failureItem: {
      getValue(): Promise<RecomputeFailure | null>;
      watch(cb: (value: RecomputeFailure | null) => void): () => void;
    };
    /** `تلاش دوباره`: run `recomputeAll` now, in the service worker. */
    retry: () => Promise<RecomputeOutcome>;
  }

  let { failureItem, retry }: Props = $props();

  let failure = $state<RecomputeFailure | null>(null);
  let retrying = $state(false);

  onMount(() => {
    void failureItem.getValue().then((v) => (failure = v));
    return failureItem.watch((v) => (failure = v));
  });

  async function again() {
    retrying = true;
    try {
      await retry();
    } catch (err) {
      console.error('[alonak] retrying recomputeAll failed', err);
    } finally {
      retrying = false;
    }
  }
</script>

{#if failure}
  <div class="banner" role="alert">
    <span>شیت به‌روز نشد</span>
    <button type="button" disabled={retrying} onclick={again}>تلاش دوباره</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    border: 1px solid var(--amber);
    border-radius: 8px;
    color: var(--amber);
    font-weight: 700;
  }
  button {
    padding: 6px 14px;
    border: 1px solid var(--amber);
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
</style>
