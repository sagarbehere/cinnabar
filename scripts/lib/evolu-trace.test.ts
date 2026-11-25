import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { TRACE_CHANNEL, TRACE_NAMES } from '../../packages/storage/src/evolu/request-trace';
import { EVOLU_TRACE, insertionsFor, insertTrace, undeclaredAt } from './evolu-trace';

/** An installed file of Evolu's, by the end of its path. */
const installed = (end: string) => readFileSync(new URL(`../../node_modules/${end}`, import.meta.url), 'utf8');

describe('ADR 224’s amendment of 2026-11-23: the iOS build’s measure inserted into Evolu', () => {
  it('every insertion’s line occurs exactly once in the installed Evolu, and each file still parses with them', () => {
    for (const [file, insertions] of Object.entries(EVOLU_TRACE)) {
      const code = insertTrace(installed(file), insertions, file);
      expect(() => parseAst(code), file).not.toThrow();
    }
    const all = Object.values(EVOLU_TRACE)
      .flat()
      .map((i) => i.with)
      .join('\n');
    for (const name of Object.values(TRACE_NAMES)) expect(all, name).toContain(`"${name}"`);
  });

  it('a module is matched by the end of its path, with or without a query; any other is left alone', () => {
    const shared = '/x/node_modules/@evolu/common/dist/src/local-first/Shared.js';
    expect(insertionsFor(shared)).toBe(EVOLU_TRACE['@evolu/common/dist/src/local-first/Shared.js']);
    expect(insertionsFor(`${shared}?worker_file&type=module`)).toBeDefined();
    expect(insertionsFor('/x/node_modules/@evolu/common/dist/src/local-first/Sync.js')).toBeUndefined();
    expect(insertionsFor('/x/apps/app/src/local-first/Shared.js')).toBeUndefined();
  });

  it('a line missing, or there twice, fails naming it', () => {
    const one = [{ at: 'queue.push(entry);', with: 'x', uses: [] }];
    expect(() => insertTrace('nothing', one, 'Shared.js')).toThrow(
      /Shared\.js has 0 of the line it measures at: queue\.push/,
    );
    expect(() => insertTrace('queue.push(entry);queue.push(entry);', one, 'Shared.js')).toThrow(/has 2 of/);
  });

  it('a name the inserted text uses must be declared around its line: a parameter, a destructured local, an outer const or an import; not a sibling’s, a later function’s or a global', () => {
    const code = `import { sleep } from "x";
const console = make();
function other() { const hidden = 1; }
export const tenant = ({ deps: { run } }, [first], ...rest) => {
  const { attemptId, entry: renamed = 0 } = input;
  for (const item of list) {
    MARK;
  }
};`;
    const at = code.indexOf('MARK');
    expect(
      undeclaredAt(code, at, ['sleep', 'console', 'run', 'first', 'rest', 'attemptId', 'renamed', 'item']),
    ).toEqual([]);
    expect(undeclaredAt(code, at, ['hidden', 'entry', 'deps', 'input', 'self'])).toEqual([
      'hidden',
      'entry',
      'deps',
      'input',
      'self',
    ]);
    expect(() => insertTrace(code, [{ at: '    MARK;', with: 'x', uses: ['message'] }], 'Shared.js')).toThrow(
      /Shared\.js declares no message at: MARK;/,
    );
  });

  it('the database worker’s file operations counted until a request takes them, its slowest named; the pool’s retries kept until then', () => {
    const [counter] = EVOLU_TRACE['@evolu/web/dist/src/local-first/Db.worker.js']!;
    let clock = 0;
    class Handle {
      read() {
        clock += 3;
        return 1;
      }
      write() {
        clock += 40;
        return 2;
      }
    }
    const g: Record<string, unknown> = {
      FileSystemSyncAccessHandle: Handle,
      performance: { now: () => clock },
      installPolyfills: () => {},
    };
    // the script's last statement hands back what it set on its global
    const files = runInNewContext(`${counter!.with}\nglobalThis[Symbol.for("cinnabar.fileTrace")]`, g) as {
      reset: () => void;
      retry: (ms: number) => void;
      take: () => unknown;
    };
    const h = new Handle();
    expect(h.read()).toBe(1); // before a request: reset drops it
    files.retry(50);
    files.reset();
    expect([h.read(), h.write(), h.read()]).toEqual([1, 2, 1]);
    expect(files.take()).toEqual({ fileOps: 3, fileMs: 46, slowest: { op: 'write', ms: 40 }, retries: [50] });
    expect(files.take()).toEqual({ fileOps: 0, fileMs: 0, slowest: null, retries: [] });
  });

  describe('the runtime each context runs', () => {
    const WORKER = '@evolu/web/dist/src/Worker.js';
    const [runtime, stamp, , receipt] = EVOLU_TRACE[WORKER]!;
    const code = runtime!.with.slice(0, runtime!.with.indexOf('var __addDisposableResource'));
    /** A context to run it in: a fake clock, timer, locks and broadcast channel; a worker's when `path` is given. */
    function context(path?: string, o: { on?: boolean } = { on: true }) {
      let now = 1_000;
      let tick: (() => void) | null = null;
      const posted: unknown[] = [];
      let onChannel: ((e: { data: unknown }) => void) | null = null;
      const granted: (() => void)[] = [];
      const g: Record<string, unknown> = {
        Date: { now: () => now },
        setInterval: (f: () => void) => ((tick = f), 1),
        clearInterval: () => void (tick = null),
        navigator: {
          locks: {
            // granted when the test says, as a lock another holds would be
            request: (_name: string, callback: (lock: unknown) => unknown) =>
              new Promise((resolve) => granted.push(() => resolve(callback('lock')))),
          },
        },
        BroadcastChannel: class {
          constructor(readonly name: string) {}
          set onmessage(f: (e: { data: unknown }) => void) {
            onChannel = f;
          }
          postMessage(m: unknown) {
            posted.push(m);
          }
        },
        ...(path ? { WorkerGlobalScope: class {}, self: { location: { pathname: path } } } : {}),
      };
      runInNewContext(code, g);
      if (o.on) runInNewContext('globalThis[Symbol.for("cinnabar.traceDetailed")](true)', g); // as the page turns it on
      const ring = runInNewContext('globalThis[Symbol.for("cinnabar.traceRing")]', g) as {
        name: string;
        detail: unknown;
      }[];
      return {
        g,
        ring,
        posted,
        granted,
        advance: (ms: number) => {
          now += ms;
          tick?.();
        },
        ask: (m: unknown) => onChannel?.({ data: m }),
      };
    }

    it('ADR 232 decision 5: off as it starts, a worker asking the page for the state; on by the channel it ticks and records, off it stops and forgets', () => {
      const db = context('/assets/Db.worker-abc.js', { on: false });
      expect(db.posted).toEqual([{ hello: 'database' }]);
      db.advance(7_000);
      expect(db.ring).toEqual([]); // no tick armed, nothing recorded
      db.ask({ detailed: true });
      db.advance(250);
      db.advance(7_000);
      expect(db.ring).toHaveLength(1);
      db.ask({ detailed: false });
      db.advance(7_000);
      expect(db.ring).toEqual([]);
    });

    it('names its context; records a gap of 400 ms or more in its ticks, with when it ended; a worker answers a collection with its ring', () => {
      const page = context();
      expect(runInNewContext('globalThis[Symbol.for("cinnabar.traceContext")]', page.g)).toBe('page');
      const db = context('/assets/Db.worker-abc.js');
      expect(runInNewContext('globalThis[Symbol.for("cinnabar.traceContext")]', db.g)).toBe('database');
      expect(
        runInNewContext('globalThis[Symbol.for("cinnabar.traceContext")]', context('/assets/Shared.worker-x.js').g),
      ).toBe('coordinator');
      db.advance(250);
      db.advance(7_000);
      expect(db.ring).toEqual([{ name: TRACE_NAMES.gap, detail: { in: 'database', at: 8_250, ms: 7_000 } }]);
      db.ask({ collect: 3 });
      expect(db.posted).toEqual([{ hello: 'database' }, { answer: 3, context: 'database', entries: db.ring }]);
      expect(page.posted).toEqual([]); // the page reads its own ring
      expect(TRACE_CHANNEL).toBe('cinnabar:trace');
    });

    it('times every lock it asks for: one granted 50 ms or later recorded, with its name and context; the callback’s answer returned', async () => {
      const c = context();
      const locks = (
        c.g.navigator as { locks: { request: (n: string, f: (l: unknown) => unknown) => Promise<unknown> } }
      ).locks;
      const quick = locks.request('quick', (l) => `ran with ${String(l)}`);
      c.granted.shift()!();
      expect(await quick).toBe('ran with lock');
      const held = locks.request('cinnabar:local-state', () => 'done');
      c.advance(1_000);
      c.granted.shift()!();
      expect(await held).toBe('done');
      expect(c.ring.filter((r) => r.name === TRACE_NAMES.lock)).toEqual([
        {
          name: TRACE_NAMES.lock,
          detail: { name: 'cinnabar:local-state', in: 'page', requestedAt: 1_000, grantedAt: 2_000 },
        },
      ]);
    });

    it('passes every form of a lock request through: options with a signal, `ifAvailable` with no lock, an abort’s rejection', async () => {
      const c = context();
      let seen: unknown[] = [];
      // the native request, as the browser's: options passed on, `ifAvailable` answering null, an aborted signal refusing
      (c.g.navigator as { locks: unknown }).locks = {
        request: (_name: string, ...rest: unknown[]) => {
          seen = rest.slice(0, -1);
          const callback = rest.at(-1) as (l: unknown) => unknown;
          const options = (rest.length > 1 ? rest[0] : {}) as { ifAvailable?: boolean; signal?: { aborted: boolean } };
          if (options.signal?.aborted) return Promise.reject(new Error('AbortError'));
          return Promise.resolve(callback(options.ifAvailable ? null : 'lock'));
        },
      };
      // the runtime runs once per context: run it again over the native request above
      runInNewContext(`delete globalThis[Symbol.for("cinnabar.trace")]`, c.g);
      runInNewContext(code, c.g);
      const locks = (c.g.navigator as { locks: { request: (...a: unknown[]) => Promise<unknown> } }).locks;
      const signal = { aborted: false };
      expect(await locks.request('a', { signal }, (l: unknown) => l)).toBe('lock');
      expect(seen).toEqual([{ signal }]);
      expect(await locks.request('b', { ifAvailable: true }, (l: unknown) => l)).toBeNull();
      await expect(locks.request('c', { signal: { aborted: true } }, () => 'never')).rejects.toThrow('AbortError');
    });

    it('a post stamps its message; a receipt records one delivered 100 ms or more after its stamp, in its context', () => {
      const c = context('/assets/Shared.worker-x.js');
      const [head] = stamp!.at.split('\n');
      const post = runInNewContext(
        `(() => { const native = { postMessage: (m) => sent.push(m) }; const disposables = { disposed: false }; const transfer = null;
          return (message) => { ${stamp!.with.slice(head!.length)}\n                    native.postMessage(message); }; })()`,
        Object.assign(c.g, { sent: [] as unknown[] }),
      ) as (m: Record<string, unknown>) => void;
      const message: Record<string, unknown> = { type: 'Query' };
      post(message);
      expect(message.cinnabarPostedAt).toBe(1_000);
      const handler = runInNewContext(
        `(() => { const native = {}; ${receipt!.with}\n }; return native.onmessage; })()`,
        c.g,
      ) as (e: { data: unknown }) => void;
      c.advance(50);
      handler({ data: { type: 'Query', cinnabarPostedAt: 1_000 } }); // 50 ms: not late
      c.advance(10_000);
      handler({ data: { type: 'Request', cinnabarPostedAt: 1_000 } });
      handler({ data: { type: 'Unstamped' } });
      expect(c.ring.filter((r) => r.name === TRACE_NAMES.delivered)).toEqual([
        {
          name: TRACE_NAMES.delivered,
          detail: { message: 'Request', to: 'coordinator', postedAt: 1_000, receivedAt: 11_050 },
        },
      ]);
    });
  });
});
