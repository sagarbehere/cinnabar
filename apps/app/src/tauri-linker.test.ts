import { describe, expect, it, vi } from 'vitest';

// [UI-124] The shell's linker over tauri-plugin-deep-link as macOS and iOS hand it addresses: the one that launched the
// app (`getCurrent`, kept by the plugin for the process) and each one opened while it runs (its event).
const plugin = vi.hoisted(() => ({
  current: null as string[] | null,
  heard: null as null | ((urls: string[]) => void),
}));
vi.mock('@tauri-apps/plugin-deep-link', () => ({
  getCurrent: async () => plugin.current,
  onOpenUrl: async (handler: (urls: string[]) => void) => void (plugin.heard = handler),
}));
const { deviceLinker } = await import('./tauri-linker');

/** A page's session storage in memory, which a reload of the page keeps. */
function session() {
  const kept = new Map<string, string>();
  const page = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  return () => page;
}

describe('[UI-124] the shell’s linker', () => {
  it('[UI-124] none in a browser; in the app, the launch’s address and each one opened after, the launch’s once a launch, not again on a reload of the page', async () => {
    const unread = () => {
      throw new Error('a browser never reads the page’s session');
    };
    expect(deviceLinker({ links: false }, unread)).toBeNull();
    plugin.current = ['cinnabar://task/a1'];
    const page = session();
    const opened: string[] = [];
    await deviceLinker({ links: true }, page)!.onOpen((url) => opened.push(url));
    plugin.heard?.(['cinnabar://task/b2']);
    expect(opened).toEqual(['cinnabar://task/a1', 'cinnabar://task/b2']);
    const reloaded: string[] = [];
    await deviceLinker({ links: true }, page)!.onOpen((url) => reloaded.push(url)); // the same session: a reload
    plugin.heard?.(['cinnabar://task/c3']);
    expect(reloaded).toEqual(['cinnabar://task/c3']);
    plugin.current = null; // launched with none
    const none: string[] = [];
    await deviceLinker({ links: true }, session())!.onOpen((url) => none.push(url));
    expect(none).toEqual([]);
  });
});
