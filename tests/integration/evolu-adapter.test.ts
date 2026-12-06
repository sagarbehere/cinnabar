import { completeTasks, createTask } from '../../packages/core/src/operations/tasks';
import { createAppOwner, createOwnerSecret, createRandomBytes } from '@evolu/common';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CoreContext } from '../../packages/core/src/context';
import { coreOn } from '../../packages/core/src/testing';
import { displayFilter } from '../../packages/core/src/display';
import { getTask, loadSchema } from '../../packages/core/src/query';
import { inTx } from '../../packages/core/src/tx';
import { seedNewAccount, getView } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import type { StorageAdapter } from '../../packages/storage/src/adapter';
import { evoluTransport, toEvoluQuery } from '../../packages/storage/src/evolu/adapter';
import { openTestEvolu } from '../../packages/storage/src/testing';
import { prepareEvoluPlatform } from '../../packages/storage/src/evolu/platform';
import { EVOLU_SCHEMA } from '../../packages/storage/src/evolu/schema';
import { splitAtPlaceholders } from '../../packages/storage/src/evolu/sql-parts';
import type { LocalState } from '../../packages/storage/src/local-state';
import { LOCAL_SCHEMA, SCHEMA, SCHEMA_QUARANTINE } from '../../packages/storage/src/schema';
import { QuarantineReason } from '@evolu/common/local-first';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { join } from 'node:path';
import { importsOf } from '../../scripts/lib/imports';
import { REPO_ROOT } from '../../scripts/lib/paths';

let adapter: StorageAdapter;
let localState: LocalState;
let ctx: CoreContext;
let sockets = 0;
const errors: unknown[] = [];

beforeAll(async () => {
  const RealWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = class extends RealWebSocket {
    constructor(...args: ConstructorParameters<typeof WebSocket>) {
      sockets++;
      super(...args);
    }
  } as typeof WebSocket;
  // A query failing at run time would wedge Evolu; FILT-18 keeps such queries out, so any error here is a bug.
  ({ adapter, localState } = await openTestEvolu('todos-test', {
    faults: { onFault: (f) => void (f && errors.push(f.detail)), onError: (e) => void errors.push(e) },
  }));
  ctx = coreOn(adapter, {}).ctx; // core's stamps come from the test clock; Evolu's own (createdAt, updatedAt) from the wall clock, as in the app
});

describe('Evolu adapter', () => {
  it('[SYNC-15] passes transports explicitly: [] when it opens, never the default relay; the device’s relay names the owner', () => {
    const owner = createAppOwner(createOwnerSecret({ randomBytes: createRandomBytes() })).id;
    expect(evoluTransport('wss://sync.example.com', owner)).toEqual({
      type: 'WebSocket',
      url: `wss://sync.example.com/?ownerId=${owner}`,
    });
    // R-118: one opener sets them, and both platforms open through it.
    expect(readFileSync(join(REPO_ROOT, 'packages/storage/src/evolu/open.ts'), 'utf8')).toMatch(/transports: \[\],/); // opened local-only; synced through `syncThrough`
    for (const platform of ['web', 'node'])
      expect(readFileSync(join(REPO_ROOT, `packages/storage/src/evolu/${platform}.ts`), 'utf8')).toMatch(
        /return openEvolu\(|=>\s*openEvolu\(/,
      );
  });

  it('[SYNC-04] with no relay set, data is stored locally and no network connection is made', async () => {
    const id = adapter.createId();
    await adapter.mutate([
      { type: 'upsert', table: 'task', id, values: { title: 'offline', status: 'open', order_key: 'a0' } },
    ]);
    expect(await adapter.query({ sql: 'SELECT title FROM task WHERE id = ?', params: [id] })).toEqual([
      { title: 'offline' },
    ]);
    await new Promise((r) => setTimeout(r, 200));
    expect(sockets).toBe(0);
  });

  it('[SYNC-17] removes SharedWorker only in Tauri, after installing the polyfills', () => {
    const tauriWindow: { SharedWorker?: unknown } = { SharedWorker: class {} };
    prepareEvoluPlatform(tauriWindow, { isTauri: true });
    expect(tauriWindow.SharedWorker).toBeUndefined();
    const browser: { SharedWorker?: unknown } = { SharedWorker: class {} };
    prepareEvoluPlatform(browser, { isTauri: false });
    expect(browser.SharedWorker).toBeDefined();
    expect(typeof (Map.prototype as { getOrInsertComputed?: unknown }).getOrInsertComputed).toBe('function');
  });

  it('newer data is what Evolu sets aside for its schema: the reason code storage reads is Evolu’s (ADR 250 decision 11)', () => {
    expect(SCHEMA_QUARANTINE).toBe(QuarantineReason.Schema);
  });

  it('[DATA-13] local UI state lives in the local-only _ui table, outside the synced schema', async () => {
    expect(Object.keys(EVOLU_SCHEMA).filter((t) => t.startsWith('_'))).toEqual(Object.keys(LOCAL_SCHEMA));
    expect(Object.keys(LOCAL_SCHEMA).every((t) => t.startsWith('_'))).toBe(true);
    expect(Object.keys(SCHEMA).some((t) => t.startsWith('_'))).toBe(false);
    expect(await localState.get('paneWidth')).toBeUndefined();
    await localState.set('paneWidth', 420);
    await localState.set('expanded', ['a', 'b']);
    expect(await localState.get('paneWidth')).toBe(420);
    expect(await localState.get('expanded')).toEqual(['a', 'b']);
  });

  it('[DATA-13] tells a listener when a value kept on the device changes, and not when one is written unchanged (ADR 167)', async () => {
    let heard = 0;
    const stop = localState.onChange(() => (heard += 1));
    await localState.get('theme'); // answered after the baseline's read
    await localState.set('theme', 'dark');
    await expect.poll(() => heard).toBe(1);
    await localState.set('theme', 'dark');
    await localState.set('lastView', 'v');
    await expect.poll(() => heard).toBe(2); // the second, unchanged write told no one; the last view did
    await localState.get('theme');
    expect(heard).toBe(2);
    stop();
    await localState.set('theme', 'light');
    await localState.get('theme');
    expect(heard).toBe(2);
  });

  it('binds parameters but leaves "?" inside string literals alone', async () => {
    expect(splitAtPlaceholders('SELECT ? AS a, \'what?\' AS b, "q?" AS c -- ?\n, ? AS d')).toHaveLength(3);
    const rows = await adapter.query<{ a: number; b: string; d: string }>({
      sql: "SELECT ? AS a, 'what?' AS b, ? AS d",
      params: [7, 'x'],
    });
    expect(rows).toEqual([{ a: 7, b: 'what?', d: 'x' }]);
    expect(() => toEvoluQuery({ sql: 'SELECT ?', params: [] })).toThrow(/1 placeholders but 0 values/);
  });

  it('[SYNC-02] applies a mutation’s ops as one batch', async () => {
    const [a, b] = [adapter.createId(), adapter.createId()];
    await adapter.mutate([
      { type: 'upsert', table: 'task', id: a, values: { title: 'batch a', status: 'open', order_key: 'a0' } },
      { type: 'upsert', table: 'task', id: b, values: { title: 'batch b', status: 'open', order_key: 'a1' } },
    ]);
    const rows = await adapter.query({
      sql: 'SELECT title FROM task WHERE id IN (?, ?) ORDER BY title',
      params: [a, b],
    });
    expect(rows).toEqual([{ title: 'batch a' }, { title: 'batch b' }]);
  });

  it('runs core on Evolu: tasks, tags, completion and the Today view', async () => {
    await seedNewAccount(ctx);
    let schema = await loadSchema(ctx);
    let parent = '';
    await inTx(ctx, async (tx) => {
      parent = (await createTask(tx, ctx, schema, { title: 'Evolu project' })).id; // as a command makes it (R-200)
    });
    schema = await loadSchema(ctx);
    let child = '';
    await inTx(ctx, async (tx) => {
      child = (
        await createTask(tx, ctx, schema, {
          title: 'Evolu child',
          parentId: parent,
          do_date: FIXTURE_TODAY,
          tags: ['#Work'],
        })
      ).id;
    });
    expect(await getTask(ctx, schema, child)).toMatchObject({ depth: 1, root_id: parent, tags: ['work'] });
    expect(errors).toEqual([]);
    const today = await getView(ctx, builtinViewId(ctx, 'today'));
    const display = await displayFilter(ctx, await loadSchema(ctx), today.filter, 'context');
    expect(display.items.map((i) => [i.task.title, i.dimmed])).toEqual(
      expect.arrayContaining([
        ['Evolu project', true],
        ['Evolu child', false],
      ]),
    );
    const now = await loadSchema(ctx);
    await inTx(ctx, async (tx) => void (await completeTasks(tx, ctx, now, { ids: [parent], subtasks: 'all' })));
    expect((await getTask(ctx, await loadSchema(ctx), child))!.status).toBe('done');
  });
});

describe('app bootstrap', () => {
  it('[SYNC-16] the app installs Evolu’s polyfills before any other Evolu code runs', () => {
    const main = 'apps/app/src/main.ts';
    const imports = importsOf(main, readFileSync(join(REPO_ROOT, main), 'utf8')).map((i) => i.spec);
    expect(imports[0]).toBe('./platform');
    expect(readFileSync(join(REPO_ROOT, 'apps/app/src/platform.ts'), 'utf8')).toMatch(/prepareEvoluPlatform\(window/);
    const node = readFileSync(join(REPO_ROOT, 'packages/storage/src/evolu/node.ts'), 'utf8');
    expect(node.indexOf('prepareEvoluPlatform(')).toBeLessThan(node.indexOf('return openEvolu(')); // R-118: openEvolu creates it
  });
});
