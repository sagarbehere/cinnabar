// [UI-81] The update banner's words and commands (ADR 147 decision 6; ADR 219 amendment 2).
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { readLocal, writeLocal } from './local-value';
import { APP_DISPLAY_NAME } from './app-info';
import { createDefaultRegistry } from './commands/defaults';
import type { CommandContext } from './commands/registry';
import { commandContext, NEWER_VERSIONS, testCore } from './testing';
import {
  isNewerVersion,
  MAC_UPDATES,
  macUpdatesOn,
  macDownloadPage,
  macLatestAddress,
  UPDATE_READY,
  updateOutcome,
  updateText,
  type UpdateState,
} from './updates';

/** A command context, the registry, and the `app.` commands the palette offers in a context. */
async function palette() {
  const { ctx, calls } = commandContext(await testCore());
  const registry = createDefaultRegistry();
  const offered = (c: Partial<CommandContext>) =>
    registry
      .forPalette({ ...ctx, ...c })
      .map((x) => x.id)
      .filter((id) => id.startsWith('app.'));
  return { ctx, calls, registry, offered };
}

const reload: UpdateState = { banner: 'waiting', next: { kind: 'reload' } };
const download: UpdateState = { banner: 'waiting', next: { kind: 'download', version: '0.9.1' } };

describe('a new version that waits', () => {
  it('[UI-81] [UI-113] the update check’s answer: a version newer than this one as parsed, the latest, or not a version', () => {
    expect(updateOutcome(' 99.0.0\n', '0.9.0')).toEqual({ kind: 'newer', version: '99.0.0' });
    expect(updateOutcome('0.9.0', '0.9.0')).toEqual({ kind: 'latest' });
    expect(updateOutcome('<html>zqx</html>', '0.9.0')).toEqual({ kind: 'unreadable' });
  });

  it('[UI-81] the banner names the app and says nothing saved is lost, for a reload and for the Mac’s download', () => {
    expect(UPDATE_READY).toBe(
      `A new version of ${APP_DISPLAY_NAME} is ready. Reload when it suits you; nothing you’ve saved is lost.`,
    );
    expect([updateText(reload.next), updateText(download.next)]).toEqual([
      UPDATE_READY,
      `${APP_DISPLAY_NAME} 0.9.1 is out. Download it when it suits you; nothing you’ve saved is lost.`,
    ]);
  });

  it('[UI-81] Reload to update while a version waits, shown or hidden; Hide the update notice only while it shows; no undo step', async () => {
    const { ctx, calls, registry, offered } = await palette();
    expect([offered({}), offered({ update: reload }), offered({ update: { ...reload, banner: 'hidden' } })]).toEqual([
      [],
      ['app.update', 'app.hideUpdate'],
      ['app.update'],
    ]);
    await registry.run('app.update', { ...ctx, update: reload }, undefined);
    await registry.run('app.hideUpdate', { ...ctx, update: reload }, undefined);
    expect(calls).toEqual(['reload to update', 'hide update']);
    expect(ctx.undo.canUndo).toBe(false);
  });

  it('[UI-81] the Mac’s newer release: Download the new version in place of Reload, shown or hidden; no undo step', async () => {
    const { ctx, calls, registry, offered } = await palette();
    expect([offered({ update: download }), offered({ update: { ...download, banner: 'hidden' } })]).toEqual([
      ['app.downloadUpdate', 'app.hideUpdate'],
      ['app.downloadUpdate'],
    ]);
    await registry.run('app.downloadUpdate', { ...ctx, update: download }, undefined);
    expect(calls).toEqual(['download update']);
    expect(ctx.undo.canUndo).toBe(false);
  });
});

describe('a newer version', () => {
  it('[UI-81] three numbers compared in turn; equal or older is no newer one', () => {
    expect(NEWER_VERSIONS.map(([a, b]) => isNewerVersion(a, b))).toEqual(NEWER_VERSIONS.map(([, , newer]) => newer));
    expect(isNewerVersion(' 0.9.1\n', '0.9.0')).toBe(true); // the release's file, as it was sent
  });

  it('[UI-81] what isn’t three numbers is no newer version: a file that isn’t one shows no banner', () => {
    expect(['v0.9.1', '0.9', '0.9.1-beta', '01.0.0', '', '<html>'].map((v) => isNewerVersion(v, '0.9.0'))).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('[UI-81] the Mac’s two addresses, on the project’s website whatever its trailing slash', () => {
    expect([macLatestAddress('https://example.org'), macDownloadPage('https://example.org/')]).toEqual([
      'https://example.org/mac/latest.json',
      'https://example.org/docs/install#updating-the-mac-app',
    ]);
  });
});

describe('[UI-81] ADR 254 decision 5: the Mac app’s Check for updates', () => {
  it('[UI-81] is on unless turned off on this device, and kept there alone', async () => {
    const local = createMemoryLocalState();
    expect(macUpdatesOn(await readLocal(local, MAC_UPDATES))).toBe(true);
    await writeLocal(local, MAC_UPDATES, false);
    expect(macUpdatesOn(await readLocal(local, MAC_UPDATES))).toBe(false);
    expect(MAC_UPDATES.scope).toBe('device');
  });
});
