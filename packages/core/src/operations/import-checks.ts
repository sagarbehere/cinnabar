// [EXP-09] An import goes through core's checks (ADR 088 decision 2): every live row in the file is asked
// the check of the write that makes such a row, from that check's owner; a file with any problem is
// refused whole, before anything is written. What readers tolerate (a view that needs repair, a value
// naming an option another device removed, two properties with one key) isn't a problem here.
import { repeatProblems } from '../recurrence';
import { propertyTypeProblem } from '@cinnabar/filter';
import { dateGroupProblems, unknownZoneProblem } from '../date-group';
import type { Row, TableName } from '@cinnabar/storage/adapter';
import type { ExportFile } from '../export';
import { isLiveRow } from '../lifecycle';
import { orderKeyProblem } from '../ordering';
import { plural } from '../plural';
import { parsedJson, unreadableText } from '../json';
import { readOptions, storedTitle, textOrNull, type PropertyDef } from '../query';
import { CHECKED_TASK_FIELDS, taskFieldProblem } from '../tasks';
import { storedTagProblem } from '../task-tags';
import { valueProblem } from '../task-values';
import { TOO_DEEP, tooDeep } from '../tree';
import { propertyDefProblem } from './properties';
import { settingProblem } from '../settings';
import { groupNameProblem, viewShapeProblem } from './views';
import { readViewJson, VIEW_JSON_COLUMNS } from '../view-json';
import { quotedTitle } from '../title-text';

/** How many problems the message names; the rest are counted. */
const NAMED = 3;

/** A JSON column of a file's row, read: its value, or that it can't be read (every reader would fail on it). */
function readJson(row: Row, column: string): { value: unknown } | { problem: string } {
  const raw = row[column];
  if (raw === null || raw === undefined) return { value: null };
  return parsedJson(String(raw)) ?? { problem: unreadableText(column) };
}

/** What the file says, by table, live rows only; and the names its problems are reported by. */
interface FileView {
  rows: (table: TableName) => Row[];
  title: (taskId: unknown) => string;
  property: (id: unknown) => PropertyDef | undefined;
}

/**
 * [DATA-12] A value's problem for an import: a select's or a multi-select's string naming no option is
 * kept as readers keep it (ADR 087 decision 5); anything else goes through the write's `valueProblem`.
 */
function importedValueProblem(p: PropertyDef, value: unknown): string | null {
  const strings =
    (p.type === 'select' && typeof value === 'string') ||
    (p.type === 'multi_select' && Array.isArray(value) && value.every((x) => typeof x === 'string'));
  if (strings) return null;
  const zone = p.type === 'date' ? unknownZoneProblem(value) : null; // [PROP-27] [EXP-11] as a task's own fixed time's
  return zone ? `${p.name} needs ${zone}.` : valueProblem(p, value);
}

/** [TREE-05] [EXP-09] An ordered row's key, if it has one: one the library can't read is refused (Q44). */
const orderKeyProblems = (row: Row): string[] => {
  const problem = row.order_key == null ? null : orderKeyProblem(String(row.order_key));
  return problem ? [problem] : [];
};

/** One table's checks: each problem, said of the row it belongs to. */
const CHECKS: Partial<Record<TableName, (row: Row, file: FileView) => string[]>> = {
  task: (row) =>
    [
      ...CHECKED_TASK_FIELDS.flatMap((f) => taskFieldProblem(f, (row[f] as string | null | undefined) ?? null) ?? []),
      ...dateGroupProblems(row),
      ...repeatProblems(row),
      ...(row.created_at == null ? ['It has no creation time.'] : []),
      ...orderKeyProblems(row),
    ].map((p) => `Task ${quotedTitle(storedTitle(row.title))}: ${p}`), // [DATA-35] every task records when it was made
  task_tag: (row, file) =>
    [storedTagProblem(String(row.tag ?? ''))].flatMap((p) =>
      p ? [`Tag “${String(row.tag)}” on ${quotedTitle(file.title(row.task_id))}: ${p}`] : [],
    ),
  task_prop: (row, file) => {
    const read = readJson(row, 'value');
    const p = file.property(row.property_id);
    const problem =
      'problem' in read ? read.problem : p && read.value !== null ? importedValueProblem(p, read.value) : null;
    return problem ? [`A value on ${quotedTitle(file.title(row.task_id))}: ${problem}`] : [];
  },
  task_option: (row, file) =>
    typeof row.option_id === 'string' && row.option_id
      ? []
      : [`An option on ${quotedTitle(file.title(row.task_id))}: It names no option.`],
  property_def: (row) => {
    const options = row.options == null ? { value: [] } : readOptions(String(row.options));
    if ('problem' in options) return [`Property “${String(row.name)}”: ${options.problem}`];
    const problem = propertyDefProblem({
      key: String(row.key ?? ''),
      name: String(row.name ?? ''),
      type: row.type,
      options: (options.value ?? []) as { label: string; color?: unknown }[],
    });
    return [...(problem ? [problem] : []), ...orderKeyProblems(row)].map((p) => `Property “${String(row.name)}”: ${p}`);
  },
  view: (row) => {
    const unreadable = VIEW_JSON_COLUMNS.flatMap((c) =>
      row[c] == null ? [] : [readViewJson(c, String(row[c]))],
    ).flatMap((r) => ('problem' in r ? [r.problem] : []));
    const shape = viewShapeProblem({
      name: String(row.name ?? ''),
      layout: (row.layout as string | null) ?? undefined,
    });
    return [...unreadable, ...(shape ? [shape] : []), ...orderKeyProblems(row)].map(
      (p) => `View “${String(row.name ?? '')}”: ${p}`,
    );
  },
  setting: (row) => {
    const read = readJson(row, 'value');
    const problem = 'problem' in read ? read.problem : settingProblem(String(row.key), read.value);
    return problem ? [`Setting “${String(row.key)}”: ${problem}`] : [];
  },
  sidebar_group: (row) =>
    [groupNameProblem(String(row.name ?? '')), ...orderKeyProblems(row)].flatMap((p) =>
      p ? [`Sidebar group “${String(row.name ?? '')}”: ${p}`] : [],
    ),
};

/** A live task as the depth check counts it: its parent, and its title for the message. */
export interface TreeTask {
  id: string;
  parent_id: string | null;
  title: string;
}

/** A task row, stored or in a file, as the depth check counts it: its parent read as core's decode reads it (`textOrNull`, R-235). */
export const treeTask = (r: Row): TreeTask => ({
  id: String(r.id),
  parent_id: textOrNull(r.parent_id),
  title: storedTitle(r.title),
});

/**
 * [EXP-09] Every problem in the file's rows (live, and tasks in the Trash), in table order, each said of its row; `properties`
 * are this account's, for values whose property the file doesn't carry. [TREE-01] `tree` is the live tasks before the import
 * and the ones it would leave (`importData` lays the rows it would write over the stored ones, R-217); only a task the import
 * makes too deep is its problem: sync can leave a stored chain deeper (review F4 of 08ee85d). Without it, the file's own.
 */
export function importProblems(
  file: ExportFile,
  properties: readonly PropertyDef[],
  tables: readonly TableName[],
  o: {
    idOf: (table: TableName, row: Row) => string | undefined;
    merged?: { before: readonly TreeTask[]; after: readonly TreeTask[] };
  },
): string[] {
  const { merged } = o;
  // A task in the Trash comes back with the file too, so every task row is checked; other tables' deleted rows aren't read.
  const rows = (table: TableName) =>
    ((file.tables[table] ?? []) as Row[]).filter((r) => table === 'task' || isLiveRow(table, r));
  const titles = new Map([
    ...(merged?.after ?? []).map((t): [string, string] => [t.id, t.title]),
    ...((file.tables.task ?? []) as Row[]).map((r): [string, string] => [String(r.id), storedTitle(r.title)]),
  ]);
  const defs = new Map<string, PropertyDef>(properties.map((p) => [p.id, p]));
  // A definition whose type isn't one is reported by its own check; no value is checked against it.
  for (const r of rows('property_def').filter((d) => propertyTypeProblem(d.type) === null)) {
    const options = r.options == null ? { value: [] } : readOptions(String(r.options)); // unreadable ones: reported by the definition's check
    defs.set(String(r.id), {
      id: String(r.id),
      key: String(r.key),
      name: String(r.name),
      type: r.type as PropertyDef['type'],
      options: 'value' in options ? options.value : [],
    } as PropertyDef);
  }
  const view: FileView = {
    rows,
    title: (id) => titles.get(String(id)) ?? 'a task',
    property: (id) => defs.get(String(id)),
  };
  const fileTree = () =>
    rows('task')
      .filter((r) => isLiveRow('task', r))
      .map(treeTask);
  const deep = (table: TableName) =>
    table === 'task' ? nestedTooDeep(merged ?? { before: [], after: fileTree() }) : [];
  return tables.flatMap((table) => [
    ...listedTwice(file, table, titles),
    ...offFormula(table, view, o.idOf),
    ...deep(table),
    ...rows(table).flatMap((r) => CHECKS[table]?.(r, view) ?? []),
  ]);
}

/** [TREE-01] Each live task the import would put more than MAX_DEPTH tasks down (one already that deep before it isn't the file's), as no move or new subtask here would make it (Q80). */
function nestedTooDeep(tree: { before: readonly TreeTask[]; after: readonly TreeTask[] }): string[] {
  const titles = new Map(tree.after.map((t) => [t.id, t.title]));
  const already = new Set(tooDeep(tree.before));
  return tooDeep(tree.after)
    .filter((id) => !already.has(id))
    .map((id) => `Task ${quotedTitle(titles.get(id) ?? '')}: ${TOO_DEEP}`);
}

/** [EXP-09] Each row of `table` whose id the file lists more than once, live or deleted: an import writes a row once (ADR 157). */
function listedTwice(file: ExportFile, table: TableName, titles: ReadonlyMap<string, string>): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const r of (file.tables[table] ?? []) as Row[]) (seen.has(String(r.id)) ? twice : seen).add(String(r.id));
  return [...twice].map(
    (id) =>
      `${table === 'task' ? `Task ${quotedTitle(titles.get(id) ?? '')}` : `A row of ${table} (${id})`}: It is listed twice in the file.`,
  );
}

/** How a refusal names a row kept one per key by its id's formula (R-248): a task's value, tag or option, or a setting. */
const NAMED_ROW: Partial<Record<TableName, (r: Row, view: FileView) => string>> = {
  task_prop: (r, v) =>
    `Task ${quotedTitle(v.title(r.task_id))}: its value of “${v.property(r.property_id)?.name ?? 'a property'}”`,
  task_tag: (r, v) => `Task ${quotedTitle(v.title(r.task_id))}: the tag #${String(r.tag)}`,
  task_option: (r, v) => {
    const p = v.property(r.property_id);
    return `Task ${quotedTitle(v.title(r.task_id))}: the option “${p?.options.find((o) => o.id === r.option_id)?.label ?? String(r.option_id)}” of “${p?.name ?? 'a property'}”`;
  },
  setting: (r) => `Setting “${String(r.key)}”`,
  task: (r) => `The done copy ${quotedTitle(storedTitle(r.title))} of ${String(r.repeat_date)}`, // [DATA-57]
};

/**
 * [EXP-09] R-248: each live row of a table kept one per key (`ROW_FORMULAS`, `ids.ts`) under an id other than the one the
 * app gives it: the app's next write of that key would make a second row. Two rows for one key in a file share that id,
 * which `listedTwice` refuses; in a merge, a row for a key the account holds is that row, laid over by id.
 */
function offFormula(
  table: TableName,
  view: FileView,
  idOf: (table: TableName, row: Row) => string | undefined,
): string[] {
  const name = NAMED_ROW[table];
  return view.rows(table).flatMap((r) => {
    const id = idOf(table, r);
    if (id === undefined || id === String(r.id)) return [];
    const who = name ? name(r, view) : `A row of ${table} (${String(r.id)})`;
    return [`${who} isn’t under the id this app gives it.`];
  });
}

/** [EXP-09] What a refused import says: how many problems, the first few, and that nothing was imported. */
export function refusalText(problems: readonly string[]): string {
  const named = problems.slice(0, NAMED).join(' ');
  const more =
    problems.length > NAMED ? ` And ${plural(problems.length - NAMED, 'more problem', 'more problems')}.` : '';
  return `This file can’t be imported: it has ${plural(problems.length, 'problem', 'problems')}. ${named}${more} Nothing was imported.`;
}
