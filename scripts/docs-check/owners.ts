// docs:check's owner-map rule (Q84, R-186; ADR 133 decision 6): each entry point a row of docs/architecture.md §1
// names is declared in a file that row names, so a row can't go on naming a function that moved or was renamed.
// Pure: the entry point reads the files and prints.

/** A row of §1: its concept, the files and folders it names (anywhere in the row), and its entry points' names. */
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
/** A file or folder: a name with a slash, or a file name with an extension the repo's code uses. */
const isPath = (s: string) => /^[\w.@/*-]+$/.test(s) && (/^[\w.@-]+\//.test(s) || /\.(ts|vue|mjs|js|css|json|jsonc|rs)$/.test(s));
/** TypeScript's own words, which a row may quote (`unknown`, `readonly`) but no file declares. */
const TYPE_WORDS = new Set(['unknown', 'readonly', 'string', 'number', 'boolean', 'never', 'any', 'null', 'undefined']);
/** An entry point by name: an identifier, or a member (`registry.titleOf`), whose last part is checked; none for a word of TypeScript's. */
function entryName(s: string): string | undefined {
  const m = /^(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)$/.exec(s);
  return m && !TYPE_WORDS.has(s) ? m[1] : undefined;
}

/** §1's rows: the table lines between "## 1." and "## 2.", but each table's header and rule. */
export function ownerRows(architecture: string, isCommandId: (s: string) => boolean): OwnerRow[] {
  const start = architecture.indexOf('\n## 1.');
  const end = architecture.indexOf('\n## 2.', start);
  const lines = architecture.slice(start, end === -1 ? undefined : end).split('\n').filter((l) => l.startsWith('|'));
  return lines.flatMap((line) => {
    const [concept = '', owner = '', entries = '', guard = ''] = cells(line);
    if (concept === 'Concept' || /^-+$/.test(concept)) return [];
    const paths = [owner, entries, guard].flatMap(backticked).filter(isPath);
    // A slash-joined pair (`inheritedFieldsOf`/`…Names`) is two names; an elided one (`…Names`) isn't checked.
    // A command's id (`task.rename`) is the registry's, not a declaration; a path is a file, not a name.
    const names = backticked(entries).filter((s) => !isPath(s) && !isCommandId(s)).flatMap((s) => s.split('/')).flatMap((s) => entryName(s) ?? []);
    return [{ concept, paths, entries: [...new Set(names)] }];
  });
}

/** Whether `text` declares `name`: a function, variable, class, interface, type or enum; a member or property at a line's start; an export list. */
export function declares(text: string, name: string): boolean {
  const n = name.replace(/\$/g, '\\$');
  return [
    new RegExp(`\\b(function\\*?|const|let|var|class|interface|type|enum)\\s+${n}\\b`),
    // A property (`clock: Clock`) or a method whose body opens on its line (`titleOf(id) {`); a call (`f();`) is neither.
    new RegExp(`^\\s*(readonly\\s+|static\\s+|async\\s+|get\\s+|private\\s+|protected\\s+|public\\s+)*${n}\\s*\\??\\s*:`, 'm'),
    new RegExp(`^\\s*(static\\s+|async\\s+|get\\s+|private\\s+|protected\\s+|public\\s+)*${n}\\s*(<[^>]*>)?\\((?!.*=>).*\\)[^;]*\\{\\s*$`, 'm'), // a callback's `=> {` is a call's
    new RegExp(`\\bexport\\s*\\{[^}]*\\b${n}\\b[^}]*\\}`),
  ].some((re) => re.test(text));
}

/** The files at a path a row names: a folder's (`repairs/` anywhere in a path), a file's, a package's short form (`core/plural.ts`), or a bare file name's (`tx.ts`: every file of that name). */
export function filesAt(sources: readonly { path: string; content: string }[], path: string): string[] {
  const hits = path.endsWith('/') || path.endsWith('/**')
    ? sources.filter((f) => f.path.startsWith(path.replace(/\*+$/, '')) || f.path.includes(`/${path.replace(/\*+$/, '')}`))
    : sources.filter((f) => f.path === path || f.path.endsWith(`/${path}`) || f.path === path.replace(/^(\w+)\//, 'packages/$1/src/'));
  return hits.map((f) => f.content);
}

/**
 * Every entry point declared in none of its row's files. `files(path)` gives the text of each file at a path the row
 * names (a folder: every file in it; a bare file name: the repo's file of that name), none when it names nothing.
 */
export function ownerProblems(rows: readonly OwnerRow[], files: (path: string) => readonly string[]): string[] {
  return rows.flatMap((row) => {
    const texts = row.paths.flatMap(files);
    return row.entries.filter((e) => !texts.some((t) => declares(t, e))).map((e) => `docs/architecture.md §1 "${row.concept}": \`${e}\` is declared in none of the files the row names`);
  });
}
