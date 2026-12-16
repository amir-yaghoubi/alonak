<script lang="ts">
  import { divarBrokenItem, divarReleaseItem } from '@/src/divar/brokenState';
  import { updateUrlItem } from '@/src/divar/diagnostics';
  import { sendMessage } from '@/src/messages';
  import type { SheetConnection } from '@/src/sheet/client';
  import { recomputeFailureItem } from '@/src/sheet/recompute';
  import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
  import CostSettingsSection from './CostSettingsSection.svelte';
  import DivarStatusSection from './DivarStatusSection.svelte';
  import RecomputeBanner from './RecomputeBanner.svelte';
  import SheetConnectionSection from './SheetConnectionSection.svelte';

  // Only the service worker calls the sheet script (spec §8.1).
  const connectSheet = (c: SheetConnection) => sendMessage({ type: 'connectSheet', ...c });
  const checkSheet = () => sendMessage({ type: 'checkSheetConnection' });
  const retryRecompute = () => sendMessage({ type: 'retryRecompute' });
  const extensionVersion = browser.runtime.getManifest().version;
  const copyText = (text: string) => navigator.clipboard.writeText(text);
</script>

<main>
  <header>
    <span class="mark">آلونک</span>
    <h1>تنظیمات</h1>
  </header>
  <RecomputeBanner failureItem={recomputeFailureItem} retry={retryRecompute} />
  <CostSettingsSection item={costSettingsItem} />
  <SheetConnectionSection connectionItem={sheetConnectionItem} connect={connectSheet} check={checkSheet} />
  <DivarStatusSection
    brokenItem={divarBrokenItem}
    releaseItem={divarReleaseItem}
    {updateUrlItem}
    {extensionVersion}
    copy={copyText}
  />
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
