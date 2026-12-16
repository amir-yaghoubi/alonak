import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-svelte'],
  // The Svelte module passes `configFile: false`, so Svelte options go here (spec §2).
  svelte: {
    vite: {},
  },
  manifest: {
    name: 'آلونک',
    description: 'هزینهٔ واقعی و تورمی اجارهٔ آپارتمان در دیوار',
    permissions: ['storage', 'alarms'],
    host_permissions: [
      'https://api.divar.ir/*',
      'https://script.google.com/*',
      'https://script.googleusercontent.com/*',
    ],
    // The action has no popup: clicking it opens the options page (background.ts).
    action: { default_title: 'آلونک' },
    web_accessible_resources: [
      {
        resources: ['fonts/*.woff2'],
        matches: ['https://divar.ir/*'],
      },
    ],
  },
});
