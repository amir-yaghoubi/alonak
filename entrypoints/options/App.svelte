<script lang="ts">
  import { costSettingsItem } from '@/src/settings/storage';
  import CostSettingsSection from './CostSettingsSection.svelte';
  import DivarStatusSection from './DivarStatusSection.svelte';
  import SheetConnectionSection from './SheetConnectionSection.svelte';
</script>

<main>
  <header>
    <span class="mark">آلونک</span>
    <h1>تنظیمات</h1>
  </header>
  <CostSettingsSection item={costSettingsItem} />
  <SheetConnectionSection />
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
