import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

// [SYNC-01] is held by two dependency-cruiser rules (`npm run lint:deps`, R-199): core-allowed-deps (which packages core
// may import) and core-npm-allowlist (which npm modules). This test reads those rules as written and checks them on
// sample imports, so a rule loosened or a module added to its allowlist fails here, naming the spec rule.
type Rule = { name: string; from: { path: string; pathNot: string }; to: { path?: string; pathNot?: string; dependencyTypes?: string[] } };
const { forbidden } = (await import(join(REPO_ROOT, '.dependency-cruiser.cjs'))).default as { forbidden: Rule[] };
const rule = (name: string) => forbidden.find((r) => r.name === name) as Rule;

/** Whether `rule` refuses an import of `to` (of dependency-cruiser's `type`) from `from`. */
function refuses(r: Rule, from: string, to: string, type: string): boolean {
  if (!new RegExp(r.from.path).test(from) || new RegExp(r.from.pathNot).test(from)) return false;
  if (r.to.dependencyTypes && !r.to.dependencyTypes.includes(type)) return false;
  if (r.to.path && !new RegExp(r.to.path).test(to)) return false;
  return !(r.to.pathNot && new RegExp(r.to.pathNot).test(to));
}
const refused = (from: string, to: string, type = 'local') => [rule('core-allowed-deps'), rule('core-npm-allowlist')].some((r) => refuses(r, from, to, type));

describe('what core may import', () => {
  it('[SYNC-01] core imports only the storage interface, never Evolu, a concrete adapter or a Node built-in', () => {
    const core = 'packages/core/src/views.ts';
    expect(refused(core, 'packages/storage/src/adapter.ts')).toBe(false);
    expect(refused(core, 'packages/filter/src/index.ts')).toBe(false);
    expect(refused(core, 'node_modules/fractional-indexing/src/index.js', 'npm')).toBe(false);
    expect(refused(core, 'node_modules/chrono-node/dist/esm/index.js', 'npm')).toBe(false);
    expect(refused(core, 'packages/storage/src/evolu/adapter.ts')).toBe(true);
    expect(refused(core, 'packages/storage/src/sqlite-adapter.ts')).toBe(true);
    expect(refused(core, 'node_modules/@evolu/common/dist/src/index.js', 'npm')).toBe(true);
    expect(refused(core, 'fs', 'core')).toBe(true);
    // Tests, test helpers and the seed may use a concrete adapter (ADR 050).
    expect(refused('packages/core/src/testing.ts', 'packages/storage/src/sqlite-adapter.ts')).toBe(false);
    expect(refused('packages/core/src/seed/build.ts', 'node_modules/fast-check/lib/fast-check.js', 'npm-dev')).toBe(false);
    const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'packages/core/package.json'), 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).some((d) => d.startsWith('@evolu/'))).toBe(false);
  });
});
