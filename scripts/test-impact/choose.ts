// ADR 042: which end-to-end tests a change can affect, from the coverage map. Pure: the caller
// gathers the diff, the map and the test sources (see gather.ts). Every choice carries its reasons,
// so `verify:fast` can show why it ran what it ran.
import { inRanges, type LineRanges } from './coverage';
import { MAX_MAP_AGE, MAX_SHARE } from './paths';

export interface MapTest {
  /** `tests/e2e/x.spec.ts:12`: what Playwright accepts to run just this test. */
  id: string;
  file: string;
  title: string;
  lines: LineRanges;
}

export interface ImpactMap {
  /** The commit the map was recorded on: line numbers are that commit's. */
  commit: string;
  recordedAt: string;
  machine: string;
  tests: MapTest[];
  /** Every line that has generated code, per file. */
  mappable: LineRanges;
}

/** A hunk of `git diff -U0`: old lines are the map commit's. */
export interface Hunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  removed: string[];
  added: string[];
}

export interface FileChange {
  /** Repo-relative path (the new one for a rename). */
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  /** The path at the map's commit, for a rename or a deletion. */
  oldPath?: string | undefined;
  hunks: Hunk[];
  /** The file's text at the map's commit (for finding a .vue file's blocks), if it existed. */
  oldText?: string | undefined;
}

export interface ChooseInput {
  map: ImpactMap | null;
  /** Commits from the map's commit to HEAD; null if the map's commit isn't an ancestor of HEAD. */
  mapAge: number | null;
  changes: FileChange[];
  /** The current end-to-end test files' text, by repo-relative path. */
  testSources: Record<string, string>;
}

export interface Choice {
  /** 'docs': only docs changed, no tests run; 'none': nothing chosen; 'all': the whole suite. */
  mode: 'docs' | 'none' | 'some' | 'all';
  /** Single tests to run (map ids). */
  tests: string[];
  /** Whole test files to run. */
  files: string[];
  /** How many map tests the choice covers, and the map's size. */
  chosen: number;
  total: number;
  /** Whether a story or a style the snapshots show changed. */
  visual: boolean;
  reasons: string[];
}

/** Changes that can affect any test: everything runs. */
const SHARED = [
  /^package(-lock)?\.json$/, /^playwright(\.visual)?\.config\.ts$/, /^apps\/app\/(vite\.config\.ts|index\.html|package\.json)$/,
  /^tests\/e2e\/support\.ts$/, /^tests\/fixtures\//, /^packages\/storage\/src\/(schema|evolu\/schema)\.ts$/, /\.css$/,
  /^packages\/[^/]+\/package\.json$/, /^tsconfig/,
];
const isDocsOnly = (p: string) => p.startsWith('docs/') && !p.startsWith('docs/spec/') && !p.startsWith('docs/generated/');
const isTestFile = (p: string) => /^tests\/e2e\/.+\.spec\.ts$/.test(p);
/** Code the app runs: anything else (unit tests, scripts, stories) can't change an end-to-end result. */
const isAppCode = (p: string) =>
  /^(apps\/app\/src|packages\/[^/]+\/src)\//.test(p) && /\.(ts|vue|js)$/.test(p) && !/\.(test|story)\.(ts|vue)$/.test(p) && !p.includes('/stories/');

/** Lines that can't change behaviour: blank, comments. */
const TRIVIAL = /^\s*(\/\/.*|\/\*.*|\*.*|\*\/|<!--.*-->)?\s*$/;

/** The block of a .vue file a line is in, from the file's text at the map's commit. */
export function vueBlock(text: string, line: number): 'script' | 'template' | 'style' | 'other' {
  const lines = text.split('\n');
  let block: 'script' | 'template' | 'style' | 'other' = 'other';
  for (let i = 0; i < Math.min(line, lines.length); i++) {
    const l = lines[i] as string;
    if (/^<script\b/.test(l)) block = 'script';
    else if (/^<template\b/.test(l)) block = 'template';
    else if (/^<style\b/.test(l)) block = 'style';
    else if (/^<\/(script|template|style)>/.test(l) && i < line - 1) block = 'other';
  }
  return block;
}

/**
 * A template change that only edits text: text between tags and quoted attribute values, with the
 * tags, attributes and bindings unchanged. Such a change can only matter to tests that look for the
 * old text (and to the snapshots).
 */
export function isTextOnly(hunk: Hunk): boolean {
  if (hunk.removed.length !== hunk.added.length || hunk.removed.length === 0) return false;
  // Attributes tests locate elements by (class, id, role, type, …) aren't text: a change to them is code.
  const shape = (l: string) => l.replace(/>[^<>{}]*</g, '><').replace(/^[^<>{}]*</, '<').replace(/>[^<>{}]*$/, '>')
    .replace(/(\s(?!(?:class|id|role|type|name|for|data-[\w-]+)=)[\w-]+)="[^"{}]*"/g, '$1=""');
  return hunk.removed.every((r, i) => shape(r) === shape(hunk.added[i] as string) && !/[{}]/.test(r + (hunk.added[i] as string)));
}

/** Text a test might look for: quoted strings and text between tags, at least 3 characters with a letter. */
export function textsIn(lines: readonly string[]): string[] {
  const out = new Set<string>();
  for (const l of lines) {
    for (const m of l.matchAll(/'([^'\\]{3,})'|"([^"\\]{3,})"|`([^`$\\]{3,})`|>([^<>{}]{3,})</g)) {
      const t = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim();
      if (t.length >= 3 && /\p{L}/u.test(t) && !/^[\w.-]+\/[\w./-]+$/.test(t)) out.add(t);
    }
  }
  return [...out];
}

/** The old lines a hunk touches; for a pure insertion, the lines around it. */
export function touchedOldLines(h: Hunk): number[] {
  if (h.oldCount > 0) return Array.from({ length: h.oldCount }, (_, i) => h.oldStart + i);
  return [h.oldStart, h.oldStart + 1].filter((l) => l >= 1);
}

export function choose(input: ChooseInput): Choice {
  const { map, changes } = input;
  const total = map?.tests.length ?? 0;
  const reasons: string[] = [];
  const visual = changes.some((c) => c.path.startsWith('packages/ui/') || (c.oldPath ?? '').startsWith('packages/ui/'));
  const all = (why: string): Choice => ({ mode: 'all', tests: [], files: [], chosen: total, total, visual, reasons: [...reasons, why] });

  if (changes.length === 0) return { mode: 'none', tests: [], files: [], chosen: 0, total, visual: false, reasons: ['nothing changed'] };
  if (changes.every((c) => isDocsOnly(c.path))) return { mode: 'docs', tests: [], files: [], chosen: 0, total, visual: false, reasons: ['only docs changed'] };
  const shared = changes.find((c) => SHARED.some((r) => r.test(c.path) || r.test(c.oldPath ?? '')));
  if (shared) return all(`${shared.path} is shared by every test`);
  if (!map) return all('no coverage map yet (it is recorded by a full run: npm run verify:commit)');
  if (input.mapAge === null) return all(`the map's commit ${map.commit.slice(0, 7)} isn't an ancestor of HEAD`);
  if (input.mapAge > MAX_MAP_AGE) return all(`the map is ${input.mapAge} commits old (more than ${MAX_MAP_AGE})`);

  const tests = new Set<string>();
  const files = new Set<string>();
  const why = (what: string, n: number) => n > 0 && reasons.push(`${what}: ${n} test${n === 1 ? '' : 's'}`);
  const touching = (file: string, line?: number) =>
    map.tests.filter((t) => (line === undefined ? (t.lines[file]?.length ?? 0) > 0 : inRanges(t.lines[file], line)));
  const pick = (found: MapTest[]) => {
    for (const t of found) tests.add(t.id);
    return found.length;
  };

  const removedTexts = new Set<string>();
  for (const c of changes) {
    if (isTestFile(c.path)) {
      if (c.status !== 'deleted') {
        files.add(c.path);
        reasons.push(`${c.path} changed: all of it`);
      }
      continue;
    }
    if (c.path.startsWith('docs/spec/')) {
      const ids = new Set([...c.hunks.flatMap((h) => [...h.removed, ...h.added])].flatMap((l) => [...l.matchAll(/\[([A-Z]+-\d+)\]/g)].map((m) => m[1] as string)));
      for (const id of ids) why(`spec rule [${id}] changed`, pick(map.tests.filter((t) => t.title.includes(`[${id}]`))));
      continue;
    }
    const path = c.oldPath ?? c.path;
    if (!isAppCode(path) && !isAppCode(c.path)) continue;
    if (c.status === 'added') continue; // reached only through files that import it, which changed too
    if (c.status === 'deleted' || c.status === 'renamed') {
      why(`${path} was ${c.status}`, pick(touching(path)));
      continue;
    }
    const mappable = map.mappable[path];
    for (const h of c.hunks) {
      if ([...h.removed, ...h.added].every((l) => TRIVIAL.test(l))) continue; // blank lines and comments
      // Text the change removed: on the old lines and no longer on the new ones.
      const kept = new Set(textsIn(h.added));
      for (const t of textsIn(h.removed)) if (!kept.has(t)) removedTexts.add(t);
      const lines = touchedOldLines(h);
      if (path.endsWith('.vue') && c.oldText) {
        const blocks = new Set(lines.map((l) => vueBlock(c.oldText as string, l)));
        if (blocks.has('style')) {
          why(`${path}:${h.oldStart} style changed (whole component)`, pick(touching(path)));
          continue;
        }
        if (blocks.size === 1 && blocks.has('template') && isTextOnly(h)) continue; // chosen by its text, below
      }
      const known = lines.filter((l) => inRanges(mappable, l));
      if (known.length) {
        why(`${path}:${h.oldStart} ran by`, pick(map.tests.filter((t) => known.some((l) => inRanges(t.lines[path], l)))));
      } else if (path.endsWith('.vue')) {
        why(`${path}:${h.oldStart} has no coverage lines (whole component)`, pick(touching(path)));
      }
      // A .ts line without generated code (a type, a closing brace) can't change what runs.
    }
  }
  for (const text of removedTexts) {
    for (const [file, source] of Object.entries(input.testSources)) {
      if (source.includes(text) && !files.has(file)) {
        files.add(file);
        reasons.push(`${file} mentions changed text “${text}”`);
      }
    }
  }

  const fileTests = map.tests.filter((t) => files.has(t.file) && !tests.has(t.id)).length;
  for (const t of map.tests) if (files.has(t.file)) tests.delete(t.id);
  const chosen = tests.size + fileTests;
  if (chosen > total * MAX_SHARE) return all(`${chosen} of ${total} tests chosen (more than ${Math.round(MAX_SHARE * 100)}%)`);
  if (tests.size === 0 && files.size === 0) return { mode: 'none', tests: [], files: [], chosen: 0, total, visual, reasons: [...reasons, 'no end-to-end test runs the changed code'] };
  return { mode: 'some', tests: [...tests].sort(), files: [...files].sort(), chosen, total, visual, reasons };
}
