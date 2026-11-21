/** Spec IDs as text: one pattern for every script that reads them (R-41). */
import { parse as parseYaml } from 'yaml';

/** A spec file's front matter block; group 1 is its YAML. */
export const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** A spec file's YAML front matter (`areas`, `phase`), parsed; null when the file has none. */
export function specFrontmatter(text: string): unknown {
  const match = FRONTMATTER.exec(text);
  return match ? (parseYaml(match[1] ?? '') as unknown) : null;
}

/**
 * The areas of docs/spec; an ID is `[AREA-NN]`, or `[AREA-NNN]` from 100 (ADR 200 numbers `[UI-101]`). Written out so importing this reads no file (spec:check's lib is pure,
 * and runs on any checkout); `spec-ids.test.ts` holds it to the spec files' `areas` (D9).
 */
export const AREAS = [
  'AGENT',
  'CMD',
  'DATA',
  'DROP',
  'EXP',
  'FILT',
  'INV',
  'PROP',
  'SYNC',
  'TREE',
  'UI',
  'VIEW',
] as const;

const AREA_ALT = AREAS.join('|');
/** One `[AREA-NN]` or `[AREA-NNN]` (100 and up, never a padded `[UI-007]`); group 1 is the ID without brackets. */
export const SPEC_ID = `\\[((?:${AREA_ALT})-(?:\\d{2}|[1-9]\\d{2}))\\]`;

/** Every spec ID in a text, in order, without brackets. */
export const specIdsIn = (text: string): string[] =>
  [...text.matchAll(new RegExp(SPEC_ID, 'g'))].map((m) => m[1] as string);
