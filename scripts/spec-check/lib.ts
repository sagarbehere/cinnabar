/**
 * spec-check: keeps docs/spec IDs and tests linked. Conventions are documented in docs/README.md.
 * Pure functions only; file and git access live in scripts/spec-check.ts (from the working directory, its one root).
 */
import { isCode, isSpecTest, pathKind, type SourceFile } from '../lib/paths';
import { arg } from '../lib/argv';
import { FRONTMATTER, SPEC_ID, specFrontmatter } from '../lib/spec-ids';

const BULLET_DEF = new RegExp(`^\\s*[-*]\\s+\\*\\*${SPEC_ID}\\*\\*`);
const TABLE_DEF = new RegExp(`^\\s*\\|\\s*\\*\\*${SPEC_ID}\\*\\*\\s*\\|`);
const ANY_REF = new RegExp(SPEC_ID, 'g');
// A test's title: it('…'), test.each(...)('…'), it.skip("…") and so on; a suite's: describe('…'). Only a test's
// title counts an ID as tested: a suite's IDs would mark every one tested by any test under it. A suite's
// title is still read, so an unknown ID there is an error too.
const titleOf = (fn: string, after: string) =>
  new RegExp(`\\b(?:${fn})${after}(?:\\([^)]*\\))?\\(\\s*(['"\`])((?:\\\\.|(?!\\1)[^\\\\])*)\\1`, 'g');
/** `it`, `test`, `test.each(…)`, `it.skip` and so on, but not Playwright's suite, `test.describe`. */
const TEST_TITLE = titleOf('it|test', '(?:\\.(?!describe\\b)\\w+)*');
/** `describe`, and Playwright's `test.describe` (`.serial`, `.parallel`, …). */
const SUITE_TITLE = titleOf('describe|test\\.describe', '(?:\\.\\w+)*');
const ANY_DEF_SHAPE = /\*\*\[([A-Z]+-\d+)\]\*\*/;
const PHASE_MARKER = /\(phase (\d+)\)/;
const MANUAL_MARKER = /\(manual:([^)]*)\)/;

export type { SourceFile } from '../lib/paths';

export interface SpecId {
  id: string;
  file: string;
  line: number;
  phase: number;
  manual: boolean;
}

export interface Report {
  errors: string[];
  warnings: string[];
  info: string[];
}

interface Frontmatter {
  areas: string[];
  phase: number;
}

function readFrontmatter(file: SourceFile, errors: string[]): Frontmatter | null {
  if (!FRONTMATTER.test(file.content)) {
    errors.push(`${file.path}: missing YAML frontmatter with \`areas\` and \`phase\``);
    return null;
  }
  const data = specFrontmatter(file.content) as Partial<Frontmatter> | null;
  const areas = data?.areas;
  const phase = data?.phase;
  if (!Array.isArray(areas) || typeof phase !== 'number') {
    errors.push(`${file.path}: frontmatter needs \`areas: [..]\` and a numeric \`phase\``);
    return null;
  }
  return { areas, phase };
}

export function parseSpecIds(files: SourceFile[], errors: string[]): SpecId[] {
  const ids: SpecId[] = [];
  for (const file of files) {
    const fm = readFrontmatter(file, errors);
    if (!fm) continue;
    const lines = file.content.split('\n');
    lines.forEach((text, i) => {
      const line = i + 1;
      const def = BULLET_DEF.exec(text) ?? TABLE_DEF.exec(text);
      if (!def) {
        const shape = ANY_DEF_SHAPE.exec(text);
        if (shape && /^\s*([-*]|\|)/.test(text)) {
          errors.push(
            `${file.path}:${line}: malformed spec ID **[${shape[1]}]** (expected a known area and two digits, or three from 100)`,
          );
        }
        return;
      }
      const id = def[1] as string;
      const area = id.split('-')[0] as string;
      if (!fm.areas.includes(area)) {
        errors.push(`${file.path}:${line}: ${id} uses area ${area}, which is not in this file's frontmatter areas`);
      }
      const phaseMatch = PHASE_MARKER.exec(text);
      const manualMatch = MANUAL_MARKER.exec(text);
      if (manualMatch && !manualMatch[1]?.trim()) {
        errors.push(`${file.path}:${line}: ${id} is marked (manual:) but does not say how to check it`);
      }
      ids.push({
        id,
        file: file.path,
        line,
        phase: phaseMatch ? Number(phaseMatch[1]) : fm.phase,
        manual: Boolean(manualMatch),
      });
    });
  }
  return ids;
}

/** The test titles in a test file's text, in order (`suites`: the suites' titles instead). */
export const testTitles = (content: string, o: { suites?: boolean } = {}): string[] =>
  [...content.matchAll(o.suites ? SUITE_TITLE : TEST_TITLE)].map((t) => t[2] ?? '');

/** Spec IDs named in test titles (not in comments or other code; `suites`: in the suites' titles instead). */
export function collectTestRefs(testFiles: SourceFile[], o: { suites?: boolean } = {}): Map<string, string[]> {
  const refs = new Map<string, string[]>();
  for (const file of testFiles) {
    const titles = testTitles(file.content, o).join('\n');
    for (const m of titles.matchAll(ANY_REF)) {
      const id = m[1] as string;
      const where = refs.get(id) ?? [];
      if (!where.includes(file.path)) where.push(file.path);
      refs.set(id, where);
    }
  }
  return refs;
}

/**
 * IDs from earlier phases must have tests (errors). IDs of the current phase without tests are
 * reported as a to-do count, unless `strictCurrent` (the phase exit check) makes them errors too.
 */
export function checkSpec(
  specFiles: SourceFile[],
  testFiles: SourceFile[],
  currentPhase: number,
  { strictCurrent = false }: { strictCurrent?: boolean } = {},
): Report {
  const report: Report = { errors: [], warnings: [], info: [] };
  const ids = parseSpecIds(specFiles, report.errors);
  const known = new Map<string, SpecId>();

  for (const spec of ids) {
    const prior = known.get(spec.id);
    if (prior) {
      report.errors.push(
        `${spec.file}:${spec.line}: duplicate spec ID ${spec.id} (first defined at ${prior.file}:${prior.line})`,
      );
    } else {
      known.set(spec.id, spec);
    }
  }

  // References inside the spec itself must point at real IDs.
  for (const file of specFiles) {
    file.content.split('\n').forEach((text, i) => {
      for (const m of text.matchAll(ANY_REF)) {
        if (!known.has(m[1] as string)) {
          report.errors.push(`${file.path}:${i + 1}: reference to unknown spec ID ${m[1]}`);
        }
      }
    });
  }

  const refs = collectTestRefs(testFiles);
  for (const [id, where] of [...refs, ...collectTestRefs(testFiles, { suites: true })]) {
    if (!known.has(id)) report.errors.push(`${where.join(', ')}: test references unknown spec ID ${id}`);
  }

  let deferred = 0;
  let manual = 0;
  let covered = 0;
  const todo: SpecId[] = [];
  for (const spec of known.values()) {
    if (spec.manual) {
      manual++;
    } else if (refs.has(spec.id)) {
      covered++;
    } else if (spec.phase < currentPhase || (spec.phase === currentPhase && strictCurrent)) {
      report.errors.push(`${spec.file}:${spec.line}: ${spec.id} (phase ${spec.phase}) has no test referencing it`);
    } else if (spec.phase === currentPhase) {
      todo.push(spec);
    } else {
      deferred++;
    }
  }
  report.info.push(
    `${known.size} spec IDs: ${covered} tested, ${manual} manual, ${todo.length} still to test in phase ${currentPhase}, ${deferred} scheduled later`,
  );
  return report;
}

// ---------------------------------------------------------------------------
// Diff rule (brief §17.2 check 4): spec and code change together.

const WAIVER = /^no-spec-change:\s*\S+/m;
const VISUAL = /^visual-change:\s*\S+/m;

export function checkDiff(changed: string[], message: string, strict: boolean): Report {
  const report: Report = { errors: [], warnings: [], info: [] };
  const specChanged = changed.some((p) => pathKind(p) === 'spec');
  const adrChanged = changed.some((p) => p.startsWith('docs/adr/'));
  const testChanged = changed.some(isSpecTest); // a test whose spec IDs count (§2): not a script's, not a helper (R-167)
  const codeChanged = changed.some(isCode); // packages, apps and the Tauri shell (ADR 046, Q21)

  const problems: string[] = [];
  // [UI-28] Updated visual snapshots need an explicit reason.
  if (changed.some((p) => p.startsWith('tests/visual/__snapshots__/')) && !VISUAL.test(message)) {
    const message = 'visual snapshots changed without a `visual-change: <what and why>` line in the commit message';
    if (strict) report.errors.push(message);
    else report.warnings.push(message);
  }
  if (specChanged && !testChanged) problems.push('docs/spec changed but no test changed');
  if (codeChanged && !specChanged && !adrChanged)
    problems.push('code (packages/ or apps/) changed without a docs/spec or docs/adr change');
  if (problems.length === 0) return report;

  if (WAIVER.test(message)) {
    report.info.push(`diff rule waived by no-spec-change: (${problems.join('; ')})`);
  } else if (strict) {
    report.errors.push(
      ...problems.map((p) => `${p}. Add a \`no-spec-change: <reason>\` line to the commit message if intended.`),
    );
  } else {
    report.warnings.push(...problems);
  }
  return report;
}

/**
 * [ADR 046, Q21] The diff rule on CI: each commit of a push against its own message, so a waiver in
 * one commit never covers another. Messages are prefixed with the commit's short hash.
 */
export function checkCommits(commits: readonly { sha: string; changed: string[]; message: string }[]): Report {
  const report: Report = { errors: [], warnings: [], info: [] };
  for (const c of commits) {
    const r = checkDiff(c.changed, c.message, true);
    const tag = (m: string) => `${c.sha.slice(0, 7)}: ${m}`;
    report.errors.push(...r.errors.map(tag));
    report.warnings.push(...r.warnings.map(tag));
    report.info.push(...r.info.map(tag));
  }
  return report;
}

/** Which change spec:check judges, from its arguments and environment (R-165: out of its entry point). */
export type DiffMode =
  | { kind: 'none' }
  /** The commit-msg hook (ADR 046, Q21): the staged change, strictly against the message git wrote. */
  | { kind: 'message'; file: string }
  /** CI: each commit since `base` against its own message; a base of zeros (a new branch's push) checks none. */
  | { kind: 'commits'; base: string }
  | { kind: 'staged' }
  | { kind: 'working' };

export function diffMode(argv: readonly string[], env: Readonly<Record<string, string | undefined>>): DiffMode {
  if (argv.includes('--no-diff')) return { kind: 'none' };
  const file = arg('--message-file', argv);
  if (file) return { kind: 'message', file };
  if (env.CI) {
    const base = env.SPEC_CHECK_BASE || 'HEAD~1';
    return /^0+$/.test(base) ? { kind: 'none' } : { kind: 'commits', base };
  }
  return { kind: argv.includes('--staged') ? 'staged' : 'working' };
}
