import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { TRACE_NAMES } from '../../packages/storage/src/evolu/request-trace';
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
});
