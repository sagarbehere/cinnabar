import { describe, expect, it } from 'vitest';
import { declares, filesAt, ownerProblems, ownerRows } from './owners';

// Q84, R-186: each entry point a §1 row names is declared in a file the row names.

const map = (...rows: string[]) => ['# Architecture', '', '## 1. Who owns what', '', '| Concept | Owner | Entry points | Guard |', '|---|---|---|---|', ...rows, '', '## 2. Layers', '| Not | a | §1 | row |'].join('\n');
const isCommand = (s: string) => s === 'task.rename';

describe('docs:check: the owner map’s entry points (Q84)', () => {
  it('reads each §1 row: its paths from every cell, its entry points by name', () => {
    const [row] = ownerRows(map('| Clock | `packages/core/src/clock.ts` | `ctx.clock` (`context.ts`), `a`/`b`, `…Names`, `task.rename`, `unknown`, `Changed<T>`, `x|y` | `clock-zone`, `repairs/**` |'), isCommand);
    expect(row).toEqual({ concept: 'Clock', paths: ['packages/core/src/clock.ts', 'context.ts', 'repairs/**'], entries: ['clock', 'a', 'b'] });
    expect(ownerRows(map(), isCommand)).toEqual([]); // the header and its rule aren't rows; §2 isn't read
  });

  it('catches a name that moved, or that no file of the row declares', () => {
    const rows = ownerRows(map('| Toasts | `toast.ts` | `createToasts`, `TOAST_MS` | — |'), isCommand);
    const files = (p: string) => (p === 'toast.ts' ? ['export function createToasts() {}\nconst x = TOAST_MS; // used, not declared'] : []);
    expect(ownerProblems(rows, files)).toEqual(['docs/architecture.md §1 "Toasts": `TOAST_MS` is declared in none of the files the row names']);
  });

  it('lets through every form a declaration takes', () => {
    const forms: [string, string][] = [
      ['f', 'export async function f() {}'], ['g', 'function* g() {}'], ['C', 'export const C = 1;'], ['l', 'let l = 2;'], ['K', 'export class K {}'],
      ['I', 'export interface I {}'], ['T', 'type T = string;'], ['E', 'enum E {}'], ['titleOf', '  titleOf(id: string) {'], ['clock', '  readonly clock: Clock;'],
      ['logger', '  logger?: Logger;'], ['inTx', 'export { inTx, other } from "./tx";'], ['$x', 'const $x = 1;'],
    ];
    for (const [name, text] of forms) expect(declares(text, name), `${name}: ${text}`).toBe(true);
    for (const [name, text] of [['f', 'f();'], ['f', '  f(a, () => {'], ['C', 'return C + 1;'], ['f', 'const ff = 1;']] as const) expect(declares(text, name), `${name}: ${text}`).toBe(false);
  });

  it('finds a row’s files by full path, by a folder anywhere in a path, and by a bare file name', () => {
    const sources = [{ path: 'packages/core/src/tx.ts', content: 'tx' }, { path: 'packages/core/src/repairs/orphans.ts', content: 'orphans' }, { path: 'packages/core/src/ctx.ts', content: 'ctx' }];
    expect(filesAt(sources, 'packages/core/src/tx.ts')).toEqual(['tx']);
    expect(filesAt(sources, 'tx.ts')).toEqual(['tx']); // not ctx.ts
    expect(filesAt(sources, 'repairs/')).toEqual(['orphans']);
    expect(filesAt(sources, 'packages/core/src/repairs/**')).toEqual(['orphans']);
    expect(filesAt(sources, 'core/ctx.ts')).toEqual(['ctx']); // packages/core/src/ctx.ts, as the arch test reads it
    expect(filesAt(sources, 'gone.ts')).toEqual([]);
  });
});
