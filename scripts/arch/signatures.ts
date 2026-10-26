/**
 * Ownership signatures (ADR 046, docs/owners.md, docs/architecture.md §3): code patterns that may appear only
 * in the module that owns their concept. Each names its owner, so the failure message says where the
 * code should go. A line can carry a reasoned exception: `// arch-exception(<id>): <why>` on the line
 * itself or the line above.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_FIELDS } from '../../packages/filter/src/fields';
import { isTestCode, REPO_ROOT, STORIES, TEST_FILES, TESTS_TS } from '../lib/paths';
import { CHECKER, COMPONENTS, EVERYTHING, PRODUCT, type Signature } from './scopes';
import { TEST_SIGNATURES } from './test-signatures';

export { CHECKER, EXCLUDED, type Signature } from './scopes';


/** The first part of every command id (a test checks it against the registry, so a new area is covered). */
export const COMMAND_AREAS = ['task', 'view', 'trash', 'help', 'edit', 'selection', 'settings', 'palette', 'detail', 'pane', 'tag', 'tree', 'data', 'property', 'group', 'sync', 'app'];

/**
 * Built-in field names that are also ordinary words in code (`title`, `notes`, `status`, `tags`, `depth`: a
 * DOM title, a tree's depth, a task's status in a union of states), so a list of them is no list of fields.
 */
const COMMON_WORD_FIELDS = new Set(['title', 'notes', 'status', 'tags', 'depth']);

/**
 * R-01, R-119, ADR 134: the built-in fields, read from the catalogue at check time (`BUILTIN_FIELDS`), so a field
 * added later is guarded from its first line; less the ones above.
 */
const FIELD = `(${BUILTIN_FIELDS.map((f) => f.name).filter((n) => !COMMON_WORD_FIELDS.has(n)).join('|')})`;
/** The common words among the fields, for the forms that still mark a list of fields (R-159). */
const COMMON = `(${[...COMMON_WORD_FIELDS].join('|')})`;

/**
 * R-124: every repair, read from what its modules export (`packages/core/src/repairs/`, `cycles.ts`), so a
 * repair added later is guarded from its first line, and a `repair…` helper elsewhere (`repairNote`) isn't one.
 */
const REPAIRS = ['packages/core/src/cycles.ts', ...readdirSync(join(REPO_ROOT, 'packages/core/src/repairs')).map((f) => `packages/core/src/repairs/${f}`).filter((f) => f.endsWith('.ts') && !isTestCode(f))]
  .flatMap((f) => [...readFileSync(join(REPO_ROOT, f), 'utf8').matchAll(/^export (?:async )?function (repair\w+)/gm)].map((m) => m[1] as string));



/** A doc-comment opener: two stars, then neither a third star (a banner) nor a slash (an empty comment). */
const DOC_OPENER = /^\/\*\*(?![*/])/;

interface CommentState {
  /** The comment being read, if any: whether it's a doc comment opened at the start of its line. */
  open: { doc: boolean } | null;
  /** The last comment closed: on which line, and whether it was such a doc comment with nothing after it. */
  closed: { line: number; doc: boolean } | null;
  quote: string | null;
}

/** Reads one character of `line` at `k`; returns how many characters it consumed. */
function step(st: CommentState, line: string, j: number, k: number): number {
  const rest = line.slice(k);
  if (st.open) {
    if (!rest.startsWith('*/')) return 1;
    st.closed = { line: j, doc: st.open.doc && line.slice(k + 2).trim() === '' };
    st.open = null;
    return 2;
  }
  if (st.quote) {
    if (line[k] === '\\') return 2;
    if (line[k] === st.quote) st.quote = null;
    return 1;
  }
  if (rest.startsWith('//')) return line.length - k;
  if (rest.startsWith('/*')) {
    st.open = { doc: DOC_OPENER.test(rest) && line.slice(0, k).trim() === '' };
    return 2;
  }
  if (`'"\``.includes(line[k] as string)) st.quote = line[k] as string;
  return 1;
}

/** The comments above line `i`: the last one closed, and whether one is still open. */
function commentsAbove(lines: readonly string[], i: number): CommentState {
  const st: CommentState = { open: null, closed: null, quote: null };
  for (let j = 0; j < i; j++) {
    const line = lines[j] as string;
    st.quote = null;
    for (let k = 0; k < line.length; ) k += step(st, line, j, k);
  }
  return st;
}

/**
 * `detached-doc-comment`: code after a doc comment with only blank lines between, unless that comment is the
 * file's header: the comment of a declaration removed or replaced, left above the next one (four times on
 * 2026-10-17; `stacked-doc-comment` sees it only when the next declaration has a comment of its own).
 */
function afterDetachedDocComment(lines: readonly string[], i: number): boolean {
  const st = commentsAbove(lines, i);
  if (st.closed === null || !st.closed.doc || st.open !== null || st.closed.line >= i - 1) return false;
  return lines.slice(st.closed.line + 1, i).every((l) => l.trim() === '') && !isFileHeader(lines, st.closed.line);
}

/**
 * Whether line `i` comes straight after a doc comment: reading the file forward (skipping strings and
 * line comments), the comment that closes on the line before was opened by a doc-comment opener at
 * the start of its line, and nothing follows the close. License headers, eslint-disable comments,
 * banners and comments after code don't count.
 */
function afterDocComment(lines: readonly string[], i: number): boolean {
  const st = commentsAbove(lines, i);
  if (st.closed === null || !st.closed.doc || st.open !== null) return false;
  if (st.closed.line === i - 1) return true;
  // With only blank lines between: an orphan left by a deletion (found 2026-10-11), unless the earlier one is
  // the file's header (the first thing in the file, describing the module).
  const blanksBetween = lines.slice(st.closed.line + 1, i).every((l) => l.trim() === '');
  return blanksBetween && !isFileHeader(lines, st.closed.line);
}

/**
 * `timer-literal`: a timer's delay written as a number, on one line (`setTimeout(fn, 500)`) or as the
 * line that closes a callback spread over lines (`}, 120);`) when a timer starts within 40 lines above.
 * A delay of 0 only yields, so it is no timing (R-14).
 */
function timerDelay(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  return TIMER_START.test(line) || TIMER_START.test(lines.slice(Math.max(0, i - 40), i).join('\n'));
}
const TIMER_START = /\bset(?:Timeout|Interval)\(/;

/**
 * `relative-path` (R-238): a file call handed a constant (`readFileSync(BASELINE)`) is a hit only when the file declares that
 * constant as a relative path literal (`const BASELINE = 'tests/…'`), not as `join(REPO_ROOT, …)`.
 */
function relativeConstant(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  const name = /\b(?:readFileSync|writeFileSync|appendFileSync|existsSync|readdirSync|statSync|rmSync|mkdirSync|unlinkSync|renameSync)\(\s*([A-Z][A-Z0-9_]*)\s*[,)]/.exec(line)?.[1];
  if (!name) return true; // the literal forms need no context
  return new RegExp(`\\bconst ${name}\\s*=\\s*['"\`](?!/)`).test(lines.join('\n'));
}

/** `danger-by-hand`: an id compared anywhere, or a `danger` class inside a CommandButton or ConfirmButton tag that opened on this line or up to ten lines above. */
function dangerByHand(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  if (/\bdanger\s*:\s*[\w.]+\s*===?\s*['"]/.test(line)) return true;
  const before = [...lines.slice(Math.max(0, i - 10), i), line.slice(0, line.search(/\bdanger\b/))].join('\n');
  return /<(?:CommandButton|ConfirmButton)\b[^<>]*$/.test(before.slice(before.lastIndexOf('<')));
}

/**
 * [SYNC-22] reka-ui's parts that add a style element at run time (a `style` Primitive, or its Splitter's cursor style).
 * `arch.test.ts` derives the same list from `node_modules/reka-ui/dist`, so an upgrade that adds one fails there.
 */
export const REKA_STYLE_PARTS = ['ComboboxViewport', 'ScrollAreaViewport', 'SelectViewport', 'SplitterGroup', 'Viewport'];
const kebab = (name: string) => name.replace(/[A-Z]/g, (c, i: number) => `${i ? '-' : ''}${c.toLowerCase()}`);
function rekaStyleParts(parts: readonly string[]): RegExp {
  const names = parts.join('|');
  const tag = `<(?:${names}|${parts.map(kebab).join('|')})\\b`;
  const braced = `\\{[^}]*\\b(?:${names})\\b[^}]*\\}`;
  const importLine = `^\\s*(?:[A-Z]\\w*\\s*,\\s*)*(?:${names})\\s*,?\\s*(?:[A-Z]\\w*\\s*,?\\s*)*$`;
  return new RegExp(`${tag}|${braced}|${importLine}`);
}
/** The first part of a command id, as a regex group (`(?:task|view|…)\.`). */
const COMMAND_ID = `(?:${COMMAND_AREAS.join('|')})\\.`;

/** `catch-to-fallback`: a `.catch(` given an arrow function (its parameter, if any, in group 1). */
const CATCH_ARROW = /\.catch\(\s*(?:async\s+)?(?:\(\s*([A-Za-z_$][\w$]*)?\s*(?::[^)]*)?\)|([A-Za-z_$][\w$]*))\s*=>/;

/** Lines read for a handler's body: a longer one should be a named function. */
const CATCH_BODY_LINES = 15;

/**
 * `catch-to-fallback`: the handler drops the error: no parameter, or one its body never names. The body is read
 * from the arrow to the `.catch(`'s closing parenthesis (up to `CATCH_BODY_LINES` lines on).
 */
function catchDropsError(lines: readonly string[], i: number): boolean {
  const line = lines[i] as string;
  const m = CATCH_ARROW.exec(line);
  if (m === null) return false;
  const param = m[1] ?? m[2];
  if (param === undefined) return true;
  const text = [line.slice(m.index + m[0].length), ...lines.slice(i + 1, i + 1 + CATCH_BODY_LINES)].join('\n');
  let depth = 1;
  let end = text.length;
  for (let k = 0; k < text.length; k++) {
    if (text[k] === '(') depth++;
    else if (text[k] === ')' && --depth === 0) {
      end = k;
      break;
    }
  }
  return !new RegExp(`(?<![\\w$.])${param.replace(/\$/g, '\\$')}(?![\\w$])`).test(text.slice(0, end));
}

/** Whether the comment ending on line `end` opens the file: nothing but it before line `end`, starting at the first non-blank line. */
function isFileHeader(lines: readonly string[], end: number): boolean {
  const first = lines.findIndex((l) => l.trim() !== '');
  return first >= 0 && (lines[first] as string).trim().startsWith('/**') && lines.slice(first, end).every((l) => !l.includes('*/'));
}

export const SIGNATURES: Signature[] = [
  { id: 'locale-date-format', pattern: /\.toLocale(Date|Time)?String\(/, scope: PRODUCT, allowed: [], owner: 'the date formatters in packages/ui/src/logic/format.ts' },
  // ADR 053: one serial queue. A promise chain reassigned to itself (`queue = queue.then(…)`) is a second one.
  { id: 'hand-made-queue', pattern: /(?<![\w$.])([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*=\s*\1\.then\(/, scope: PRODUCT, allowed: ['apps/app/src/runner.ts'], owner: 'enqueue() in apps/app/src/runner.ts (ADR 053)' },
  {
    // ADR 134 (R-04): an instant read, or a time zone asked of the host, outside the Clock and the date formatters.
    id: 'clock-zone', pattern: /\bIntl\.DateTimeFormat\b|\bDate\.parse\(|\.getTimezoneOffset\(/, scope: PRODUCT,
    allowed: ['packages/core/src/clock.ts', 'packages/ui/src/logic/format.ts'],
    owner: 'ctx.clock, localIsoDate / localTimeOfDay / dayStartIn in packages/core/src/clock.ts; formatAgo and the formatters in packages/ui/src/logic/format.ts',
  },
  // §3, ADR 134: text compares in plain character order, as SQLite does; `localeCompare` orders by the host's locale.
  { id: 'locale-compare', pattern: /\.localeCompare\(/, scope: PRODUCT, allowed: [], owner: 'ordinal(a, b) in packages/filter/src/text-order.ts (R-60)' },
  { id: 'clock-now', pattern: /\bDate\.now\(\)/, scope: PRODUCT, allowed: ['packages/core/src/clock.ts', 'packages/ui/src/logic/timing.ts'], owner: 'ctx.clock (core Clock) or a timing.ts helper' },
  {
    id: 'clock-new-date', pattern: /\bnew Date\(/, scope: PRODUCT,
    allowed: ['packages/core/src/clock.ts', 'packages/core/src/dates.ts', 'packages/filter/src/dates.ts', 'packages/ui/src/logic/format.ts', 'packages/ui/src/logic/timing.ts'],
    owner: 'the Clock for now/today, filter/src/dates.ts for arithmetic, ui/logic/format.ts for display',
  },
  {
    // R-01, ADR 068: which built-in fields are dates, flags or inheritable, and what they're called, come from the catalogue.
    id: 'builtin-field-list',
    // A list, a union, a test of two by `||` or `&&`, a tuple's first item (`['do_date', ['do'], 'date']`), a label map,
    // a labelled tuple (`['do_date', 'Do date']`), a list of tuples (`['do_date', 'do'], ['due_date', 'due']`).
    pattern: new RegExp([
      `'${FIELD}'\\s*(,|\\|\\|?)\\s*'${FIELD}'`,
      `[!=]== '${FIELD}'\\s*(\\|\\||&&)\\s*[\\w.]+ [!=]== '${FIELD}'`,
      `\\[\\s*'${FIELD}'\\s*,\\s*(\\[|'[A-Z])`,
      `\\[\\s*'${FIELD}'\\s*,[^\\]]*\\]\\s*,\\s*\\[\\s*'${FIELD}'`,
      `\\b${FIELD}:\\s*'[A-Z]`,
      // R-159: the common words, which alone may name other things, in a run of three or beside a catalogue list.
      `'${COMMON}'\\s*,\\s*'${COMMON}'\\s*,\\s*'${COMMON}'`,
      `'${COMMON}'\\s*,\\s*\\.\\.\\.[A-Z]+_FIELDS\\b`,
      `\\.\\.\\.[A-Z]+_FIELDS\\s*,\\s*'${COMMON}'`,
    ].join('|')),
    scope: PRODUCT, allowed: ['packages/filter/src/fields.ts'],
    owner: 'the field catalogue in packages/filter/src/fields.ts (DATE_FIELDS, FLAG_FIELDS, INHERITABLE_FIELDS, builtinField(…).label)',
  },
  {
    // R-08: SQL is scanned in one place; storage keeps its splitter, checked against the same corpus.
    id: 'sql-tokeniser', pattern: /(===|!==|case)\s*("'"|'\\''|'"'|"\\"")/, scope: PRODUCT,
    allowed: ['packages/filter/src/sql.ts', 'packages/storage/src/evolu/sql-parts.ts'], owner: 'scanSql in packages/filter/src/sql.ts',
  },
  { id: 'raw-sql-string-search', pattern: /JSON\.stringify\([^)]*\)\.includes\(/, scope: PRODUCT, allowed: [], owner: 'hasRawSql / foldFilter in packages/filter' },
  { id: 'order-key-generation', pattern: /\bgenerate(N)?Keys?Between\b/, scope: PRODUCT, allowed: ['packages/core/src/ordering.ts'], owner: 'keyBetween / appendKey in packages/core/src/ordering.ts' },
  {
    // ADR 082: a task's lifecycle columns are written as one set, and read with one precedence, both in lifecycle.ts.
    // R-84: `isDeleted` too, for the tables without a Trash (`deleted`, `revived`); `Tx` writes it on an insert.
    id: 'lifecycle-write', pattern: /\b(deleted_at|purged_at)\s*:(?!\s*string\b)|\bisDeleted\s*:(?!\s*(?:number|boolean)\b)/, scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/lifecycle.ts', 'packages/core/src/tx.ts'], owner: 'trashed / purged / deleted / revived / removedForGood in packages/core/src/lifecycle.ts',
  },
  {
    id: 'status-read', pattern: /\bstatus\s*(?:=\s*'|<>|IS\b|(?:NOT\s+)?IN\s*\()/, scope: ['packages/core/src/**/*.ts', 'packages/storage/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/status.ts'], owner: 'statusIs / readStatus / strayStatus / statusOf in packages/core/src/status.ts (ADR 113)',
  },
  {
    id: 'lifecycle-read', pattern: /\bpurged_at\s+IS\b|\.purged_at\s*(\?|!=|==)|\bisDeleted\s*(IS(\s+NOT)?\b|!==?|===?|=)\s*\d/, scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/lifecycle.ts'], owner: 'taskIs / lifecycleOf / notDeleted / isLiveRow in packages/core/src/lifecycle.ts',
  },
  {
    // R-13: a suffix (`n === 1 ? '' : 's'`), a whole word (`n === 1 ? 'task' : 'tasks'`, either order), or a count
    // written straight into text before a counted word (`${n} tasks`, `{{ n }} tasks`). The counted words are a closed list
    // and a pair is one word: an open one would flag every `=== 1 ? 'a' : 'b'` (`isDeleted === 1 ? 'trash' : 'live'`). A new
    // counted noun joins the list when it is first written.
    id: 'hand-written-plural',
    pattern: new RegExp([
      String.raw`[!=]==?\s*1\s*\?\s*(''|'s'|"")\s*:\s*('s'|''|"s")`,
      String.raw`===?\s*1\s*\?\s*(['"])(\w+)\3\s*:\s*(['"])\4s\5`,
      String.raw`!==?\s*1\s*\?\s*(['"])(\w+)s\6\s*:\s*(['"])\7\8`,
      String.raw`(\$\{[^}]+\}|\}\})\s+(tasks?|subtasks?|items?|views?|values?|options?|properties|tags?|rows?)\b`,
    ].join('|')),
    scope: PRODUCT, allowed: ['packages/core/src/plural.ts'], owner: 'plural() in packages/core/src/plural.ts',
  },
  {
    // R-09: a recursive walk of the task tree written by hand. Walks are built by walkDown/walkUp (or openBelowCte, query.ts' open
    // tasks below a root, built by walkDown; R-61), or are tasks_v's.
    id: 'tree-walk',
    pattern: /WITH RECURSIVE(?!\s*\$\{(walkDown|walkUp|tasksViewCtes|openBelowCte)\()|UNION(\s+ALL)?\s+SELECT.*parent_id/,
    scope: PRODUCT, allowed: ['packages/core/src/tree.ts', 'packages/core/src/tasks-view.ts'],
    owner: 'walkDown/walkUp in packages/core/src/tree.ts (R-09)',
  },
  { id: 'iso-date-regex', pattern: /\\d\{4\}-\\d\{2\}-\\d\{2\}/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts'], owner: 'isIsoDate in packages/filter/src/dates.ts' },
  {
    id: 'hand-written-ordinal', pattern: /[<>]\s*[\w.$'"\])]+\s*\?\s*(?:-1(?!\d)|1\s*:\s*-1(?!\d))|^\s*\?\s*-1(?!\d)/, scope: PRODUCT, allowed: ['packages/filter/src/text-order.ts'],
    owner: 'ordinal in packages/filter/src/text-order.ts (plain order, as SQLite compares values of one type; R-60)',
  },
  {
    // R-65, ADR 132: one way to keep text for screen readers only; Reka's VisuallyHidden sets aria-hidden, which silences it.
    id: 'visually-hidden-by-hand', pattern: /clip-path:\s*inset\(50%\)|\bclip:\s*rect\(|\bVisuallyHidden\b/, scope: PRODUCT, allowed: [],
    owner: 'the .visually-hidden class in packages/ui/src/styles/app.css',
  },
  {
    // R-62: a type's words are one list (Q52); another map writes a type's name as a type's value, on any line of it. R-135: and a
    // property's stored type shown as it is (`hint: x.type`, `{{ p.type }}`, `${p.type}` in a message), which reads "multi_select".
    id: 'type-word-list', pattern: /\bmulti_select:\s*['"]multi[- ]select|\bboolean:\s*['"](?:yes ?\/ ?no|checkbox)|\blong_text:\s*['"]long text|\b(?:hint|label|title):\s*\w+\.type\s*[,}]|\{\{\s*\w+\.type\s*\}\}|\$\{\s*\w+\.type\s*\}/i, scope: PRODUCT, allowed: ['packages/filter/src/fields.ts'],
    owner: 'typeLabel(type, form) in packages/filter/src/fields.ts ([PROP-25])',
  },
  {
    // R-63: the duration example and "Not a …" words are core's (values.ts) and the filter's (durations.ts). R-133 (Q71): and the
    // rule editor's old words for them, "Enter a number", "Enter a duration", "is not an option of".
    id: 'value-words', pattern: /15m, 1h 30m|such as 45m|['"`]Not (?:a (?:duration|number|value it can hold)|yes or no)\b|Enter a (?:number|duration)\b|\bis(?: not|n[’']t) an option of\b/, scope: PRODUCT, allowed: ['packages/core/src/values.ts', 'packages/filter/src/durations.ts'],
    owner: 'DURATION_EXAMPLE, notAValue, notAValueNote and notAnOption in packages/core/src/values.ts ([PROP-20])',
  },
  {
    // R-67: a written-out key is decoded by keyOfFor alone; whether a command destroys, by the registry alone.
    id: 'key-or-danger-by-hand', pattern: /startsWith\(\s*['"]keys:['"]\s*\)|\?\.danger\s*===\s*true/, scope: PRODUCT,
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/core/src/commands/registry.ts'],
    owner: 'keyOfFor in packages/ui/src/logic/key-hints.ts; registry.dangerOf in packages/core/src/commands/registry.ts',
  },
  { id: 'weekday-names', pattern: /['"](Mon|Sun)(day)?['"]\s*,\s*['"](Tue|Mon)(sday|day)?['"]|WEEKDAY_NAMES\.map\(/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts'], owner: 'WEEKDAY_NAMES in packages/filter/src/dates.ts' },
  {
    id: 'default-chips', pattern: /\.(filter|some|find|every)\(\(?\w+\)?\s*=>\s*!?\w+\.show_as_chip\b/, scope: PRODUCT, allowed: ['packages/core/src/view-chips.ts'],
    owner: 'defaultChips and viewChips in packages/core/src/view-chips.ts (ADR 100)',
  },
  { id: 'month-names', pattern: /['"]Jan(uary)?['"]\s*,\s*['"]Feb/, scope: PRODUCT, allowed: ['packages/filter/src/dates.ts', 'packages/ui/src/logic/format.ts'], owner: 'month names in packages/ui/src/logic/format.ts' },
  {
    id: 'evolu-system-column', pattern: /\b(ownerId|createdAt|updatedAt)\b/,
    scope: ['packages/core/src/**/*.{ts,vue}', 'packages/filter/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'], allowed: [],
    owner: "the storage's declared columns (StorageAdapter.columns, ADR 057)",
  },
  {
    id: 'repair-outside-maintenance', pattern: new RegExp(`\\b(?:${REPAIRS.join('|')})\\(`), scope: PRODUCT,
    allowed: ['packages/core/src/maintenance.ts', 'packages/core/src/cycles.ts', 'packages/core/src/repairs/**'],
    owner: 'maintenance() in packages/core/src/maintenance.ts (ADR 057: never inside a refresh)',
  },
  {
    // R-85 (Q46): `Tx` signs every write to a signed table with the context's device, so no call site writes it.
    id: 'hand-signed-write', pattern: /\bupdated_by\s*:/, scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/tx.ts'], owner: '`Tx` (packages/core/src/tx.ts): `signed` on every write, `touch` for a row signed alone',
  },
  {
    // [DATA-40] ADR 087 decision 6: a multi-select's value is its rows; one writer keeps them exact, and one reader per job.
    id: 'task-option-table', pattern: /\b(?:FROM|JOIN|INTO|UPDATE)\s+task_option\b|['"]task_option['"]/, scope: PRODUCT,
    allowed: ['packages/core/src/task-options.ts', 'packages/core/src/tasks-view.ts', 'packages/storage/src/adapter.ts'],
    owner: 'writeOptionRows, optionLists and deleteOptionRows in packages/core/src/task-options.ts; storedValues in packages/core/src/properties.ts for a task’s stored value',
  },
  {
    // B-51: a group grown by copying its array for each item it gains costs the square of its size (157 ms of a view's open at 10,000 tasks).
    id: 'quadratic-group', pattern: /\[\s*\.\.\.\s*\(?\s*[\w$.]+(?:\?\.)?\.get\(/, scope: [...PRODUCT, 'scripts/**/*.{ts,mjs}', TESTS_TS], includeTests: true,
    allowed: [...CHECKER], owner: 'groupBy in packages/core/src/group-by.ts (one pass, no copies)',
  },
  { id: 'storage-outside-core', pattern: /\bstorage\??\.(query|mutate)\b/, scope: ['apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'], allowed: [], owner: 'a core function (the app and the UI never run SQL)' },
  {
    id: 'own-column-in-ui', pattern: /__(?:own|from)\b|\b(?:own|from)Column\b/, scope: ['apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'], allowed: [],
    owner: 'ownValues/holdsOwn/inheritedFrom in packages/core/src/own-values.ts (ADR 075, R-59: what a task holds itself, and where an inherited value comes from, are core’s meaning)',
  },
  {
    id: 'core-write-in-ui', pattern: /\b[a-z]\w*Tx\b/, scope: ['apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'], allowed: [],
    owner: 'a command in packages/core/src/commands/defaults.ts; a preview asks core (e.g. previewRowEdit in packages/core/src/row-edit.ts, ADR 075)',
  },
  {
    // R-55, docs/architecture.md §4 rule 8: an id derived from a string is a formula, permanent once synced.
    id: 'id-formula', pattern: /\b(?:create)?[iI]dFromString\b/, scope: PRODUCT, allowed: ['packages/core/src/ids.ts', 'packages/storage/src/adapter.ts', 'packages/storage/src/sqlite-adapter.ts', 'packages/storage/src/evolu/adapter.ts'],
    owner: 'a function in packages/core/src/ids.ts (R-55)',
  },
  {
    // ADR 077: a command reaches a write through a core operation, which holds the domain rules. A plain
    // rule since unit (e4): the count reached zero, so the baseline holds none and any occurrence fails.
    id: 'tx-call-in-command', pattern: /\b(?!inTx\b)[a-z]\w*Tx\s*\(|\btx\.(?:insert|update|upsert|upsertKnown)\s*\(/, scope: ['packages/core/src/commands/**/*.ts'], allowed: [],
    owner: 'an operation in packages/core/src/operations/ (ADR 077)',
  },
  {
    // R-08: what a filter names is read from its leaves by one walk; code that needs what the groups mean
    // (evaluating, inverting, validating a group) walks the tree itself.
    id: 'filter-leaf-walk', pattern: /\.(?:all|any)\.(?:some|every|flatMap|filter|forEach)\(/, scope: PRODUCT,
    allowed: ['packages/filter/src/ast.ts', 'packages/filter/src/evaluate.ts', 'packages/filter/src/invert.ts', 'packages/filter/src/validate.ts'],
    owner: 'filterLeaves / mapFilterLeaves in packages/filter/src/ast.ts (R-08)',
  },
  {
    // R-71: the idiom, or a name written into SQL in plain double quotes after a keyword (`SELECT "${key}"`).
    id: 'sql-ident-quote', pattern: /replace\(\/"\/g,\s*'""'\)|\b(?:SELECT|FROM|JOIN|BY|AS|ON|WHERE|AND|OR)\s+"\$\{/, scope: PRODUCT, allowed: ['packages/filter/src/compile.ts'],
    owner: 'quoteIdent in packages/filter/src/compile.ts (R-08)',
  },
  {
    // R-71: the idiom, or a value written into SQL in plain single quotes (`= '${id}'`, `IN ('${a}'`).
    id: 'sql-literal-quote', pattern: /replace\(\/'\/g,\s*"''"\)|(?:=|\bIN\b|\bLIKE\b|\bWHEN\b|\bTHEN\b|[(,])\s*'\$\{/, scope: PRODUCT, allowed: ['packages/filter/src/compile.ts'],
    owner: 'quoteLiteral in packages/filter/src/compile.ts, or a bound parameter where the SQL takes one (R-71)',
  },
  { id: 'literal-property-key', pattern: /['"]priority['"]/, scope: PRODUCT, allowed: ['packages/core/src/property-for-p.ts'], owner: 'propertyForP (packages/core/src/property-for-p.ts): the property P sets (Q18), its read-time default the one place a key is named' },
  {
    // [DATA-09] ADR 091: this device's label is read from its LocalState (deviceLabel), the reserved ones are named in app-info.ts;
    // a label written out (quoted, or as a device's value) would sign writes with a name nobody chose.
    id: 'literal-device-label', pattern: /(?<!=)['"](?:hermes|repair|mac-studio)['"]|\bdevice\s*:\s*(['"`])[^'"`]*\1\s*[,}]/, scope: PRODUCT, allowed: ['packages/core/src/app-info.ts'],
    owner: 'deviceLabel/renameDevice in packages/core/src/device.ts; AGENT_DEVICE and REPAIR_DEVICE in packages/core/src/app-info.ts',
  },
  {
    // [SYNC-21] ADR 140: the recovery phrase is read and kept in one place, which picks the Keychain or localStorage.
    id: 'phrase-store', pattern: /cinnabar:owner|['"`](?:read|keep)_phrase['"`]/, scope: PRODUCT, allowed: ['apps/app/src/account-key.ts'],
    owner: 'devicePhrases in apps/app/src/account-key.ts, used by openStorage and joinAccount',
  },
  // R-138: the browser's platform is read once, by platformName (userAgent, touch points); navigator.platform is deprecated, and
  // a second reading once classed the keys and the device differently.
  { id: 'navigator-platform', pattern: /\bnavigator\.platform\b/, scope: PRODUCT, allowed: [], owner: 'platformName and keyPlatform in packages/core/src/device.ts' },
  // R-237: the browser's user agent is read once, in App.vue, and handed on with the platform (`browserHost`'s `browser`).
  { id: 'user-agent-read-twice', pattern: /\b(?:navigator|nav)\.userAgent\b/, scope: PRODUCT, allowed: ['apps/app/src/App.vue'], owner: 'the user agent App.vue reads once, handed on (platformName, browserHost)' },
  // R-214 (R-138 again): the one reading is App.vue's; everything else takes its answer (the key platform, the device's name, the Safari tab).
  { id: 'platform-read-twice', pattern: /\bplatformName\(/, scope: PRODUCT, allowed: ['packages/core/src/device.ts', 'apps/app/src/App.vue'], owner: 'the platform App.vue reads once with platformName, handed on (keyPlatform, deviceLabel, browserHost)' },
  { id: 'literal-key-glyph', pattern: /[⌘⇧⌥⏎⌫⎋]/, scope: [...COMPONENTS, ...STORIES], includeTests: true, allowed: [], owner: 'formatKeys / the key-hint helper, from the command registry' },
  { id: 'timer-literal', pattern: /\bset(?:Timeout|Interval)\(.*,\s*[1-9][\d_]*\s*\)|^\s*\}\)?\s*,\s*[1-9][\d_]*\s*\);?\s*$/, context: timerDelay, scope: PRODUCT, allowed: ['packages/ui/src/logic/timing.ts'], owner: 'a named constant in packages/ui/src/logic/timing.ts' },
  // R-154: a component's wait is a rule to test with fake timers: it lives in ui's logic, on injected `Timers`.
  { id: 'timer-in-component', pattern: /\bset(?:Timeout|Interval)\(/, scope: ['packages/ui/src/components/**/*.vue'], allowed: [], owner: 'packages/ui/src/logic/click-intent.ts and its like, on Timers from packages/ui/src/logic/timing.ts' },
  // ADR 052, ADR 134: a `.catch` whose handler drops the error (no parameter, or one the handler never reads) hides it.
  { id: 'catch-to-fallback', pattern: CATCH_ARROW, context: catchDropsError, scope: [...PRODUCT, 'scripts/**/*.{ts,mjs}'], allowed: [], owner: 'report() for errors; an explicit check (e.g. viewNeedsRepair) for expected cases' },
  {
    // A list of ids, or (ADR 134) one id compared (`id === 'task.delete'`, either side): behaviour keyed by a command's id.
    id: 'command-id-list', pattern: new RegExp([
      `(?:new Set\\(\\[|\\.includes\\(|\\[)\\s*'${COMMAND_ID}[\\w.]+'(?:\\s+as\\s+const)?\\s*,\\s*'${COMMAND_ID}`,
      `[!=]==?\\s*(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\1`,
      `(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\2\\s*[!=]==?`,
      // R-134: a list of one id, or one written `as const` (`['view.restoreTask' as const]`); not an index (`CommandArgs['task.x']`).
      `(?<![\\w)\\]])\\[\\s*(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\3(?:\\s+as\\s+const)?\\s*\\]`,
    ].join('|')),
    // Product code but the registry's own folder (packages/core/src/commands/), where a command's metadata is defined.
    scope: ['apps/*/src/**/*.{ts,vue}', 'packages/!(core)/src/**/*.{ts,vue}', 'packages/core/src/*.ts', 'packages/core/src/!(commands)/**/*.ts'], allowed: [],
    owner: "the command's own metadata (screen, lingers) in packages/core/src/commands/defaults.ts (ADR 064)",
  },
  {
    // ADR 101: a command's key read by its id beside a click that may run another; `useKeyHint` takes only `keys:…` (its type).
    id: 'hint-with-command', pattern: new RegExp(`\\bkeyOf\\(\\s*['"](?:${COMMAND_AREAS.join('|')})\\.`),
    scope: PRODUCT, allowed: ['packages/ui/src/components/CommandButton.vue'],
    owner: 'CommandButton.vue: the tooltip and the click from one command id (ADR 101)',
  },
  {
    // ADR 102: a key handled outside the scope stack, with its own stopPropagation contract; App.vue holds the one listener.
    id: 'key-handler', pattern: /@key(?:down|press)\b|v-on:key(?:down|press)\b|addEventListener\(\s*['"]key(?:down|press)['"]|\bonKeyStroke\(|\buseEventListener\([^;]*['"]key(?:down|press)['"]|\.onkey(?:down|press)\s*=|\bonKey(?:down|press)\s*:/,
    scope: PRODUCT, allowed: ['apps/app/src/App.vue'],
    owner: 'a scope: useKeymap / useFieldKeys / useEnterKey in packages/ui/src/logic/keymap.ts (ADR 102)',
  },
  {
    // R-26: a right-click or dropdown menu built from the library's parts instead of the one ContextMenu.
    id: 'menu-parts', pattern: /\b(?:ContextMenu|DropdownMenu|Menubar)(?:Root|Content|Item|Trigger|Portal)\b/,
    scope: COMPONENTS, allowed: ['packages/ui/src/components/ContextMenu.vue'],
    owner: 'ContextMenu.vue, with items from the store (R-26)',
  },
  {
    // [SYNC-18] [SYNC-22] A reka-ui part that adds a style element at run time, which the built app's policy
    // (`style-src 'self'`) refuses; the development server's allows it, so only the built app would show the fault
    // (review F3 of f309408). Its name in an import (one line or a line of a longer one) or a tag (either case), not prose.
    id: 'reka-style-element', pattern: rekaStyleParts(REKA_STYLE_PARTS),
    scope: COMPONENTS, allowed: [],
    owner: 'the component’s own markup, styled in its stylesheet (Combobox.vue’s .pk-viewport)',
  },
  {
    // R-26: an on/off switch drawn by hand (its role, its CSS class, or the library's parts) instead of Switch.vue.
    id: 'switch-by-hand', pattern: /role=["']switch["']|^\s*\.switch\b|\bSwitch(?:Root|Thumb)\b/,
    scope: COMPONENTS, allowed: ['packages/ui/src/components/Switch.vue'],
    owner: 'Switch.vue (R-26)',
  },
  {
    // ADR 104: a control's destructive look written by its caller (a `danger` class on a CommandButton or
    // ConfirmButton tag, whose attributes may span lines; or `danger` chosen by comparing an id) instead of its command's `danger`.
    id: 'danger-by-hand', pattern: /\bclass=["'][^"']*\bdanger\b|:class="[^"]*\bdanger\b|\bdanger\s*:\s*[\w.]+\s*===?\s*['"]/, context: dangerByHand,
    scope: COMPONENTS, allowed: ['packages/ui/src/components/CommandButton.vue', 'packages/ui/src/components/ConfirmButton.vue'],
    owner: 'the command\'s `danger` (ADR 104), read by CommandButton and ConfirmButton',
  },
  { id: 'store-state-assignment', pattern: /\bstore!?\.state\.[\w.?]+\s*=(?!=)/, scope: ['apps/*/src/**/*.vue'], allowed: [], owner: 'a store action or a command' },
  {
    // ADR 165 (review F1 of 5ba686f): a key shown by formatting one written out (a literal, or the `ESCAPE`/`ENTER` constants)
    // instead of the key a keymap or a command declares. Forms: `formatKeys('Escape', …)`, `formatKeys(ESCAPE, …)`.
    id: 'key-written-out', pattern: /\bformatKeys\(\s*(?:['"`]|ESCAPE\b|ENTER\b)/, scope: ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'], allowed: [],
    owner: 'the declared key: `keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`)` in the app, or useKeyText(KEYMAP.entry) in ui (packages/core/src/commands/keymaps.ts)',
  },
  {
    // R-281: a key formatted beside the one formatter (`keyOfFor`, gated by [UI-86]'s glyphs; Help's `helpKeysFor`, by design not):
    // a second formatter shows a key after a touch. Form: any call of core's `formatKeys` in ui or the app.
    id: 'format-keys-outside-owner', pattern: /\bformatKeys\(/, scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts'],
    owner: 'the store\'s `keyOf` / `KEY_OF` (`keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`)`), or `useKeyText` in ui (packages/ui/src/logic/key-hints.ts)',
  },
  {
    // ADR 165 (R-132): a key shown in the registry's notation, for keys data declares and binds itself: a question's choice
    // letter; every other hint names its declared key (`useKeyHint`, `useKeyText` take a `ScopedKey`). [UI-86] It gives nothing
    // after a touch, so Help's pages take `useHelpKeys` (signature `help-keys`).
    id: 'key-notation', pattern: /\buseKeyNotation\b/, scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/ui/src/components/ConfirmDialog.vue'],
    owner: 'useKeyHint / useKeyText with the declared key (`VIEW_EDITOR_KEYS.save`) from packages/core/src/commands/keymaps.ts',
  },
  {
    // [UI-86] D78 (review F1 of 274add6): keys shown whatever the input, for Help's pages alone (help content's `{keys:…}`);
    // anywhere else a key would stay after a touch.
    id: 'help-keys', pattern: /\buseHelpKeys\b/, scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/ui/src/components/HelpText.vue'],
    owner: 'useKeyText / useKeyHint, which follow the glyphs (packages/ui/src/logic/key-hints.ts)',
  },
  {
    // R-160: the store's members only tests read sit under `testing` (the open view, the click guard, the editor opened as a job);
    // product code reads the rest of the surface. Forms: `store.testing`, `store!.testing`. Not seen: a destructured `testing`, or the
    // store reached under another name (the end-to-end helpers' `__cinnabar`, which read none of these).
    id: 'store-testing-in-product', pattern: /\bstore!?\.testing\b/, scope: ['apps/*/src/**/*.{ts,vue}'], allowed: [],
    owner: 'the store surface product code reads (`state`, the actions, `run`); `testing` is for tests and `apps/app/src/state/testing.ts`',
  },
  {
    // ADR 164 (R-148): a store action that only runs a command; its control runs the command itself (`CommandButton`, `CommandSwitch`,
    // `useCommand().run`). The forms: `name: (…) => d.run(…)`, `d.runControl(…)`, `void d.run(…)`, and `d.runThen(…, {})` with no handler
    // (a `runThen` whose handler puts an error under a field is that field's action). Not seen: a block body that only awaits a run.
    // And in a component of the app, a handler that runs a command it names (`@x="… store.run('…'`); a menu or the palette handing
    // over a chosen id (`(id) => store.run(id)`) isn't one. Not seen: a command chosen by a conditional (`store.run(x ? 'a' : 'b')`)
    // or a handler written over several lines. And a `const` arrow that only runs a command it names (`const save = (…) => run('task.rename', …)`,
    // R-213); one handing over an id it was given (`const again = (id) => run(id, …)`) isn't one.
    id: 'command-wrapper-action', pattern: /^\s*[\w$]+:\s*(?:async\s+)?\([^)]*\)\s*=>\s*(?:void\s+)?d\.(?:run(?:Control)?\(|runThen\([^;]*,\s*\{\s*\}\s*\))|@[\w-]+="[^"]*\bstore!?\.run\('|^\s*(?:const|let)\s+[\w$]+\s*=\s*(?:async\s+)?\([^)]*\)\s*(?::\s*[^=]+)?=>\s*(?:void\s+)?(?:d\.)?(?:run(?:Control)?\('|runThen\('[^;]*,\s*\{\s*\}\s*\))/,
    scope: ['apps/*/src/state/**/*.ts', 'apps/*/src/**/*.vue'], allowed: [],
    owner: 'the control runs its command: CommandButton, CommandSwitch, or useCommand().run with its value (ADR 164)',
  },
  {
    // R-227 (R-151): "Its … isn’t readable." is worded once, by `unreadableText` (json.ts), which words a plural too.
    id: 'unreadable-words', pattern: /\bIts \w+ (?:isn|aren)[’']t readable/, scope: ['packages/core/src/**/*.ts'], allowed: ['packages/core/src/json.ts'],
    owner: 'unreadableText(column, number) in packages/core/src/json.ts (R-151, R-227)',
  },
  {
    // R-228: a command that needs the open view is made with `viewCommand` (kit.ts), whose `when` and `run` see the view as there; never
    // `ctx.view as View`, `ctx.view?.id ?? null` (which would mean a new view) or `onlyWhen((ctx) => ctx.view !== undefined, …)` (review F1 of 08ee85d). A command that works with or without a view
    // (`ctx.view?.id` handed on as it is) isn't one.
    id: 'view-read-unchecked', pattern: /\bctx\.view\s+as\b|\bctx\.view\?\.id\s*\?\?\s*null\b|\bonlyWhen\(\s*\(ctx\)\s*=>\s*ctx\.view\s*!==\s*undefined\b/, scope: ['packages/core/src/commands/**/*.ts'], allowed: [],
    owner: 'viewCommand (packages/core/src/commands/kit.ts): the command is offered only with a view open, and its run gets it typed (R-228)',
  },
  {
    // ADR 125 (R-113): a command on one property definition takes its id; a key is a value sync can change or share.
    id: 'property-command-by-key', pattern: /\bkey\??:\s*string\b/, scope: ['packages/core/src/commands/**/*.ts'], allowed: [], // R-127: every command, its arguments' types (`args.ts`) too
    owner: 'the property\'s id in the command\'s arguments (ADR 125); keys only where a person types one (`propertyByKey(schema, key, { flagged })` in query.ts)',
  },
  {
    // R-136 (lesson 3): a property is looked up in core's owner, which tolerates one gone (`findProperty`,
    // `findPropertyByKey`) or throws (`propertyById`, `propertyByKey`); never a `.find` written over the properties.
    // The forms: `x.properties.find((p) => p.key === k)`, `allProperties(schema).find((p) => p.id === id)`, and `.some` alike.
    id: 'property-lookup', pattern: /(?:\b(?:properties|flagged|hidden)|allProperties\([^)]*\))\s*\.(?:find|some|filter|findIndex|every)\(\s*\(?(\w+)\)?\s*=>\s*\1\.(?:id|key)\s*===/, // R-236: .filter, and the flagged and hidden lists too
    scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'], allowed: ['packages/core/src/query.ts'], // ui too (R-215): filter's findField there
    owner: 'findProperty, findPropertyByKey (and propertyById, propertyByKey) in packages/core/src/query.ts',
  },
  {
    // R-128 (ADR 126 decision 4): two values are the same by value, whatever their key order: `sameJson` (`sameValue`
    // for a stored cell), never their JSON text compared. Every form found: both sides, one side, a literal text.
    id: 'json-equality', pattern: /JSON\.stringify\([^;]*?\)\s*[!=]==?|[!=]==?\s*JSON\.stringify\(/, scope: PRODUCT, allowed: ['packages/core/src/json.ts'],
    owner: 'sameJson in packages/core/src/json.ts (exported from @cinnabar/core); sameValue in packages/core/src/tx.ts for a stored cell',
  },
  {
    // B-01 (lesson 5): a string becomes a property's id or key only where one is decoded or created; elsewhere it
    // comes from a property (`p.id`, `p.key`), and text a person types reaches one through `propertyByKey`.
    // Every form that makes one: a call (`asPropId(x)`, `.map(asPropId)`), a cast (`as PropId`; only `null as PropId | null`,
    // which types an empty start, is let through), a call's type argument (`read<PropId>(`).
    id: 'prop-brand', pattern: /\basProp(?:Id|Key)\s*[()]|\bas\s+Prop(?:Id|Key)\b(?<!\bnull\s+as\s+Prop(?:Id|Key)(?=\s*\|\s*null\b))|<\s*Prop(?:Id|Key)\b[^>]*>\s*\(/, scope: PRODUCT,
    allowed: ['packages/filter/src/fields.ts', 'packages/core/src/query.ts', 'packages/core/src/operations/properties.ts', 'packages/core/src/settings.ts'],
    owner: 'decodeProperty in packages/core/src/query.ts (a stored row), createProperty in packages/core/src/operations/properties.ts (a new id), readPBinding in packages/core/src/settings.ts (a stored setting)',
  },
  {
    // ADR 138 decision 2 (lesson 4): an editor's save takes a `Changed` patch, which only the two diffs make. Every form
    // that makes one: `asChanged` named at all (a call, `.map(asChanged)`, an import, an alias, a reference), a cast
    // (`as Changed<…>`, `<Changed<…>>x`), a call's type argument (`read<Changed<…>>(`). Blind spot: a cast through
    // `never` or `any`, which no brand survives.
    id: 'changed-brand', pattern: /\basChanged\b|\bas\s+Changed\b|(?<![\w$])<\s*Changed\b|<\s*Changed\b[^>]*>+\s*\(/, scope: PRODUCT,
    allowed: ['packages/core/src/changed.ts', 'packages/ui/src/logic/view-editor.ts', 'packages/ui/src/logic/quick-entry.ts'],
    owner: 'changedFields in packages/ui/src/logic/view-editor.ts (a view\'s save), rowEditOf in packages/ui/src/logic/quick-entry.ts (a row edit\'s save)',
  },
  {
    // ADR 127 (R-77): a screen takes the list's place, and the list comes back, only through screens.ts. Blind spot: a
    // write that doesn't spell `state.screen =` (an aliased state, `Object.assign(state, { screen })`).
    id: 'screen-assignment', pattern: /\bstate\.screen\s*=(?!=)/, scope: ['apps/*/src/**/*.{ts,vue}'], allowed: ['apps/app/src/state/screens.ts'],
    owner: 'showScreen(screen) / toList() in apps/app/src/state/screens.ts (ADR 127)',
  },
  { id: 'git-outside-lib', pattern: /\b(execFileSync|execFile|spawnSync|spawn|execSync|exec)\(\s*['"`]git\b/, scope: ['scripts/**/*.{ts,mjs}', TESTS_TS], allowed: ['scripts/lib/git.ts', ...CHECKER], owner: 'git() in scripts/lib/git.ts', includeTests: true },
  // ADR 119: filter text is edited by filter only (`formatConditionValue`, `readConditionValue`, `formatFilter`'s `symbols`).
  // One line only: text assigned to a name first and edited later isn't seen (named in ADR 119's Built section).
  { id: 'filter-text-surgery', pattern: /formatFilter\([^\n]*\)\s*\.(replace|match)\(/, scope: PRODUCT, allowed: ['packages/filter/src/format.ts', 'packages/filter/src/parse.ts'], owner: 'formatConditionValue, formatFilter(…, { symbols }) in packages/filter/src/format.ts; readConditionValue in packages/filter/src/parse.ts (ADR 119)' },
  // R-166: a yes/no git question reads the exit status in scripts/lib/git.ts, which throws on a broken repository; a key of one test in one browser is `testKey`.
  // `rev-parse --verify` that reads a sha (the remote's, review/store.ts) is a value, not a question.
  { id: 'git-question-outside-lib', pattern: /['"`]--is-ancestor['"`]|['"`]cat-file['"`],\s*['"`]-e['"`]|['"`]rev-parse['"`],\s*(?:['"`]-q['"`],\s*)?['"`]--verify['"`]|\bgit\(\[\s*['"`]show['"`][^\n]*\ballowFail\b/, scope: ['scripts/**/*.{ts,mjs}'], allowed: ['scripts/lib/git.ts', 'scripts/review/store.ts', ...CHECKER], owner: 'isAncestor / commitExists / treeExists / fileAt in scripts/lib/git.ts (R-166, R-223: `show` with allowFail reads any failure as no file)' },
  // R-225 (R-170): a script or a test reads, writes, deletes and runs in the repository's files from REPO_ROOT, not the working
  // directory npm happens to start in (a read, a write or a delete by a relative literal, a relative `cwd:`; review F2 of ec01753).
  // Not seen: a path from a loop over literals, from git's answer, or a constant imported from another file (review F3 of 1535d0a).
  // spec-check reads the checkout it runs in, on purpose: its CLI test runs it in a throwaway repository (D9); guard.test.ts
  // holds shell command lines the guard reads, not reads of its own.
  { id: 'relative-path', pattern: /\b(?:readFileSync|existsSync|readdirSync|statSync|writeFileSync|appendFileSync|mkdirSync|rmSync|unlinkSync|renameSync)\(\s*(?:['"`](?!\/)|[A-Z][A-Z0-9_]*\s*[,)])|\bcwd:\s*['"`](?!\/)/, context: relativeConstant, scope: ['scripts/**/*.{ts,mjs}', TESTS_TS], includeTests: true, allowed: ['scripts/spec-check.ts', 'scripts/review/guard.test.ts', ...CHECKER], owner: 'join(REPO_ROOT, …) with REPO_ROOT from scripts/lib/paths.ts (R-225)' },
  { id: 'test-key-by-hand', pattern: /\$\{[\w.]*project\w*\}\|\$\{/i, scope: ['scripts/**/*.ts'], allowed: ['scripts/test-impact/runlog.ts', ...CHECKER], owner: 'testKey in scripts/test-impact/runlog.ts (R-166)' },
  // R-98: `--name-only` names only a rename's new path and quotes some paths; the helpers read `--name-status --no-renames -z`.
  { id: 'name-only-outside-lib', pattern: /['"`]--name-only['"`]/, scope: ['scripts/**/*.{ts,mjs}'], allowed: ['scripts/lib/git.ts', ...CHECKER], owner: 'changedPaths / commitPaths / changesAgainstHead in scripts/lib/git.ts (R-98)' },
  {
    // ADR 085: `it('doesn't …')` doesn't parse, so the type checker reports it some lines away and ESLint can't read the file.
    id: 'test-name-apostrophe', pattern: /\b(?:describe|it|test)(?:\.\w+)*\(\s*'(?:[^'\\\n]|\\.)*'\s*[A-Za-z]/, scope: TEST_FILES, allowed: CHECKER, includeTests: true,
    owner: 'the typographic ’ (or double quotes) in a test name: a straight apostrophe ends the single-quoted name early',
  },
  {
    id: 'stacked-doc-comment', pattern: /^\s*\/\*\*(?![*/])/, context: afterDocComment, scope: EVERYTHING, allowed: [], includeTests: true,
    owner: 'one doc comment per declaration: merge them, or move the code that came between them',
  },
  {
    id: 'detached-doc-comment', pattern: /^\s*[^\s/*]/, context: afterDetachedDocComment, scope: EVERYTHING, allowed: [], includeTests: true,
    owner: 'a doc comment directly above the declaration it describes: delete one left by a removed declaration, or close the gap',
  },
  { id: 'suppression-without-reason', pattern: /(eslint|stylelint)-disable(-next-line|-line)?(?![^\n]*\s--\s+\S)|jscpd:ignore-start(?![^\n]*\s--\s+\S)/, scope: EVERYTHING, allowed: CHECKER, owner: 'a reason after " -- " (docs/architecture.md §7)', includeTests: true },
  { id: 'exception-without-reason', pattern: /arch-exception\([^)]*\)\s*:?\s*(\*\/)?\s*$/, scope: EVERYTHING, allowed: CHECKER, owner: 'a reason after the colon (docs/architecture.md §7)', includeTests: true },
  ...TEST_SIGNATURES,
];
