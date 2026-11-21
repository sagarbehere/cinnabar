import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { saveOpenDrafts, useDraft } from './draft';

/** A field over a store of texts by key, showing `key`'s; `saved` records each save. */
function field(
  o: { save?: boolean; sameText?: (a: string, b: string) => boolean; live?: (k: string) => boolean } = {},
) {
  const stored = ref<Record<string, string>>({ a: 'Alpha', b: 'Beta' });
  const key = ref('a');
  const saved: [string, string][] = [];
  const draft = useDraft({
    source: () => stored.value[key.value] ?? '',
    key: () => key.value,
    ...(o.save === false ? {} : { save: (text: string, k: string) => void saved.push([k, text]) }),
    ...(o.sameText ? { sameText: o.sameText } : {}),
    ...(o.live ? { live: o.live } : {}),
  });
  return { stored, key, saved, draft };
}

describe('a field’s draft (R-79)', () => {
  it('[UI-53] follows what is stored, except while typed in: a refresh then keeps the text', async () => {
    const { stored, draft } = field();
    expect(draft.text.value).toBe('Alpha');
    stored.value = { ...stored.value, a: 'Alpha 2' };
    await nextTick();
    expect(draft.text.value).toBe('Alpha 2');

    draft.start();
    draft.text.value = 'Typed';
    stored.value = { ...stored.value, a: 'From the phone' };
    await nextTick();
    expect(draft.text.value).toBe('Typed');
    draft.end();
    stored.value = { ...stored.value, a: 'Typed' };
    await nextTick();
    expect(draft.text.value).toBe('Typed');
  });

  it('[CMD-44] saves to the key it was typed for: a new key saves the old one’s text there first, and shows its own', async () => {
    const { key, saved, draft } = field();
    draft.start();
    draft.text.value = 'Alpha typed';
    key.value = 'b';
    await nextTick();
    expect(saved).toEqual([['a', 'Alpha typed']]);
    expect(draft.text.value).toBe('Beta');
    draft.text.value = 'Beta typed'; // still typing, now for the shown key
    draft.end();
    expect(saved).toEqual([
      ['a', 'Alpha typed'],
      ['b', 'Beta typed'],
    ]);
  });

  it('[UI-53] saves only what changed: focus and blur without typing save nothing; the same text twice, once', () => {
    const { saved, draft } = field();
    draft.start();
    draft.end();
    expect(saved).toEqual([]);
    draft.start();
    draft.text.value = 'Alpha!';
    draft.save(); // Enter
    draft.end(); // then blur
    expect(saved).toEqual([['a', 'Alpha!']]);
  });

  it('a save that returns false keeps the text offered again', () => {
    const stored = ref('5');
    const tries: string[] = [];
    const draft = useDraft({ source: () => stored.value, key: () => 't', save: (text) => (tries.push(text), false) });
    draft.start();
    draft.text.value = 'soon';
    draft.save();
    draft.save();
    expect(tries).toEqual(['soon', 'soon']);
  });

  it('without a save, a new key drops what was typed (a rename form saves by its button)', async () => {
    const { key, saved, draft } = field({ save: false });
    draft.start();
    draft.text.value = 'Half typed';
    key.value = 'b';
    await nextTick();
    expect(saved).toEqual([]);
    expect(draft.text.value).toBe('Beta');
  });

  it('`reset` puts back the stored text; `sameText` lets a stored text that says the same replace the typed one', async () => {
    const { stored, draft } = field({ sameText: (a, b) => a.trim() === b.trim() });
    draft.start();
    draft.text.value = ' Alpha 2 ';
    draft.save(); // saved, and stored trimmed
    stored.value = { ...stored.value, a: 'Alpha 2' };
    await nextTick();
    expect(draft.text.value).toBe('Alpha 2');
    stored.value = { ...stored.value, a: 'From the phone' }; // says something else: the typed text stays
    await nextTick();
    expect(draft.text.value).toBe('Alpha 2');
    draft.text.value = 'Other';
    draft.reset();
    expect(draft.text.value).toBe('From the phone');
  });

  it('a list of ids as the key compares by its ids', async () => {
    const ids = ref<readonly string[]>(['a', 'b']);
    const saved: (readonly string[])[] = [];
    const draft = useDraft({
      source: () => '',
      key: () => ids.value,
      save: (_t, k) => void saved.push(k),
      sameKey: (x, y) => x.join() === y.join(),
    });
    draft.start();
    draft.text.value = 'x';
    ids.value = ['a', 'b']; // a new list, the same tasks
    await nextTick();
    expect(saved).toEqual([]);
    ids.value = ['c'];
    await nextTick();
    expect(saved).toEqual([['a', 'b']]);
  });
});

describe('text typed for what is gone (OQ-21, R-358)', () => {
  it('[UI-53] typed for a task another device deleted: dropped at the blur, at a new key, and when its component goes; what is still there saves', async () => {
    const gone = new Set<string>();
    const scope = effectScope();
    const f = scope.run(() => field({ live: (k) => !gone.has(k) }))!;
    f.draft.start();
    f.draft.text.value = 'Typed for a';
    gone.add('a');
    f.draft.end(); // a blur
    f.draft.start();
    f.draft.text.value = 'Again';
    f.key.value = 'b'; // the pane moves on
    await nextTick();
    f.draft.text.value = 'Typed for b';
    scope.stop(); // its component goes while typed in (B-113)
    expect(f.saved).toEqual([['b', 'Typed for b']]);
  });
});

describe('a field that goes while typed in (B-113)', () => {
  it('[UI-53] saves what was typed as it goes; nothing when nothing changed: not typed in, or put back with Esc', () => {
    const saved: string[] = [];
    const scope = effectScope();
    const [typed, reset, idle] = scope.run(() =>
      ['typed', 'reset', 'idle'].map((name) =>
        useDraft({ source: () => 'Alpha', save: (text) => void saved.push(`${name}: ${text}`) }),
      ),
    )!;
    typed!.start();
    typed!.text.value = 'Alpha, then Beta';
    reset!.start();
    reset!.text.value = 'not wanted';
    reset!.reset(); // Esc
    idle!.text.value = 'shown, never typed in';
    scope.stop(); // the screen closed by Back, no blur first
    expect(saved).toEqual(['typed: Alpha, then Beta']);
  });
});

describe('the drafts being typed in (ADR 175)', () => {
  it('[UI-90] [UI-53] the page hidden saves each draft being typed in, as a blur would, and typing goes on: what is typed after it saves too; one ended is left alone, and one whose component went saved as it went (B-113)', () => {
    const saved: string[] = [];
    const scope = effectScope();
    const [notes, title, gone] = scope.run(() =>
      ['notes', 'title', 'gone'].map((name) =>
        useDraft({ source: () => '', save: (text) => void saved.push(`${name}: ${text}`) }),
      ),
    )!;
    const other = effectScope();
    const unmounted = other.run(() =>
      useDraft({ source: () => '', save: (text) => void saved.push(`unmounted: ${text}`) }),
    )!;
    for (const d of [notes!, title!, gone!, unmounted]) d.start();
    notes!.text.value = 'Call before noon';
    title!.text.value = 'Plan trip';
    unmounted.text.value = 'saved as it went';
    title!.end(); // left its field first
    other.stop(); // its component unmounted while typed in: saved then (B-113), and no longer open
    saveOpenDrafts();
    expect(saved).toEqual(['title: Plan trip', 'unmounted: saved as it went', 'notes: Call before noon']); // `gone` typed nothing new
    notes!.text.value = 'Call before noon, then email'; // typed after the app came back: still typing
    notes!.end();
    expect(saved.at(-1)).toBe('notes: Call before noon, then email');
    saveOpenDrafts(); // nothing is being typed in now
    expect(saved).toHaveLength(4);
    scope.stop();
  });
});
