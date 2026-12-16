<script lang="ts">
  import { sendMessage } from '@/src/messages';
  import type { SheetConnection } from '@/src/sheet/client';
  import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
  import CostSettingsSection from './CostSettingsSection.svelte';
  import DivarStatusSection from './DivarStatusSection.svelte';
  import SheetConnectionSection from './SheetConnectionSection.svelte';

  // Only the service worker calls the sheet script (spec §8.1).
  const connectSheet = (c: SheetConnection) => sendMessage({ type: 'connectSheet', ...c });
  const checkSheet = () => sendMessage({ type: 'checkSheetConnection' });
</script>

<main>
  <header>
    <span class="mark">آلونک</span>
    <h1>تنظیمات</h1>
  </header>
  <CostSettingsSection item={costSettingsItem} />
  <SheetConnectionSection connectionItem={sheetConnectionItem} connect={connectSheet} check={checkSheet} />
  <DivarStatusSection />
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    gap: 32px;
    max-inline-size: 720px;
    margin: 32px auto;
    padding-inline: 16px;
  }
  header {
    display: flex;
    gap: 12px;
    align-items: baseline;
  }
  h1 {
    margin: 0;
    font-size: 22px;
  }
  .mark {
    font-weight: 800;
    color: var(--accent);
  }
</style>
