import { describe, expect, it } from 'vitest';
import { declares, filesAt, outsideRows, ownerProblems, ownerRows } from './owners';

// Q84, R-186: each entry point a row of the owner map (`docs/owners.md`) names is declared in a file the row names.

const map = (...rows: string[]) =>
  [
    '# Who owns what',
    '',
    '## Domain',
    '',
    '| Concept | Owner | Entry points | Guard |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n');
const isCommand = (s: string) => s === 'task.rename';

describe('docs:check: the owner map’s entry points (Q84)', () => {
  it('reads each row of the owner map: its paths from every cell, its entry points by name', () => {
    const [row] = ownerRows(
      map(
        '| Clock | `packages/core/src/clock.ts` | `ctx.clock` (`context.ts`), `a`/`b`, `…Names`, `task.rename`, `unknown`, `@evolu/common`, `Changed<T>`, `useCommand().run`, `weekStart(ctx)`, `x|y` | `clock-zone`, `repairs/**` |',
      ),
      isCommand,
    );
    expect(row).toEqual({
      concept: 'Clock',
      paths: ['packages/core/src/clock.ts', 'context.ts', 'repairs/**'],
      entries: ['clock', 'a', 'b', 'Changed', 'useCommand', 'weekStart'],
    }); // a call or a generic: the name it starts with
    expect(ownerRows(map(), isCommand)).toEqual([]); // the header and its rule aren't rows
  });

  it('catches a name that moved, or that no file of the row declares', () => {
    const rows = ownerRows(map('| Toasts | `toast.ts` | `createToasts`, `TOAST_MS` | — |'), isCommand);
    const files = (p: string) =>
      p === 'toast.ts' ? ['export function createToasts() {}\nconst x = TOAST_MS; // used, not declared'] : [];
    expect(ownerProblems(rows, { files, exists: () => true })).toEqual([
      'docs/owners.md "Toasts": `TOAST_MS` is declared in none of the files the row names',
    ]);
  });

  it('catches a path the row names that matches no file', () => {
    const rows = ownerRows(map('| Menus | `ui/components/Gone.vue`, `toast.ts` | — | — |'), isCommand);
    expect(ownerProblems(rows, { files: () => [], exists: (p) => p === 'toast.ts' })).toEqual([
      'docs/owners.md "Menus": `ui/components/Gone.vue` matches no file',
    ]);
  });

  it('lets through every form a declaration takes', () => {
    const forms: [string, string][] = [
      ['f', 'export async function f() {}'],
      ['g', 'function* g() {}'],
      ['C', 'export const C = 1;'],
      ['l', 'let l = 2;'],
      ['K', 'export class K {}'],
      ['I', 'export interface I {}'],
      ['T', 'type T = string;'],
      ['E', 'enum E {}'],
      ['titleOf', '  titleOf(id: string) {'],
      ['clock', '  readonly clock: Clock;'],
      ['logger', '  logger?: Logger; // the default'],
      ['fields', '  fields: Partial<Record<A, B>>;'],
      ['inTx', 'export { inTx, other } from "./tx";'],
      ['$x', 'const $x = 1;'],
      ['A', 'export abstract class A {}'],
      // the shell's Rust, each form its sources use (R-497)
      ['file', 'pub fn file(app: &tauri::AppHandle) {'],
      ['log', 'fn log() {'],
      ['save', 'async fn save() {'],
      ['k', '  pub(crate) fn k() {'],
      ['LIMIT', 'const LIMIT: usize = 50;'],
      ['LOG', 'static LOG: Mutex<()> = Mutex::new(());'],
      ['Offers', 'struct Offers {'],
      ['phrase', 'mod phrase {'],
      ['Os', 'type Os = &str;'],
    ];
    for (const [name, text] of forms) expect(declares(text, name), `${name}: ${text}`).toBe(true);
    for (const [name, text] of [
      ['f', 'f();'],
      ['f', '  f(a, () => {'],
      ['f', '  f(function () {'],
      ['C', 'return C + 1;'],
      ['f', 'const ff = 1;'],
      ['X', "import { type X } from './x';"],
      ['clock', '  clock: deviceClock(),'],
      ['file', '  crate::shell_files::file(app, "x")'],
    ] as const)
      expect(declares(text, name), `${name}: ${text}`).toBe(false);
  });

  it('finds a row’s files by full path, by a folder anywhere in a path, and by a bare file name', () => {
    const sources = [
      { path: 'packages/core/src/tx.ts', content: 'tx' },
      { path: 'packages/core/src/repairs/orphans.ts', content: 'orphans' },
      { path: 'packages/core/src/ctx.ts', content: 'ctx' },
    ];
    const at = (p: string) => filesAt(sources, p).map((f) => f.content);
    expect(at('packages/core/src/tx.ts')).toEqual(['tx']);
    expect(at('tx.ts')).toEqual(['tx']); // not ctx.ts
    expect(at('repairs/')).toEqual(['orphans']);
    expect(at('packages/core/src/repairs/**')).toEqual(['orphans']);
    expect(at('core/ctx.ts')).toEqual(['ctx']); // packages/core/src/ctx.ts, as the arch test reads it
    expect(at('gone.ts')).toEqual([]);
    expect(at('core/gone.ts')).toEqual([]);
    expect(at('gone/')).toEqual([]);
  });
});

describe('docs:check: the owner map’s paths, checked once (R-258)', () => {
  it('[ADR 134] its rows are ownerProblems’ to check; the text outside them is checked as any document’s', () => {
    const map =
      'See `docs/architecture.md`.\n\n| Concept | Owner |\n|---|---|\n| Dates | `core/dates.ts` |\nGuards in `scripts/arch/`.';
    expect(outsideRows(map)).toBe('See `docs/architecture.md`.\n\nGuards in `scripts/arch/`.');
  });
});
