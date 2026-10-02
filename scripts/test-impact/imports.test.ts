import { describe, expect, it } from 'vitest';
import { nodeClosure, resolveImport, runtimeImports } from './imports';

// ADR 058: what a spec loads in Node. Spec IDs don't apply (it's tooling); the ADR is the reference.

describe('the modules a file loads when it runs (ADR 058)', () => {
  it('static imports, re-exports, side-effect imports and literal dynamic imports', () => {
    const text = [
      "import { a } from './a';", "import b from './b';", "import * as c from './c';", "import './d';",
      "export { e } from './e';", "export * from './f';", "const g = await import('./g');",
    ].join('\n');
    expect(runtimeImports({ name: 'x.ts', text })).toEqual(['./a', './b', './c', './d', './e', './f', './g']);
  });

  it('leaves out what the compiler erases: type-only imports and re-exports', () => {
    const text = [
      "import type { A } from './a';", "import { type B } from './b';", "export type { C } from './c';", "export { type D } from './d';",
      "import { type E, e } from './e';", // one value name keeps it
    ].join('\n');
    expect(runtimeImports({ name: 'x.ts', text })).toEqual(['./e']);
  });

  it("a load it can't name throws rather than drop a file (review F1): a computed dynamic import, a require", () => {
    expect(() => runtimeImports({ name: 'x.ts', text: 'const a = 1;\nawait import(`./${name}`);' })).toThrow('x.ts:2: a load whose module');
    expect(() => runtimeImports({ name: 'x.ts', text: "const fs = require('node:fs');" })).toThrow('x.ts:1');
    expect(runtimeImports({ name: 'x.ts', text: "const s = 'require(x)'; obj.require('y');" })).toEqual([]); // not a load
  });
});

describe('resolving a module name to a repo file (ADR 058)', () => {
  const files = new Set(['tests/e2e/support/rows.ts', 'packages/core/src/seed/index.ts', 'packages/filter/src/generated/parser.js', 'packages/core/src/x.ts']);
  const o = { exports: { '@cinnabar/core/seed': 'packages/core/src/seed/index.ts' }, exists: (p: string) => files.has(p) };

  it('relative names with or without an extension, a folder index, a .js name for a .ts file, and workspace exports', () => {
    expect(resolveImport('tests/e2e/x.spec.ts', './support/rows', o)).toBe('tests/e2e/support/rows.ts');
    expect(resolveImport('packages/core/src/a.ts', './seed', o)).toBe('packages/core/src/seed/index.ts');
    expect(resolveImport('packages/filter/src/parse.ts', './generated/parser', o)).toBe('packages/filter/src/generated/parser.js');
    expect(resolveImport('packages/core/src/a.ts', './x.js', o)).toBe('packages/core/src/x.ts');
    expect(resolveImport('apps/app/src/a.ts', '@cinnabar/core/seed', o)).toBe('packages/core/src/seed/index.ts');
  });

  it('a dependency outside the repo is null (package.json and the lock file are shared ground)', () => {
    expect(resolveImport('x.ts', '@playwright/test', o)).toBeNull();
    expect(resolveImport('x.ts', 'node:fs', o)).toBeNull();
  });

  it("a name it can't resolve throws, so a file can't drop out of a closure silently", () => {
    expect(() => resolveImport('tests/e2e/x.spec.ts', './support/gone', o)).toThrow("can't find ./support/gone");
    expect(() => resolveImport('x.ts', '@cinnabar/core/nope', o)).toThrow("isn't an export");
  });
});

describe('the files a spec loads in Node (ADR 058)', () => {
  const src: Record<string, string> = {
    'tests/e2e/a.spec.ts': "import { row } from './support/rows';\nimport { pin } from './support/entry';\nimport type { T } from '../../apps/app/src/dev';",
    'tests/e2e/support/entry.ts': "import { row } from './rows';\nimport { expect } from '@playwright/test';",
    'tests/e2e/support/rows.ts': "import { entry } from './entry';\nimport { f } from '../../../packages/core/src/f';", // a cycle
    'packages/core/src/f.ts': "import './styles.css';",
    'packages/core/src/styles.css': '@import "x.ts";',
    'apps/app/src/dev.ts': '',
  };
  const o = { exports: {}, exists: (p: string) => p in src, read: (p: string) => src[p] as string };

  it('follows imports through helpers into product code, once each, without the entry, type imports or what a non-.ts file names', () => {
    expect(nodeClosure('tests/e2e/a.spec.ts', o)).toEqual(['packages/core/src/f.ts', 'packages/core/src/styles.css', 'tests/e2e/support/entry.ts', 'tests/e2e/support/rows.ts']);
  });
});
