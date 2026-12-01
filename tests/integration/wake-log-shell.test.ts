import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TERMINATED_AGAIN,
  WAKE_END_MS,
  WAKE_KINDS,
  WAKE_LOG_LIMIT,
  WAKE_STEPS,
} from '../../packages/core/src/wake-log';
import { PAGE_WAKE } from '../../apps/app/src/tauri-wakes';
import { REPO_ROOT } from '../../scripts/lib/paths';

// R-493: the shell writes its own wake-log entries, before any page code runs, so it can't take core's text; it writes
// them as literals instead. Core's reader passes over a step it doesn't know (lesson 6), so a step the shell misspelled
// would vanish from Settings, and its missing line would blame the wrong layer ([UI-113]). This holds the shell's steps,
// keys and length to core's.

const SHELL_DIR = join(REPO_ROOT, 'apps/app/src-tauri/src');
/** Every file of the shell's, read from its folder: a step written in a new file is held too (ADR 243 decision 11). */
const SHELL = readdirSync(SHELL_DIR)
  .filter((f) => f.endsWith('.rs'))
  .map((f) => readFileSync(join(SHELL_DIR, f), 'utf8'))
  .join('\n');
/** The wakes' own file, for what only it holds (iOS's refusal). */
const WAKES = readFileSync(join(SHELL_DIR, 'background.rs'), 'utf8');
/** The log's file, kept on iOS and the Mac (ADR 242's amendment, decision 5): what an entry holds, and how many are kept. */
const LOG = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/src/diagnostic_log.rs'), 'utf8');

/** Past a string literal that opens at `i` (`text[i]` is `"`): the index of its closing quote. */
function pastString(text: string, i: number): number {
  for (let j = i + 1; j < text.length; j += 1) {
    if (text[j] === '\\') j += 1;
    else if (text[j] === '"') return j;
  }
  throw new Error(`unclosed string at ${i}`);
}

/** The text inside the brackets that open at `start` (`text[start]` is `(` or `{`), nested ones included; brackets inside a string don't count. */
function bracketed(text: string, start: number): string {
  const [open, close] = text[start] === '(' ? ['(', ')'] : ['{', '}'];
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    if (text[i] === '"') i = pastString(text, i);
    else if (text[i] === open) depth += 1;
    else if (text[i] === close && (depth -= 1) === 0) return text.slice(start + 1, i);
  }
  throw new Error(`unclosed ${open} at ${start}`);
}

/** The arguments of a call's bracketed text, split at its top-level commas. */
function topLevelArgs(inner: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === '"') i = pastString(inner, i);
    else if ('([{'.includes(inner[i]!)) depth += 1;
    else if (')]}'.includes(inner[i]!)) depth -= 1;
    else if (inner[i] === ',' && depth === 0) {
      args.push(inner.slice(from, i).trim());
      from = i + 1;
    }
  }
  return [...args, inner.slice(from).trim()].filter((a) => a !== '');
}

/** Each call of the shell's log writers (`STEP_AT`), not their definitions: its step argument, as written. Every call is read (R-493 review F1). */
export function stepArguments(rust: string): string[] {
  return callArguments(rust, STEP_AT);
}

/** Where each function that writes a step takes it, and its detail: `note(app, step, detail)`, `note_at(app, at, step,
 * detail)`, and `stop(id, step, timed)`, which writes its step through `note` (ADR 236). */
const STEP_AT: Record<string, number> = { note: 1, note_at: 2, stop: 1 };
const DETAIL_AT: Record<string, number> = { note: 2, note_at: 3 };

/** The argument at each call's place in `at`, by the function called, as written. */
function callArguments(rust: string, at: Record<string, number>): string[] {
  const called = new RegExp(`(?<!fn\\s)\\b(${Object.keys(at).join('|')})\\(`, 'g');
  return [...rust.matchAll(called)].map(
    (m) => topLevelArgs(bracketed(rust, m.index + m[0].length - 1))[at[m[1] ?? ''] ?? -1] ?? '',
  );
}

/** Each call's detail argument (`DETAIL_AT`), as written (`None` for none). */
export function detailArguments(rust: string): string[] {
  return callArguments(rust, DETAIL_AT);
}

/** The keys of each `json!({ … })` object in `rust`, every one read whatever it nests. */
export function jsonKeys(rust: string): string[][] {
  return [...rust.matchAll(/json!\(\{/g)].map((m) =>
    topLevelArgs(bracketed(rust, m.index + m[0].length - 1)).map((kv) => kv.match(/^"(\w+)"\s*:/)?.[1] ?? kv),
  );
}

describe('the shell writes the wake log core reads (R-493)', () => {
  it('finds each form of a call, and only calls', () => {
    const rust = [
      'fn note(app: &tauri::AppHandle, step: &str, detail: Option<&str>) {',
      'note(&handle, "woken", None);',
      'note(app.handle(), "failed", Some("x (y, z"));',
      'note(&h.get(x(1)), "deep", None);',
      'note(\n  &expired,\n  "expired",\n  None,\n);',
      'note(&app, &step, detail.as_deref())',
      'fn note_at(app: &tauri::AppHandle, at: u64, step: &str, detail: Option<&str>) {',
      'note_at(app, woken_at, "joined", Some(&given));',
      'move || stop(id, "ended", false)',
      'append_all(app, at, &[(step, detail)])', // a writer below the step's: not a call that names one
    ].join('\n');
    expect(stepArguments(rust)).toEqual(['"woken"', '"failed"', '"deep"', '"expired"', '&step', '"joined"', '"ended"']);
    expect(detailArguments(rust)).toEqual([
      'None',
      'Some("x (y, z")',
      'None',
      'None',
      'detail.as_deref()',
      'Some(&given)',
    ]);
    expect(jsonKeys('json!({ "at": 1, "step": s, "detail": d }) json!({ "at": f({ x: 1 }), "step": s })')).toEqual([
      ['at', 'step', 'detail'],
      ['at', 'step'],
    ]);
    expect(jsonKeys('json!({ "at": 1, other })')).toEqual([['at', 'other']]); // a key not written as a string is read as itself, and fails
  });

  it('[UI-113] ADR 232 decision 7: no line the shell writes carries an error’s words, only its kind (`ns_error_kind`, `rust_error_kind`)', () => {
    const details = detailArguments(SHELL);
    expect(details.length).toBeGreaterThan(5); // every call was read
    // an error's description, its Display, or its fields formatted in: each may quote what failed
    expect(details.filter((d) => /localizedDescription|\.to_string\(\)|\{e(:\?)?\}|description\(\)/.test(d))).toEqual(
      [],
    );
    const reason = WAKES.match(/let reason = ([^;]+);/)?.[1] ?? '';
    expect(reason).toMatch(/ns_error_kind/); // iOS's refusal, formatted into its line
    expect(detailArguments('note(&page, "unreached", Some(&e.localizedDescription().to_string()));')).toEqual([
      'Some(&e.localizedDescription().to_string())',
    ]);
  });

  it('[UI-113] every step the shell writes is one of core’s; the page’s pass through by name', () => {
    const args = stepArguments(SHELL);
    const literals = args.filter((a) => a.startsWith('"')).map((a) => a.slice(1, -1));
    expect(literals.length).toBeGreaterThanOrEqual(6);
    expect(literals.filter((s) => !(WAKE_STEPS as readonly string[]).includes(s))).toEqual([]);
    // The rest is `note`'s pass-through of a step given to it; the page's own pass through `log_wake_lines`, typed `WakeStep`.
    expect([...new Set(args.filter((a) => !a.startsWith('"')))].sort()).toEqual(['step']);
  });

  it('[UI-113] ADR 243 decision 11: the page’s process ended is written by core’s step, again within a minute by core’s detail', () => {
    expect(SHELL).toContain('note(app, "terminated", None);');
    expect(SHELL).toContain(`note(app, "terminated", Some("${TERMINATED_AGAIN}"));`);
    expect(SHELL).toMatch(/on_web_content_process_terminate\(diagnostic_log::process_ended\)/);
  });

  it('[UI-113] each entry has the keys core reads, and the shell keeps as many as core shows', () => {
    const keys = jsonKeys(LOG);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(['at', 'step', 'detail'].slice(0, k.length)).toEqual(k);
    expect(LOG.match(/const LOG_LIMIT: usize = (\d+);/)?.[1]).toBe(String(WAKE_LOG_LIMIT));
  });

  it('[UI-108] the shell ends a wake the page hasn’t finished at core’s moment (ADR 208 decision 15)', () => {
    expect(SHELL.match(/const END_SECONDS: u64 = (\d+);/)?.[1]).toBe(String(WAKE_END_MS / 1000));
  });

  it('[UI-108] [UI-113] ADR 231: the shell’s kinds of wake are core’s, in order, and it calls the page’s wake function by the page’s name', () => {
    const words = [...SHELL.matchAll(/Kind::(\w+) => "(\w+)"/g)].map((m) => m[2]);
    expect(words).toEqual([...WAKE_KINDS]);
    expect(SHELL.match(/const PAGE_WAKE: &str = "(\w+)";/)?.[1]).toBe(PAGE_WAKE);
  });
});
