import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeOf } from '../../../../scripts/lib/comments';
import { REPO_ROOT } from '../../../../scripts/lib/paths';
import { takeCheckboxTap } from './checkbox-tap';

describe('a checkbox shows what the app holds (the owner’s iPad, 2026-11-18)', () => {
  it('[UI-106] a tap asks for the other state, and the box stays as the app holds it, mixed included, until the app’s value changes', () => {
    const off = { checked: true, indeterminate: false }; // the box has drawn its own tick: the tap on an off switch
    expect(takeCheckboxTap(off, false)).toBe(true); // asks to turn it on
    expect(off).toEqual({ checked: false, indeterminate: false }); // still off: an action refused (iOS's Don't Allow) leaves it so
    const on = { checked: false, indeterminate: false };
    expect(takeCheckboxTap(on, true)).toBe(false);
    expect(on.checked).toBe(true);
    const mixed = { checked: true, indeterminate: false }; // a tap on a mixed box clears its mixed state
    expect(takeCheckboxTap(mixed, false, true)).toBe(true);
    expect(mixed).toEqual({ checked: false, indeterminate: true });
  });

  it('[UI-106] review F1, F2 of 3b8bf22: every checkbox of the UI reads its tap through `takeCheckboxTap`', () => {
    const dirs = ['packages/ui/src/components', 'apps/app/src'].map((d) => join(REPO_ROOT, d));
    const boxes = dirs.flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.vue'))
        .flatMap((f) => {
          const text = codeOf(f, readFileSync(join(dir, f), 'utf8')); // a commented-out box is none
          return [...text.matchAll(/<input\b[^>]*type="checkbox"[^>]*>/g)].map((m) => ({ file: f, tag: m[0] }));
        }),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(8); // the forms are found (eight since the sidebar count became a choice, ADR 248)
    expect(
      boxes
        .filter((b) => !/@change="[^"]*takeCheckboxTap\(/.test(b.tag))
        .map((b) => `${b.file}: ${b.tag.slice(0, 80)}`),
    ).toEqual([]);
  });
});
