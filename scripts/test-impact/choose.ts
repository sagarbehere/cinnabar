// ADR 042: which end-to-end tests a change can affect, from the coverage map. Pure: the caller
// gathers the diff, the map and the test sources (see gather.ts). Every choice carries its reasons,
// so `verify:fast` can show why it ran what it ran.
import { docsOnly, pathKind, storiesCanSee } from '../lib/paths';
import { specIdsIn } from '../lib/spec-ids';
import { inRanges, type LineRanges } from './coverage';
import { MAX_MAP_AGE, MAX_SHARE } from './paths';
import { codeAround, codeLines, type Around, type ChangeAt } from './syntax';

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
  /** Repo files that ran without a usable source map: a change to one runs everything (ADR 048). */
  unreadable?: string[];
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
  /** The file's text at the map's commit (a .vue file's blocks, the syntax around a change), if it existed. */
  oldText?: string | undefined;
  /** The file's text now, for code files that weren't deleted (which new lines hold code). */
  newText?: string | undefined;
}

/**
 * [ADR 122] The changes still to choose for: a file whose content is what an earlier verify:fast pass
 * tested (not in `differing`, the paths that differ from that pass's tree) is left out; one that
 * differs keeps its whole diff from the map's commit, so the map's line numbers still apply.
 */
export const notYetPassed = (changes: readonly FileChange[], differing: ReadonlySet<string>): FileChange[] =>
  changes.filter((c) => differing.has(c.path) || (c.oldPath !== undefined && differing.has(c.oldPath)));

export interface ChooseInput {
  map: ImpactMap | null;
  /** Commits from the map's commit to HEAD; null if the map's commit isn't an ancestor of HEAD. */
  mapAge: number | null;
  changes: FileChange[];
  /** The current end-to-end spec and helper files' text, by repo-relative path. */
  testSources: Record<string, string>;
  /** [ADR 058] Each spec's Node closure: every repo file it loads in Node (helpers, the code they run), by spec path. */
  nodeLoads: Record<string, readonly string[]>;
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
  /** Mode 'docs': whether the unit tests run too (docs/spec changed; a unit test reads it, ADR 048). */
  unitTests?: boolean;
  reasons: string[];
}

/**
 * Lines that can't change behaviour: blank, comments. Used for .vue files, and for a .ts or .js file
 * only when its text is missing (it asks its syntax tree: `codeLines`). A bare `*` isn't taken as a
 * comment: it can be code.
 */
const TRIVIAL = /^\s*(\/\/.*|\/\*.*|\*\/|<!--.*-->)?\s*$/;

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

/** [ADR 062] Whether a string from code looks like words shown to a person: a space, a capital letter, or 5+ characters. */
const looksShown = (t: string) => /\s/.test(t) || /\p{Lu}/u.test(t) || t.length >= 5;

/**
 * Text a test might look for: quoted strings and text between tags, at least 3 characters with a
 * letter. With `code` (a `.ts` or `.js` file), only strings that look like words shown to a person (ADR 062).
 */
export function textsIn(lines: readonly string[], o: { code?: boolean } = {}): string[] {
  const out = new Set<string>();
  for (const l of lines) {
    for (const m of l.matchAll(/'([^'\\]{3,})'|"([^"\\]{3,})"|`([^`$\\]{3,})`|>([^<>{}]{3,})</g)) {
      const t = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim();
      if (t.length >= 3 && /\p{L}/u.test(t) && !/^[\w.-]+\/[\w./-]+$/.test(t) && (!o.code || looksShown(t))) out.add(t);
    }
  }
  return [...out];
}

/** [ADR 062] Whether a test file mentions the text as a whole word: no letter or digit right before or after it. */
export function mentions(source: string, text: string): boolean {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(source);
}

/** The old lines a .vue hunk touches; for a pure insertion, the lines around it. */
function touchedOldLines(h: Hunk): number[] {
  if (h.oldCount > 0) return Array.from({ length: h.oldCount }, (_, i) => h.oldStart + i);
  return [h.oldStart, h.oldStart + 1].filter((l) => l >= 1);
}

/** The tests chosen so far, and why. */
interface Picked {
  map: ImpactMap;
  tests: Set<string>;
  files: Set<string>;
  reasons: string[];
  removedTexts: Set<string>;
}

const tested = (p: Picked, what: string, found: readonly MapTest[]) => {
  for (const t of found) p.tests.add(t.id);
  if (found.length > 0) p.reasons.push(`${what}: ${found.length} test${found.length === 1 ? '' : 's'}`);
};
const ranFile = (map: ImpactMap, file: string) => map.tests.filter((t) => (t.lines[file]?.length ?? 0) > 0);
const ranLines = (map: ImpactMap, file: string, lines: readonly number[]) => map.tests.filter((t) => lines.some((l) => inRanges(t.lines[file], l)));
const paths = (c: FileChange) => [c.path, c.oldPath].filter((x): x is string => !!x);

/** [ADR 048] Why a change runs everything regardless of the map, or null. */
function runsEverything(c: FileChange, map: ImpactMap | null): string | null {
  for (const p of paths(c)) {
    if (map?.unreadable?.includes(p)) return `${p} ran without a usable source map when the map was recorded, so which tests ran it isn't known`;
    const kind = pathKind(p);
    if (kind === 'shared') return `${p} is shared by every test`;
    if (kind === 'e2e-helper' && (c.status === 'deleted' || c.status === 'renamed')) return `${p} was ${c.status}: which specs loaded it isn't known`;
    if (kind === 'unknown' && !map?.mappable[p]) return `${p}: no rule says which tests it can affect`;
  }
  return null;
}

/** A hunk of a .vue file: by coverage, a style change the whole component, text-only by its text. */
function vueHunk(p: Picked, c: FileChange, path: string, h: Hunk): void {
  const lines = touchedOldLines(h);
  if (c.oldText) {
    const blocks = new Set(lines.map((l) => vueBlock(c.oldText as string, l)));
    if (blocks.has('style')) return tested(p, `${path}:${h.oldStart} style changed (whole component)`, ranFile(p.map, path));
    if (blocks.size === 1 && blocks.has('template') && isTextOnly(h)) return; // chosen by its text
  }
  const known = lines.filter((l) => inRanges(p.map.mappable[path], l));
  if (known.length) tested(p, `${path}:${h.oldStart} ran by`, ranLines(p.map, path, known));
  else tested(p, `${path}:${h.oldStart} has no coverage lines (whole component)`, ranFile(p.map, path));
}

/** [ADR 048] A line (or an insertion) without coverage: the tests that ran the code around it. */
function aroundHunk(p: Picked, c: FileChange, at: ChangeAt): Around['kind'] {
  const path = c.oldPath ?? c.path;
  const where = 'line' in at ? `${path}:${at.line}` : `${path}: insertion after line ${at.after}`;
  if (!c.oldText) {
    tested(p, `${where} (old text unknown: whole file)`, ranFile(p.map, path));
    return 'file';
  }
  const around = codeAround({ name: path, text: c.oldText }, at, (l) => inRanges(p.map.mappable[path], l));
  if (around.kind === 'lines') {
    const lines = Array.from({ length: around.to - around.from + 1 }, (_, i) => around.from + i);
    tested(p, `${where} has no coverage; the code around it (lines ${around.from}–${around.to}) ran by`, ranLines(p.map, path, lines));
  } else if (around.kind === 'file') tested(p, `${where} has no coverage and no code around it: the whole file`, ranFile(p.map, path));
  return around.kind;
}

/** A hunk of a .ts or .js file: covered lines by coverage, the others by the code around them. */
function codeHunk(p: Picked, c: FileChange, path: string, h: Hunk): void {
  const oldCode = c.oldText ? codeLines({ name: path, text: c.oldText }) : null;
  const newCode = c.newText ? codeLines({ name: c.path, text: c.newText }) : null;
  const span = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);
  // Without a file's text, every line but a blank one or a plain comment counts as code.
  const oldLines = span(h.oldStart, h.oldCount).filter((l, i) => (oldCode ? oldCode.has(l) : !TRIVIAL.test(h.removed[i] ?? '')));
  const newHasCode = span(h.newStart, h.newCount).some((l, i) => (newCode ? newCode.has(l) : !TRIVIAL.test(h.added[i] ?? '')));
  const known = oldLines.filter((l) => inRanges(p.map.mappable[path], l));
  if (known.length) tested(p, `${path}:${h.oldStart} ran by`, ranLines(p.map, path, known));
  const kinds = oldLines.filter((l) => !known.includes(l)).map((l) => aroundHunk(p, c, { line: l }));
  // Only blank lines, comments or types before (review F1, F7): code the change adds is judged as inserted there.
  const onlyTypes = known.length === 0 && kinds.every((k) => k === 'type');
  if (onlyTypes && newHasCode) aroundHunk(p, c, { after: h.oldCount === 0 ? h.oldStart : h.oldStart - 1, added: h.added });
}

/** A changed file of code the app runs. */
function appChange(p: Picked, c: FileChange): void {
  const path = c.oldPath ?? c.path;
  if (c.status === 'added') return; // reached only through files that import it, which changed too
  if (c.status === 'deleted' || c.status === 'renamed') return tested(p, `${path} was ${c.status}`, ranFile(p.map, path));
  for (const h of c.hunks) {
    if (path.endsWith('.vue') && [...h.removed, ...h.added].every((l) => TRIVIAL.test(l))) continue; // blank lines and comments
    // Text the change removed: on the old lines and no longer on the new ones.
    const code = !path.endsWith('.vue');
    const kept = new Set(textsIn(h.added, { code }));
    for (const t of textsIn(h.removed, { code })) if (!kept.has(t)) p.removedTexts.add(t);
    if (path.endsWith('.vue')) vueHunk(p, c, path, h);
    else codeHunk(p, c, path, h);
  }
}

function specChange(p: Picked, c: FileChange): void {
  const ids = new Set(c.hunks.flatMap((h) => [...h.removed, ...h.added]).flatMap(specIdsIn));
  for (const id of ids) tested(p, `spec rule [${id}] changed`, p.map.tests.filter((t) => t.title.includes(`[${id}]`)));
}

const specsLoading = (nodeLoads: ChooseInput['nodeLoads'], file: string) => Object.keys(nodeLoads).filter((spec) => nodeLoads[spec]?.includes(file));

/** [ADR 058] Specs that load a changed file in Node (a helper, or code a helper runs), which the map can't see. */
function byNodeLoads(p: Picked, c: FileChange, nodeLoads: ChooseInput['nodeLoads']): void {
  for (const path of paths(c)) {
    for (const spec of specsLoading(nodeLoads, path)) {
      if (p.files.has(spec)) continue;
      p.files.add(spec);
      p.reasons.push(`${spec} loads ${path} in Node`);
    }
  }
}

/**
 * Test files that mention text the change removed (tests find elements by their visible names); a
 * helper that mentions it counts for the specs that load it (ADR 058).
 */
function byRemovedText(p: Picked, input: ChooseInput): void {
  for (const text of p.removedTexts) {
    for (const [file, source] of Object.entries(input.testSources)) {
      if (!mentions(source, text)) continue;
      const specs = pathKind(file) === 'e2e-helper' ? specsLoading(input.nodeLoads, file) : [file];
      for (const spec of specs.filter((x) => !p.files.has(x))) {
        p.files.add(spec);
        p.reasons.push(spec === file ? `${file} mentions changed text “${text}”` : `${spec} loads ${file}, which mentions changed text “${text}”`);
      }
    }
  }
}

/** The choices made before looking at lines: nothing, docs only, or everything (and why). */
function wholeChoice(input: ChooseInput, visual: boolean): Choice | null {
  const { map, changes } = input;
  const total = map?.tests.length ?? 0;
  const all = (why: string): Choice => ({ mode: 'all', tests: [], files: [], chosen: total, total, visual, reasons: [why] });
  if (changes.length === 0) return { mode: 'none', tests: [], files: [], chosen: 0, total, visual: false, reasons: ['nothing changed'] };
  // ADR 048, Q23: only docs never runs end-to-end tests or snapshots; docs/spec adds the unit tests.
  const docs = docsOnly(changes.flatMap(paths));
  if (docs) {
    const unitTests = docs === 'spec';
    return { mode: 'docs', tests: [], files: [], chosen: 0, total, visual: false, unitTests, reasons: [unitTests ? 'only docs changed, docs/spec among them: the unit tests too' : 'only docs changed'] };
  }
  for (const c of changes) {
    const why = runsEverything(c, map);
    if (why) return all(why);
  }
  if (!map) return all('no coverage map yet (it is recorded by a full run: npm run verify:commit)');
  if (input.mapAge === null) return all(`the map's commit ${map.commit.slice(0, 7)} isn't an ancestor of HEAD`);
  if (input.mapAge > MAX_MAP_AGE) return all(`the map is ${input.mapAge} commits old (more than ${MAX_MAP_AGE})`);
  return null;
}

/** [R-90] A spec file deleted since the map is no target: an empty target list would run the whole suite. */
function dropGone(p: Picked, specs: Readonly<Record<string, string>>): void {
  const fileOf = new Map(p.map.tests.map((t) => [t.id, t.file]));
  for (const f of [...p.files]) if (!(f in specs)) p.files.delete(f);
  for (const id of [...p.tests]) if (!((fileOf.get(id) ?? id) in specs)) p.tests.delete(id);
}

export function choose(input: ChooseInput): Choice {
  const { changes } = input;
  const visual = changes.some((c) => paths(c).some(storiesCanSee));
  const whole = wholeChoice(input, visual);
  if (whole) return whole;
  const map = input.map as ImpactMap; // without one, wholeChoice ran everything
  const total = map.tests.length;
  const all = (why: string, reasons: string[]): Choice => ({ mode: 'all', tests: [], files: [], chosen: total, total, visual, reasons: [...reasons, why] });

  const p: Picked = { map, tests: new Set(), files: new Set(), reasons: [], removedTexts: new Set() };
  const isApp = (c: FileChange) => pathKind(c.path) === 'app' || paths(c).some((x) => map.mappable[x]);
  // ADR 048, decision 8: spec IDs choose tests only alongside app code, as a second route to it.
  const withCode = changes.some(isApp);
  for (const c of changes) {
    byNodeLoads(p, c, input.nodeLoads);
    const kind = pathKind(c.path);
    if (kind === 'e2e-test') {
      if (c.status !== 'deleted') {
        p.files.add(c.path);
        p.reasons.push(`${c.path} changed: all of it`);
      }
    } else if (kind === 'spec') {
      if (withCode) specChange(p, c);
    } else if (isApp(c)) appChange(p, c);
    // Anything else (docs, stories, unit tests, tooling, the Tauri shell) runs no end-to-end test,
    // unless a spec loads it in Node (byNodeLoads): a helper, or the recording code.
  }
  byRemovedText(p, input);

  dropGone(p, input.testSources);
  // Every map test that runs, once: in a whole file, or chosen by itself (a test can be both).
  const chosen = map.tests.filter((t) => p.files.has(t.file) || p.tests.has(t.id)).length;
  for (const t of map.tests) if (p.files.has(t.file)) p.tests.delete(t.id);
  if (chosen > total * MAX_SHARE) return all(`${chosen} of ${total} tests chosen (more than ${Math.round(MAX_SHARE * 100)}%)`, p.reasons);
  if (p.tests.size === 0 && p.files.size === 0) return { mode: 'none', tests: [], files: [], chosen: 0, total, visual, reasons: [...p.reasons, 'no end-to-end test runs the changed code'] };
  return { mode: 'some', tests: [...p.tests].sort(), files: [...p.files].sort(), chosen, total, visual, reasons: p.reasons };
}

/** What verify:fast runs after the checks and unit tests, for a choice (ADR 121). */
export interface FastSteps {
  /** The end-to-end tests in Chromium: the chosen ones, or none here. */
  e2e: boolean;
  visual: boolean;
  /** Set when the end-to-end tests and snapshots are left to the full run. */
  deferred?: string;
}

/**
 * [ADR 048, R-101] What verify:fast runs for a change of only docs: the docs and spec checks; with
 * docs/spec among them, the unit tests (a test reads the spec's examples, Q23) and the one structural
 * count a spec file can move (`arch:spec`).
 */
export const docsSteps = (choice: Pick<Choice, 'unitTests'>): string[] =>
  ['docs:check', 'spec:check', ...(choice.unitTests ? ['test', 'arch:spec'] : [])];

/**
 * [ADR 121] verify:fast runs a precise choice; a choice of the whole suite it leaves to the full run,
 * which runs every test in both browsers anyway (77% of verify:fast's runs chose all of it, 2026-10-16).
 */
export function fastSteps(choice: Pick<Choice, 'mode' | 'visual'>): FastSteps {
  if (choice.mode === 'all') return { e2e: false, visual: false, deferred: 'the whole suite was chosen: its end-to-end tests and snapshots run in the full run (ADR 121)' };
  return { e2e: choice.mode === 'some', visual: choice.visual }; // choose() never sets visual for docs
}
