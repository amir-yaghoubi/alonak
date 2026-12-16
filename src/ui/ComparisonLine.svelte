<script lang="ts">
  /**
   * The Detail panel's comparison line (spec §8.7, §5.3 item 3). Renders nothing
   * when hidden. The panel mounts it only for a priced Listing (not Broken, not a
   * sentinel); it hides itself with no sheet connected or a pool that is too small.
   * Recomputes on a Cost settings change (`cost` prop) and on a saved-state or
   * outbox change.
   */
  import { onMount } from 'svelte';
  import { comparisonText, rankAmongSaved } from '@/src/compare/rankAmongSaved';
  import type { CostSettings } from '@/src/cost/model';
  import type { PriceInputs } from '@/src/divar/types';
  import type { Outbox } from '@/src/sheet/outbox';
  import { EMPTY_SAVED_STATE, type SavedState } from '@/src/sheet/savedState';
  import type { SaveSources } from './saveControl.svelte';

  interface Props {
    token: string;
    /** This Listing's current Divar price inputs. */
    price: PriceInputs;
    cost: CostSettings;
    saves: SaveSources;
  }

  let { token, price, cost, saves }: Props = $props();

  let saved = $state<SavedState>(EMPTY_SAVED_STATE);
  let outbox = $state<Outbox>({});
  let connected = $state(false);

  onMount(() => {
    void saves.savedState.getValue().then((v) => (saved = v ?? EMPTY_SAVED_STATE));
    void saves.outbox.getValue().then((v) => (outbox = v ?? {}));
    const stops = [
      saves.savedState.watch((v) => (saved = v ?? EMPTY_SAVED_STATE)),
      saves.outbox.watch((v) => (outbox = v ?? {})),
    ];
    if (saves.connection) {
      void saves.connection.getValue().then((v) => (connected = v != null));
      stops.push(saves.connection.watch((v) => (connected = v != null)));
    }
    return () => stops.forEach((stop) => stop());
  });

  const text = $derived.by(() => {
    if (!connected) return null;
    const r = rankAmongSaved({ token, price }, saved, outbox, cost);
    return r ? comparisonText(r) : null;
  });
</script>

{#if text}
  <div class="al-cmp" data-al="compare">{text}</div>
{/if}

<style>
  .al-cmp {
    font-size: 13px;
    font-weight: 600;
    color: var(--al-accent);
  }
</style>
