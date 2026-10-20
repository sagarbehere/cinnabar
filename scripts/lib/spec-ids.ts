/** Spec IDs as text: one pattern for every script that reads them (R-41). */
import { parse as parseYaml } from 'yaml';
import { readSources } from './paths';

/** A spec file's front matter block; group 1 is its YAML. */
export const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** A spec file's YAML front matter (`areas`, `phase`), parsed; null when the file has none. */
export function specFrontmatter(text: string): unknown {
  const match = FRONTMATTER.exec(text);
  return match ? (parseYaml(match[1] ?? '') as unknown) : null;
}

/** The areas the spec files under `repo` declare (`areas: [..]`); a file without them is spec:check's to report. */
export const specAreas = (repo: string): string[] =>
  [...new Set(readSources(repo, ['docs/spec/*.md']).flatMap((f) => {
    const areas = (specFrontmatter(f.content) as { areas?: unknown } | null)?.areas;
    return Array.isArray(areas) ? areas.filter((a): a is string => typeof a === 'string') : [];
  }))].sort();

/**
 * The areas of docs/spec; an ID is `[AREA-NN]`. Written out so importing this reads no file (spec:check's lib is pure,
 * and runs on any checkout); `spec-ids.test.ts` holds it to `specAreas` (D9).
 */
export const AREAS = ['AGENT', 'CMD', 'DATA', 'DROP', 'EXP', 'FILT', 'INV', 'PROP', 'SYNC', 'TREE', 'UI', 'VIEW'] as const;

const AREA_ALT = AREAS.join('|');
/** One `[AREA-NN]`; group 1 is the ID without brackets. */
export const SPEC_ID = `\\[((?:${AREA_ALT})-\\d{2})\\]`;

/** Every spec ID in a text, in order, without brackets. */
export const specIdsIn = (text: string): string[] => [...text.matchAll(new RegExp(SPEC_ID, 'g'))].map((m) => m[1] as string);
