import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from '../../scripts/lib/paths';
import { codeOf } from '../../scripts/lib/comments';

// [UI-88] D76: on the phone a modal stands where the toasts stand, so a toast its own controls make while it stays open
// would show behind it, unseen (the owner, 2026-11-19: Add a device's *Copy* said nothing). Every modal with a control
// that says what it did while staying open (a *Copy*) hosts the toasts (`useToastHost`).

/** A modal: it opens reka's dialog. */
const isModal = (text: string) => /<DialogContent\b/.test(text);
/** A control that toasts while the modal stays open: a *Copy*. */
const copies = (text: string) => /emit\('copy'\)/.test(text);
const hosts = (text: string) => /useToastHost\(/.test(text);

describe('toasts a sheet’s own controls make on the phone', () => {
  it('[UI-88] the check tells a modal with a Copy that hosts its toasts from one that doesn’t', () => {
    const modal = '<DialogContent><button @click="emit(\'copy\')">Copy</button></DialogContent>';
    expect([isModal(modal) && copies(modal) && !hosts(modal), hosts(`${modal}\nuseToastHost(() => el)`)]).toEqual([
      true,
      true,
    ]);
    expect(isModal('<div><button @click="emit(\'copy\')" /></div>')).toBe(false); // not a modal: its toasts aren't covered
  });

  it('[UI-88] every modal with a Copy hosts its toasts', () => {
    const files = readSources(REPO_ROOT, ['packages/ui/src/components/**/*.vue']).map((f) => ({
      path: f.path,
      content: codeOf(f.path, f.content),
    }));
    const copying = files.filter((f) => isModal(f.content) && copies(f.content));
    expect(copying.length).toBeGreaterThanOrEqual(2); // Add a device and the sync dialog: the scan found them
    expect(copying.filter((f) => !hosts(f.content)).map((f) => f.path)).toEqual([]);
  });
});
