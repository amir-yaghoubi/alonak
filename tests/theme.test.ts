// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { followDivarTheme } from '@/src/ui/theme';

describe('followDivarTheme', () => {
  it('mirrors <html data-theme> onto the host, live', async () => {
    document.documentElement.setAttribute('data-theme', 'light');
    const host = document.createElement('alonak-detail');
    const stop = followDivarTheme(host);
    expect(host.getAttribute('data-theme')).toBe('light');
    document.documentElement.setAttribute('data-theme', 'dark');
    await new Promise((r) => setTimeout(r, 0));
    expect(host.getAttribute('data-theme')).toBe('dark');
    stop();
  });
});
