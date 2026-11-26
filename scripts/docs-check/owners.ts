// docs:check's owner-map rules (ADR 133 decision 5): each entry point a row of docs/owners.md names is declared in a
// file that row names, so a row can't go on naming a function that moved or was renamed; and the reverse, every product
// module is named by some row (the owner, 2026-11-26), so a new module joins the map that tells where a concept lives.
// Pure: the entry point reads the files and prints.

import { isCode } from '../lib/paths';

/** A row of the owner map: its concept, the files and folders it names (anywhere in the row), and its entry points' names. */
export interface OwnerRow {
  concept: string;
  paths: string[];
  entries: string[];
}

/** A row's cells, split at the `|`s outside backticks. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cell = '';
  let quoted = false;
  for (const ch of line.trim().slice(1, -1)) {
    if (ch === '`') quoted = !quoted;
    if (ch === '|' && !quoted) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  return [...out, cell.trim()];
}

const backticked = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1] as string);
/** A file or folder: a name with a slash, or a file name with an extension the repo's code uses; not a package (`@evolu/common`). */
const isPath = (s: string) =>
  /^[\w./*-]+$/.test(s) && (/^[\w.-]+\//.test(s) || /\.(ts|vue|mjs|cjs|js|css|json|jsonc|rs|yml|md)$/.test(s));
/** TypeScript's own words, which a row may quote (`unknown`, `readonly`) but no file declares. */
const TYPE_WORDS = new Set(['unknown', 'readonly', 'string', 'number', 'boolean', 'never', 'any', 'null', 'undefined']);
/**
 * An entry point by name: an identifier, or a member (`registry.titleOf`), whose last part is checked; written as a call or
 * a generic (`useCommand().run`, `weekStart(ctx)`, `Changed<T>`), the name it starts with. None for a word of TypeScript's.
 */
function entryName(s: string): string | undefined {
  const called = /^([A-Za-z_$][\w$]*)\s*[(<]/.exec(s);
  if (called) return called[1];
  const m = /^(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)$/.exec(s);
  return m && !TYPE_WORDS.has(s) ? m[1] : undefined;
}

/** The owner map (ADR 134 decision 9: reference, outside the reading set). */
export const OWNER_MAP = 'docs/owners.md';

/** The owner map without its table: its rows' paths are `ownerProblems`' to check (it knows the forms a row writes), the rest is checked as any document's (R-258). */
export const outsideRows = (map: string): string =>
  map
    .split('\n')
    .filter((l) => !l.startsWith('|'))
    .join('\n');

/** The owner map's rows: its table lines, but each table's header and rule. */
export function ownerRows(map: string, isCommandId: (s: string) => boolean): OwnerRow[] {
  const lines = map.split('\n').filter((l) => l.startsWith('|'));
  return lines.flatMap((line) => {
    const [concept = '', owner = '', entries = '', guard = ''] = cells(line);
    if (concept === 'Concept' || /^-+$/.test(concept)) return [];
    const paths = [owner, entries, guard].flatMap(backticked).filter(isPath);
    // A slash-joined pair (`inheritedFieldsOf`/`…Names`) is two names; an elided one (`…Names`) isn't checked.
    // A command's id (`task.rename`) is the registry's, not a declaration; a path is a file, a package (`@evolu/common`) a package, not names.
    const names = backticked(entries)
      .filter((s) => !isPath(s) && !isCommandId(s) && !s.startsWith('@'))
      .flatMap((s) => s.split('/'))
      .flatMap((s) => entryName(s) ?? []);
    return [{ concept, paths, entries: [...new Set(names)] }];
  });
}

/**
 * Whether `text` declares `name`: a function, variable, class, interface, type or enum at a statement's start; a member
 * or property (`readonly clock: Clock;`, its line ending in `;`); a method whose body opens on its line; an export list.
 * An import (`import { type X }`), an object's key (`clock: x,`) and a call (`f();`, `f(function () {`) aren't.
 */
export function declares(text: string, name: string): boolean {
  const n = name.replace(/\$/g, '\\$');
  return [
    new RegExp(
      `^\\s*(export\\s+)?(default\\s+)?(declare\\s+)?(abstract\\s+)?(async\\s+)?(function\\*?|const|let|var|class|interface|type|enum)\\s+${n}\\b`,
      'm',
    ),
    new RegExp(
      `^\\s*(readonly\\s+|static\\s+|private\\s+|protected\\s+|public\\s+|override\\s+)*${n}\\s*\\??\\s*:.*;\\s*(//.*)?$`,
      'm',
    ),
    new RegExp(
      `^\\s*(static\\s+|async\\s+|get\\s+|private\\s+|protected\\s+|public\\s+)*${n}\\s*(<[^>]*>)?\\((?!.*(=>|\\bfunction\\b)).*\\)[^;]*\\{\\s*$`,
      'm',
    ), // a callback's `=> {` or `function () {` is a call's
    new RegExp(`\\bexport\\s*\\{[^}]*\\b${n}\\b[^}]*\\}`),
    new RegExp(
      `^\\s*(pub(\\([a-z]+\\))?\\s+)?(async\\s+)?(fn|const|static|struct|enum|mod|trait|type)\\s+${n}\\b`,
      'm',
    ), // the shell's Rust (R-497)
  ].some((re) => re.test(text));
}

/** The files at a path a row names: a folder's (`repairs/` anywhere in a path), a file's, a package's short form (`core/plural.ts`), or a bare file name's (`tx.ts`: every file of that name). */
export function filesAt<F extends { path: string }>(sources: readonly F[], path: string): F[] {
  const folder = path.replace(/\*+$/, '');
  return path.endsWith('/') || path.endsWith('/**')
    ? sources.filter((f) => f.path.startsWith(folder) || f.path.includes(`/${folder}`))
    : sources.filter(
        (f) =>
          f.path === path || f.path.endsWith(`/${path}`) || f.path === path.replace(/^(\w+)\//, 'packages/$1/src/'),
      );
}

/**
 * Every path a row names that matches no file (`exists`: a full path, a folder, `core/…` or a bare file name, the
 * forms `filesAt` reads), and every entry point declared in none of the row's files (`files(path)`: their texts).
 */
export function ownerProblems(
  rows: readonly OwnerRow[],
  at: { files: (path: string) => readonly string[]; exists: (path: string) => boolean },
): string[] {
  return rows.flatMap((row) => [
    ...row.paths.filter((p) => !at.exists(p)).map((p) => `${OWNER_MAP} "${row.concept}": \`${p}\` matches no file`),
    ...row.entries
      .filter((e) => !row.paths.flatMap(at.files).some((t) => declares(t, e)))
      .map((e) => `${OWNER_MAP} "${row.concept}": \`${e}\` is declared in none of the files the row names`),
  ]);
}

/**
 * A product module the reverse rule reads: product code (`isCode`: no test, story or test support) that is a `.ts` or
 * `.vue` file under an app's or a package's `src`, but type declarations. The Rust shell and the scripts are outside it.
 */
const isProductModule = (path: string): boolean =>
  isCode(path) && /^(apps|packages)\/[^/]+\/src\/.*\.(ts|vue)$/.test(path) && !path.endsWith('.d.ts');

/**
 * The modules a row's path names, for the reverse rule: `filesAt`'s, but a bare file name (`tags.ts`) names a module
 * only while one module has that name, so a row meaning one file can't stand for its namesakes.
 */
function modulesNamed<F extends { path: string }>(modules: readonly F[], path: string): F[] {
  const found = filesAt(modules, path);
  return !path.includes('/') && found.length > 1 ? [] : found;
}

/** The product modules no row needs to name, each with its reason: a package's barrel re-exports what its rows name. */
export const UNNAMED_MODULES: Readonly<Record<string, string>> = {
  'packages/core/src/index.ts': 'the package barrel: re-exports modules the rows name',
  'packages/filter/src/index.ts': 'the package barrel: re-exports modules the rows name',
  'packages/storage/src/index.ts': 'the package barrel: re-exports modules the rows name',
  'packages/ui/src/logic/index.ts': 'the ui logic barrel: re-exports modules the rows name',
};

/**
 * Every product module among `tracked` that no row's paths name (in the forms `modulesNamed` reads) and `unnamed` doesn't
 * excuse; and every excuse that no longer holds: its file gone, or named by a row after all.
 */
export function unnamedModuleProblems(
  rows: readonly OwnerRow[],
  tracked: readonly string[],
  unnamed: Readonly<Record<string, string>>,
): string[] {
  const modules = tracked.filter(isProductModule).map((path) => ({ path }));
  const named = new Set(rows.flatMap((row) => row.paths.flatMap((p) => modulesNamed(modules, p).map((f) => f.path))));
  return [
    ...modules
      .filter((m) => !named.has(m.path) && !(m.path in unnamed))
      .map((m) => `${OWNER_MAP}: \`${m.path}\` is named by no row: add it to its concept's row, or a row for it`),
    ...Object.keys(unnamed)
      .filter((p) => !modules.some((m) => m.path === p) || named.has(p))
      .map(
        (p) =>
          `${OWNER_MAP}: \`${p}\` is excused as unnamed but is ${named.has(p) ? 'named by a row' : 'no product module'}`,
      ),
  ];
}
