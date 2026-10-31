import { describe, expect, it } from 'vitest';
import { createPageLife } from './page-life';

/** A page whose visibility the test sets, with its listeners. */
function fakePage() {
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) => void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: on };
  const fire = (type: string) => listeners.get(type)?.forEach((l) => l());
  return {
    life: createPageLife({ doc: doc as unknown as Document, win: { addEventListener: on } as unknown as Window }),
    show: (state: DocumentVisibilityState) => ((doc.visibilityState = state), fire('visibilitychange')),
    fire,
  };
}

describe('the page’s lifecycle (ADR 175)', () => {
  it('[UI-90] hidden when its visibility goes to hidden and again on pagehide; shown when visible again, in the order heard', () => {
    const page = fakePage();
    const heard: string[] = [];
    page.life.onHidden(() => heard.push('hidden'));
    page.life.onShown(() => heard.push('shown'));
    expect(page.life.shown()).toBe(true);
    page.show('hidden'); // switched away, locked
    expect(page.life.shown()).toBe(false);
    page.show('visible');
    page.show('hidden'); // the app switcher, then swiped closed
    page.fire('pagehide');
    expect(heard).toEqual(['hidden', 'shown', 'hidden', 'hidden']);
  });
});
