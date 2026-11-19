import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WAKE_LOG_LIMIT, WAKE_STEPS } from '../../packages/core/src/wake-log';
import { REPO_ROOT } from '../../scripts/lib/paths';

// R-493: the shell writes its own wake-log entries, before any page code runs, so it can't take core's text; it writes
// them as literals instead. Core's reader passes over a step it doesn't know (lesson 6), so a step the shell misspelled
// would vanish from Settings, and its missing line would blame the wrong layer ([UI-113]). This holds the shell's steps,
// keys and length to core's.

const SHELL = readFileSync(join(REPO_ROOT, 'apps/app/src-tauri/src/background.rs'), 'utf8');

/** Each call of the shell's log writers (`note`, `append`), not their definitions: its second argument, as written. */
export function stepArguments(rust: string): string[] {
  return [...rust.matchAll(/(?<!fn\s)\b(?:note|append)\(\s*(?:[^,()]|\([^()]*\))+,\s*([^,)]+)/g)].map((m) => (m[1] ?? '').trim());
}

/** The keys of each `json!({ … })` object in `rust`. */
export function jsonKeys(rust: string): string[][] {
  return [...rust.matchAll(/json!\(\{([^}]*)\}\)/g)].map((m) => [...(m[1] ?? '').matchAll(/"(\w+)"\s*:/g)].map((k) => k[1] ?? ''));
}

describe('the shell writes the wake log core reads (R-493)', () => {
  it('finds each form of a call, and only calls', () => {
    const rust = [
      'fn note(app: &tauri::AppHandle, step: &str, detail: Option<&str>) {',
      'note(&handle, "woken", None);',
      'note(app.handle(), "failed", Some("x"));',
      'note(\n  &expired,\n  "expired",\n  None,\n);',
      'append(&app, &step, detail.as_deref())',
      'if let Err(e) = append(app, step, detail) {',
    ].join('\n');
    expect(stepArguments(rust)).toEqual(['"woken"', '"failed"', '"expired"', '&step', 'step']);
    expect(jsonKeys('json!({ "at": 1, "step": s, "detail": d }) json!({ "at": 1, "step": s })')).toEqual([['at', 'step', 'detail'], ['at', 'step']]);
  });

  it('[UI-113] every step the shell writes is one of core’s; the page’s pass through by name', () => {
    const args = stepArguments(SHELL);
    const literals = args.filter((a) => a.startsWith('"')).map((a) => a.slice(1, -1));
    expect(literals.length).toBeGreaterThanOrEqual(6);
    expect(literals.filter((s) => !(WAKE_STEPS as readonly string[]).includes(s))).toEqual([]);
    // The rest are `note`'s and `log_wake`'s pass-throughs of a step given to them: the page's, typed `WakeStep`.
    expect([...new Set(args.filter((a) => !a.startsWith('"')))].sort()).toEqual(['&step', 'step']);
  });

  it('[UI-113] each entry has the keys core reads, and the shell keeps as many as core shows', () => {
    const keys = jsonKeys(SHELL);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(['at', 'step', 'detail'].slice(0, k.length)).toEqual(k);
    expect(SHELL.match(/const LOG_LIMIT: usize = (\d+);/)?.[1]).toBe(String(WAKE_LOG_LIMIT));
  });
});
