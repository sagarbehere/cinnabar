// [DATA-39] Two properties with one key, from two devices or a merge import (Q29, ADR 087 decision 2).
import { keyProblem } from '@cinnabar/filter';
import type { CoreContext } from '../context';
import { notDeleted } from '../lifecycle';
import { inTx } from '../tx';
import { groupBy } from '../group-by';
import { listText } from '../plural';
import { oneLineName, storedName, type OneLine } from '../one-line';
import type { Row } from '@cinnabar/storage/adapter';

export interface KeyRepair {
  /** The key the lowest id kept. */
  key: string;
  /** The property that kept it: its id and its name. */
  keptId: string;
  kept: string;
  /** The other properties that had it, in id order, with the key and name each has now. */
  renamed: { id: string; key: string; name: OneLine }[];
}

/** `<key>_<n>`, or `<key><n>` for a key ending in `_`, since `__` is the app's own ([DATA-26], ADR 087 decision 2). */
export function suffixedKey(key: string, n: number): string {
  return key.endsWith('_') ? `${key}${n}` : `${key}_${n}`;
}

/**
 * The smallest `n ≥ 2` whose suffixed key no live property uses and, when `key` itself is valid,
 * `keyProblem` accepts ([DATA-26]). A copy of an invalid key stays invalid, flagged for renaming like
 * the original ([PROP-22]); it only needs to be free. Throws if none would do within as many tries as
 * there are keys in use plus one, which the suffix rule rules out.
 */
function freeKey(key: string, used: Set<string>): { key: string; n: number } {
  const mustBeValid = keyProblem(key) === null;
  for (let n = 2; n <= used.size + 2; n++) {
    const candidate = suffixedKey(key, n);
    if (!used.has(candidate) && (!mustBeValid || keyProblem(candidate) === null)) return { key: candidate, n };
  }
  throw new Error(`No suffix makes “${key}” a free, valid key.`);
}

/** A live property as the key rule reads it: its name on one line, as every reader reads it ([DATA-68]). */
export type KeyedProperty = {
  id: string;
  key: string;
  name: OneLine;
};

/** [DATA-39] A property's row, stored or in a file, as the key rule reads it: the repair's and a merge import's one reader. */
export const keyedProperty = (r: Row): KeyedProperty => ({
  id: String(r.id),
  key: String(r.key),
  name: storedName(r.name),
});

/** [DATA-39] The live properties, in id order, as the key rule reads them. */
export async function liveKeyedProperties(ctx: CoreContext): Promise<KeyedProperty[]> {
  const rows = await ctx.storage.query<Row>({
    sql: `SELECT id, key, name FROM property_def WHERE ${notDeleted()} ORDER BY id`,
    params: [],
  });
  return rows.map(keyedProperty);
}

/**
 * [DATA-39] The rule alone: of live properties in id order, each key's lowest id keeps it; each other one, in id
 * order, gets the smallest free `<key>_<n>` (n ≥ 2) and " (n)" after its name. The repair and a merge import
 * both apply it; nothing is written here.
 */
export function keyRenames(rows: readonly KeyedProperty[]): KeyRepair[] {
  const byKey = groupBy(rows, (r) => r.key);
  const used = new Set(rows.map((r) => r.key));
  const repairs: KeyRepair[] = [];
  for (const [key, twins] of byKey) {
    if (twins.length < 2) continue;
    const renamed = twins.slice(1).map((r) => {
      const free = freeKey(key, used);
      used.add(free.key);
      return { id: r.id, key: free.key, name: oneLineName(`${r.name} (${free.n})`) }; // [DATA-68] a written name
    });
    repairs.push({ key, keptId: twins[0]!.id, kept: twins[0]!.name, renamed });
  }
  return repairs;
}

/**
 * [DATA-39] When several live properties share a key, the lowest id keeps it; each other one, in id
 * order, gets the smallest free `<key>_<n>` (n ≥ 2) and " (n)" after its name. Only `key` and `name`
 * are written, only on those rows: values and views are untouched. Not undoable; returns the repairs.
 */
export async function repairDuplicateKeys(ctx: CoreContext): Promise<KeyRepair[]> {
  const repairs = keyRenames(await liveKeyedProperties(ctx));
  if (!repairs.length) return repairs;
  await inTx(ctx, async (tx) => {
    for (const r of repairs) {
      for (const p of r.renamed) await tx.update('property_def', p.id, { key: p.key, name: p.name });
      ctx.logger.warn(`Repaired a duplicate property key “${r.key}”: ${r.renamed.map((p) => p.key).join(', ')}.`, r);
    }
  });
  return repairs;
}

/** [DATA-39] The toast's sentence for each key a pass repaired, joined (ADR 087 decision 2). */
export function keyRepairText(repairs: readonly KeyRepair[]): string {
  return repairs
    .map((r) => {
      const keys = r.renamed.map((p) => `“${p.key}”`);
      if (keys.length === 1) return `Two devices each made a property “${r.key}”. One is now ${keys[0]}.`;
      return `${keys.length + 1} devices each made a property “${r.key}”. The others are now ${listText(keys)}.`;
    })
    .join(' ');
}
