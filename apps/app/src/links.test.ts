import { describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ calls: [] as [string, unknown][] }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (command: string, args: unknown) => void shell.calls.push([command, args]),
}));
const { linkOpener } = await import('./links');

describe('opening a project link (ADR 235 decision 7)', () => {
  it('[UI-117] a browser opens it in a new tab that knows nothing of this page; a native app through the shell', async () => {
    const opened: unknown[][] = [];
    const went: string[] = [];
    const w = {
      open: (...a: unknown[]) => (opened.push(a), null),
      location: { assign: (u: string) => void went.push(u) },
    };
    await linkOpener({ shellLinks: false }, w)('https://example.org');
    expect(opened).toEqual([['https://example.org', '_blank', 'noopener,noreferrer']]);
    await linkOpener({ shellLinks: false }, w)('mailto:help@example.org'); // the mail app, no blank tab
    expect(went).toEqual(['mailto:help@example.org']);
    expect(shell.calls).toEqual([]);
    await linkOpener({ shellLinks: true }, w)('mailto:help@example.org');
    expect(shell.calls).toEqual([['open_link', { url: 'mailto:help@example.org' }]]);
    expect([opened.length, went.length]).toEqual([1, 1]);
  });
});
