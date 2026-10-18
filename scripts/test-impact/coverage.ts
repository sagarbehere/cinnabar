// ADR 042: turns Chromium's JavaScript coverage of one end-to-end test into the source lines it
// ran, through the source maps the dev server (or the built app) serves. Lines are 1-based.
import { eachMapping, TraceMap, type SourceMapInput } from '@jridgewell/trace-mapping';
import { isAbsolute, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** What Playwright's `page.coverage.stopJSCoverage()` returns, as far as this needs it. */
export interface CoverageEntry {
  url: string;
  source?: string;
  functions: { ranges: { startOffset: number; endOffset: number; count: number }[] }[];
}

/** Lines per repo-relative file. */
export type LineSets = Map<string, Set<number>>;
/** Sorted, inclusive line ranges per repo-relative file: the stored form. */
export type LineRanges = Record<string, [number, number][]>;

/** Which characters of a script ran: the innermost coverage range around each one decides. */
export function executedChars(length: number, entry: CoverageEntry): Uint8Array {
  const ran = new Uint8Array(length);
  const ranges = entry.functions.flatMap((f) => f.ranges).sort((a, b) => (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset));
  for (const r of ranges) ran.fill(r.count > 0 ? 1 : 0, Math.max(0, r.startOffset), Math.min(length, r.endOffset));
  return ran;
}

const INLINE_MAP = /\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)\s*$/;
const MAP_URL = /\/\/# sourceMappingURL=(\S+)\s*$/;

/** The source map of a script: inline (the dev server) or by URL (a build), or null. */
export function sourceMapRef(source: string): { inline: string } | { url: string } | null {
  const tail = source.slice(-200_000);
  const inline = INLINE_MAP.exec(tail);
  if (inline) return { inline: Buffer.from(inline[1] as string, 'base64').toString('utf8') };
  const ref = MAP_URL.exec(tail);
  return ref ? { url: ref[1] as string } : null;
}

export interface MapContext {
  /** The repo's root, absolute. */
  repoRoot: string;
  /** The file a script URL was served from (for resolving its map's relative sources), or null to skip it. */
  fileOfUrl: (url: string) => string | null;
  /** Loads a source map that the script names by URL (a build); null if it can't. */
  loadMap: (url: string) => Promise<string | null>;
}

/** A source map's source, as a repo-relative path, or null when it's outside the repo or a dependency. */
function repoPath(source: string | null, repoRoot: string): string | null {
  if (!source) return null;
  let abs = source;
  if (source.startsWith('file://')) abs = fileURLToPath(source.split('?')[0] as string);
  if (!isAbsolute(abs)) return null;
  const rel = relative(repoRoot, abs);
  if (rel.startsWith('..') || rel.includes('node_modules')) return null;
  return rel;
}

/**
 * The lines one test ran (`executed`) and every line that has generated code at all (`mappable`):
 * a changed line that isn't mappable can't be judged by coverage.
 */
export async function linesFromCoverage(entries: readonly CoverageEntry[], ctx: MapContext): Promise<{ executed: LineSets; mappable: LineSets; unreadable: Set<string> }> {
  const executed: LineSets = new Map();
  const mappable: LineSets = new Map();
  // ADR 048: repo scripts that ran without a usable source map: their lines can't be known.
  const unreadable = new Set<string>();
  const lost = (file: string) => {
    const rel = repoPath(file, ctx.repoRoot);
    if (rel && /\.(ts|vue|js|mjs)$/.test(rel)) unreadable.add(rel);
  };
  const add = (sets: LineSets, file: string, line: number) => {
    let s = sets.get(file);
    if (!s) sets.set(file, (s = new Set()));
    s.add(line);
  };
  for (const entry of entries) {
    const file = ctx.fileOfUrl(entry.url);
    if (!file) continue; // a dependency or Vite's own client, not repo code
    const source = entry.source;
    if (!source) {
      lost(file);
      continue;
    }
    const ref = sourceMapRef(source);
    const json = !ref ? null : 'inline' in ref ? ref.inline : await ctx.loadMap(new URL(ref.url, entry.url).href);
    let map: TraceMap | null = null;
    try {
      if (json) map = new TraceMap(json as SourceMapInput, pathToFileURL(file).href);
    } catch {
      map = null; // a map that doesn't parse is as lost as a missing one: listed below
    }
    if (!map) {
      lost(file);
      continue;
    }
    const ran = executedChars(source.length, entry);
    const lineStart = [0];
    for (let i = 0; i < source.length; i++) if (source.charCodeAt(i) === 10) lineStart.push(i + 1);
    eachMapping(map, (m) => {
      if (m.originalLine == null || m.source == null) return;
      const original = repoPath(m.source, ctx.repoRoot);
      if (!original) return;
      add(mappable, original, m.originalLine);
      const offset = (lineStart[m.generatedLine - 1] ?? Infinity) + m.generatedColumn;
      if (ran[offset] === 1) add(executed, original, m.originalLine);
    });
  }
  // A file is unreadable only if none of its modules mapped: Vite serves a .vue file's style part
  // as a module of its own, without a map, next to the script that has one.
  for (const f of mappable.keys()) unreadable.delete(f);
  return { executed, mappable, unreadable };
}

/** Lines → sorted inclusive ranges, for storing. */
export function toRanges(sets: LineSets): LineRanges {
  const out: LineRanges = {};
  for (const [file, lines] of [...sets].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const sorted = [...lines].sort((a, b) => a - b);
    const ranges: [number, number][] = [];
    for (const l of sorted) {
      const last = ranges[ranges.length - 1];
      if (last && l === last[1] + 1) last[1] = l;
      else ranges.push([l, l]);
    }
    out[file] = ranges;
  }
  return out;
}

/** Merges stored ranges into line sets (for combining workers' `mappable`). */
export function addRanges(into: LineSets, ranges: LineRanges): void {
  for (const [file, rs] of Object.entries(ranges)) {
    let s = into.get(file);
    if (!s) into.set(file, (s = new Set()));
    for (const [a, b] of rs) for (let l = a; l <= b; l++) s.add(l);
  }
}

/** Whether a line is in stored ranges. */
export const inRanges = (ranges: readonly [number, number][] | undefined, line: number): boolean =>
  !!ranges && ranges.some(([a, b]) => line >= a && line <= b);
