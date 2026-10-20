/** Spec IDs as text: one pattern for every script that reads them (R-41). */
import { parse as parseYaml } from 'yaml';
import { readSources, REPO_ROOT } from './paths';

/** A spec file's front matter block; group 1 is its YAML. */
export const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** A spec file's YAML front matter (`areas`, `phase`), parsed; null when the file has none. */
export function specFrontmatter(text: string): unknown {
  const match = FRONTMATTER.exec(text);
  return match ? (parseYaml(match[1] ?? '') as unknown) : null;
}

/** The areas the spec files declare (`areas: [..]`, R-170); an ID is `[AREA-NN]`. A file without them is spec:check's to report. */
export const specAreas = (repo: string): string[] =>
  [...new Set(readSources(repo, ['docs/spec/*.md']).flatMap((f) => {
    const areas = (specFrontmatter(f.content) as { areas?: unknown } | null)?.areas;
    return Array.isArray(areas) ? areas.filter((a): a is string => typeof a === 'string') : [];
  }))].sort();

const AREA_ALT = specAreas(REPO_ROOT).join('|');
/** One `[AREA-NN]`; group 1 is the ID without brackets. */
export const SPEC_ID = `\\[((?:${AREA_ALT})-\\d{2})\\]`;

/** Every spec ID in a text, in order, without brackets. */
export const specIdsIn = (text: string): string[] => [...text.matchAll(new RegExp(SPEC_ID, 'g'))].map((m) => m[1] as string);
