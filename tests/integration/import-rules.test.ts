import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cruise, type ICruiseResult } from 'dependency-cruiser';
import { describe, expect, it } from 'vitest';
import { isTestCode, REPO_ROOT } from '../../scripts/lib/paths';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// The import rules are dependency-cruiser's (`npm run lint:deps`, the stricter set in arch:check). These tests run the
// cruiser itself, with the repo's own configs, on a probe module, so a loosened rule, a widened allowlist or an exclude
// that hides a module fails here (R-199; review F1, F2 of ec218be: no hand model of how a rule matches).
type Config = { forbidden: unknown[]; options: Record<string, unknown> };
const loadConfig = async (file: string) => (await import(join(REPO_ROOT, file))).default as Config;
const lintDeps = await loadConfig('.dependency-cruiser.cjs');
const archDeps = await loadConfig('.dependency-cruiser.arch.mjs');

/** The probe's own imports that `config` refuses: `source` placed at `path` (dotted, which no glob reads; removed after). */
async function refusedImports(config: Config, path: string, source: string): Promise<string[]> {
  const dir = dirname(path)
    .split('/')
    .find((part) => part.startsWith('.')); // a dotted folder made for the probe
  mkdirSync(join(REPO_ROOT, dirname(path)), { recursive: true });
  writeFileSync(join(REPO_ROOT, path), source);
  try {
    const result = await cruise([path], {
      ...config.options,
      ruleSet: { forbidden: config.forbidden },
      validate: true,
    } as never);
    return (result.output as ICruiseResult).summary.violations
      .filter((v) => v.from === path)
      .map((v) => `${v.rule.name}: ${v.to}`)
      .sort();
  } finally {
    rmSync(join(REPO_ROOT, dir ? path.slice(0, path.indexOf(dir) + dir.length) : path), {
      recursive: true,
      force: true,
    });
  }
}

describe('what core may import', () => {
  it('[SYNC-01] core imports only the storage interface, never Evolu, a concrete adapter or a Node built-in', async () => {
    const source = [
      "import { readFileSync } from 'node:fs';",
      "import { createEvolu } from '@evolu/common';",
      "import { createSqliteAdapter } from '../../storage/src/sqlite-adapter';",
      "import type { StorageAdapter } from '../../storage/src/adapter';",
      "import { generateKeyBetween } from 'fractional-indexing';",
      "import * as chrono from 'chrono-node';",
      "import { parseFilter } from '@cinnabar/filter';",
      'export const x = [readFileSync, createEvolu, createSqliteAdapter, generateKeyBetween, chrono, parseFilter] as unknown as StorageAdapter;',
    ].join('\n');
    expect(await refusedImports(lintDeps, 'packages/core/src/.cruise-probe.ts', source)).toEqual([
      'core-allowed-deps: packages/storage/src/sqlite-adapter.ts',
      'core-npm-allowlist: fs',
      'core-npm-allowlist: node_modules/@evolu/common/dist/src/index.js',
    ]);
    // Tests, test helpers and the seed may use a concrete adapter (ADR 050).
    expect(
      await refusedImports(
        lintDeps,
        'packages/core/src/seed/.cruise-probe.ts',
        "import { createSqliteAdapter } from '../../../storage/src/sqlite-adapter';\nexport const x = createSqliteAdapter;",
      ),
    ).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'packages/core/package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies).some((d) => d.startsWith('@evolu/'))).toBe(false);
  });
});

describe('who may import test helpers (R-99)', () => {
  it(
    'a module may not import a test helper; a test file or another helper may',
    async () => {
      const probe = async (path: string, from: string) =>
        refusedImports(archDeps, path, `import * as t from '${from}';\nexport const x = t;`);
      expect(await probe('packages/core/src/.cruise-probe.ts', './testing')).toEqual([
        'test-helpers-only-in-tests: packages/core/src/testing.ts',
      ]);
      expect(await probe('apps/app/src/.cruise-probe.ts', './state/testing')).toEqual([
        'test-helpers-only-in-tests: apps/app/src/state/testing.ts',
      ]);
      expect(await probe('packages/core/src/.cruise-probe.test.ts', './testing')).toEqual([]);
      expect(await probe('apps/app/src/.cruise-probe/testing.ts', '../../../../packages/core/src/testing')).toEqual([]); // a helper's
      expect(await probe('apps/app/src/.cruise-probe/state.ts', '../../../../packages/core/src/testing')).toEqual([
        'test-helpers-only-in-tests: packages/core/src/testing.ts',
      ]);
    },
    scaledTimeout(30_000),
  ); // five runs of dependency-cruiser: 6.5 s at a full run's load timed out at 5 s (2026-11-14, twice), as the test below
});

describe('who may import a script (D11)', () => {
  it('product code imports none; a test that reads the repo may take the path classes', async () => {
    const probe = async (path: string) =>
      refusedImports(
        lintDeps,
        path,
        "import { isTestCode } from '../../../scripts/lib/paths';\nexport const x = isTestCode;",
      );
    expect(await probe('packages/core/src/.cruise-probe.ts')).toEqual([
      'product-never-imports-scripts: scripts/lib/paths.ts',
    ]);
    expect(await probe('packages/core/src/.cruise-probe.test.ts')).toEqual([]);
  });
});

describe('the UI changes data only through commands (R-187)', () => {
  it('[CMD-02] the app and the UI may not import a core operation; a test may, and core’s own entry point is theirs', async () => {
    const probe = async (path: string, from: string) =>
      refusedImports(lintDeps, path, `import * as o from '${from}';\nexport const x = o;`);
    expect(await probe('apps/app/src/.cruise-probe.ts', '../../../packages/core/src/operations/tasks')).toEqual([
      'ui-and-app-change-data-by-command: packages/core/src/operations/tasks.ts',
    ]);
    expect(await probe('packages/ui/src/.cruise-probe.ts', '../../core/src/operations/views')).toEqual([
      'ui-and-app-change-data-by-command: packages/core/src/operations/views.ts',
    ]);
    expect(await probe('apps/app/src/.cruise-probe.test.ts', '../../../packages/core/src/operations/tasks')).toEqual(
      [],
    );
    expect(await probe('apps/app/src/.cruise-probe.ts', '@cinnabar/core')).toEqual([]);
  });

  it('[AGENT-27] the agent may not import a core operation: its writes are core’s steps, run by the runner; a test may', async () => {
    const probe = async (path: string) =>
      refusedImports(
        lintDeps,
        path,
        "import * as o from '../../../packages/core/src/operations/tasks';\nexport const x = o;",
      );
    expect(await probe('apps/agent/src/.cruise-probe.ts')).toEqual([
      'agent-writes-through-runner: packages/core/src/operations/tasks.ts',
    ]);
    expect(await probe('apps/agent/src/.cruise-probe.test.ts')).toEqual([]);
  });

  it(
    '[CMD-02] [AGENT-27] what core’s entry points pass on from its operations are checks, which write nothing',
    async () => {
      // By identity, not by how index.ts writes it: a named re-export, `export *`, or one through another module (review F1 of 3d9e753).
      const index = (await import(join(REPO_ROOT, 'packages/core/src/index.ts'))) as Record<string, unknown>;
      const operations = new Map<unknown, string>();
      for (const f of globSync('packages/core/src/operations/*.ts', { cwd: REPO_ROOT }).filter((p) => !isTestCode(p))) {
        for (const [name, value] of Object.entries((await import(join(REPO_ROOT, f))) as Record<string, unknown>))
          if (typeof value === 'function') operations.set(value, name);
      }
      // the agent's entry point too, each on its own (a name both use can't hide one): what they pass on are checks alone
      const agent = (await import(join(REPO_ROOT, 'packages/core/src/agent/index.ts'))) as Record<string, unknown>;
      const passedBy = (entry: Record<string, unknown>) =>
        Object.entries(entry).flatMap(([name, value]) => (operations.has(value) ? [name] : []));
      const passed = passedBy(index);
      expect(passedBy(agent).filter((n) => !/Problems?$/.test(n))).toEqual([]);
      expect(passed).toContain('viewShapeProblem'); // the identity check sees a re-export
      expect(passed.filter((n) => !/Problems?$/.test(n))).toEqual([]);
    },
    scaledTimeout(30_000),
  );
});
