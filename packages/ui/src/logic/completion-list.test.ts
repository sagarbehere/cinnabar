import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { completionItemId, completionList, type CompletionList, type CompletionRow } from './completion-list';

const row = (id: string, insert = `${id} `): CompletionRow => ({ id, label: id, insert });
/** The fields offered for `/du` in "Call /du": the word is [5, 8). */
const fields = (...ids: string[]): CompletionList => ({ start: 5, end: 8, items: ids.map((id) => row(id)) });

/** Lets the watchers run and the list be placed. */
async function settle() {
  for (let i = 0; i < 4; i++) await nextTick();
}

/** A box with a completion list on a stand-in page: what was revealed, followed and placed, and what the box was told. */
function box(o: { startAt?: 0 | -1; rest?: (after: string) => string } = {}) {
  const completion = ref<CompletionList | null>(null);
  const text = ref('Call /du');
  const anchor = ref<{ left: number; row: { top: number; bottom: number } } | null>({
    left: 40,
    row: { top: 100, bottom: 120 },
  });
  const done: string[] = [];
  const followed = { moved: () => {}, ignore: (_: EventTarget | null) => false, open: 0 };
  const shown = ref({ top: 0, bottom: 800, width: 400 });
  const scope = effectScope();
  const input = {
    focus: () => void done.push('focus'),
    setSelectionRange: (a: number, b: number) => void done.push(`caret ${a}-${b}`),
  };
  const c = scope.run(() =>
    completionList(
      {
        listId: 'qe',
        completion: () => completion.value,
        input: () => input as unknown as HTMLInputElement,
        text: () => text.value,
        anchor: () => anchor.value,
        startAt: o.startAt ?? 0,
        ...(o.rest ? { rest: o.rest } : {}),
        write: (t) => void (done.push(`write ${t}`), (text.value = t)),
        taken: () => void done.push('taken'),
        syncCaret: () => void done.push('sync caret'),
      },
      {
        reveal: (id) => void done.push(`reveal ${id}`),
        follow: (moved, ignore) => {
          Object.assign(followed, { moved, ignore, open: followed.open + 1 });
          return () => void (followed.open -= 1);
        },
        shown: () => shown.value,
        measure: () => ({ contentHeight: 200, width: 160, edge: 8, tallest: 300, gap: 4 }),
      },
    ),
  )!;
  const listEl = { contains: (t: unknown) => t === listEl } as unknown as HTMLElement;
  c.list.value = { el: listEl };
  return { c, completion, text, anchor, shown, done, followed, listEl, stop: () => scope.stop() };
}

describe('a completion list’s highlight', () => {
  it('[CMD-43] the entry’s starts on the first item and again whenever the items change, kept in sight', async () => {
    const b = box();
    b.completion.value = fields('due', 'do');
    await settle();
    expect(b.c.active.value).toBe(0);
    b.c.move(1);
    await settle();
    b.completion.value = fields('due', 'deadline');
    await settle();
    expect(b.c.active.value).toBe(0);
    expect(b.done.filter((d) => d.startsWith('reveal'))).toEqual([
      `reveal ${completionItemId('qe', 0)}`,
      `reveal ${completionItemId('qe', 1)}`,
      `reveal ${completionItemId('qe', 0)}`,
    ]);
    b.stop();
  });

  it('[CMD-43] Down and Up move it round the ends', async () => {
    const b = box();
    b.completion.value = fields('a', 'b', 'c');
    await settle();
    const at = [-1, -1, 1, 1].map((by) => (b.c.move(by), b.c.active.value));
    expect(at).toEqual([2, 1, 2, 0]);
    expect(b.c.highlighted()?.id).toBe('a');
    b.stop();
  });

  it('[UI-97] a value box’s starts on none: Down goes to the first, Up to the last, and nothing is highlighted before', async () => {
    const b = box({ startAt: -1 });
    b.completion.value = fields('a', 'b', 'c');
    await settle();
    expect(b.c.highlighted()).toBeUndefined();
    b.c.move(1);
    expect(b.c.active.value).toBe(0);
    b.c.active.value = -1;
    b.c.move(-1);
    expect(b.c.active.value).toBe(2);
    b.stop();
  });

  it('[CMD-43] with no items, a key moves nothing', () => {
    const b = box();
    b.c.move(1);
    expect(b.c.active.value).toBe(0);
    expect(b.c.highlighted()).toBeUndefined();
    b.stop();
  });
});

describe('an item taken', () => {
  it('[CMD-43] replaces the word completed, the rest of the text kept as the box keeps it; the caret after it, in the box', async () => {
    const b = box({ rest: (after) => after.trimStart() });
    b.text.value = 'Call /du mum';
    b.completion.value = fields('due');
    await settle();
    b.done.length = 0;
    await b.c.take(row('due', '/due '));
    expect(b.done).toEqual(['write Call /due mum', 'taken', 'focus', 'caret 10-10', 'sync caret']);
    b.stop();
  });

  it('[CMD-43] with the list gone meanwhile, nothing is written', async () => {
    const b = box();
    await b.c.take(row('due'));
    expect(b.done).toEqual([]);
    b.stop();
  });
});

describe('where the list goes', () => {
  it('[CMD-43] [UI-97] under what it completes once drawn, and placed again as what is shown moves', async () => {
    const b = box();
    expect(b.c.position.value.maxHeight).toBeNull();
    b.completion.value = fields('due');
    await settle();
    expect(b.c.position.value).toEqual({ left: 40, top: 124, maxHeight: 300 });
    b.anchor.value = { left: 40, row: { top: 700, bottom: 720 } };
    b.followed.moved(); // the keyboard opened, or something around the box scrolled
    await settle();
    expect(b.c.position.value).toEqual({ left: 40, top: 496, maxHeight: 300 }); // above: more room there
    b.shown.value = { top: 0, bottom: 900, width: 400 };
    b.anchor.value = { left: 40, row: { top: 600, bottom: 620 } };
    await settle();
    expect(b.c.position.value.top).toBe(624); // the shown area grew: room below again
    b.stop();
  });

  it('[CMD-43] what is shown is followed only while the list is open, and the list’s own scroll is not a move', async () => {
    const b = box();
    expect(b.followed.open).toBe(0);
    b.completion.value = fields('due');
    await settle();
    expect(b.followed.open).toBe(1);
    expect([b.followed.ignore(b.listEl), b.followed.ignore(null)]).toEqual([true, false]);
    b.completion.value = null;
    await settle();
    expect(b.followed.open).toBe(0);
    b.stop();
  });

  it('[CMD-43] not placed before what it completes is (no anchor yet)', async () => {
    const b = box();
    b.anchor.value = null;
    b.completion.value = fields('due');
    await settle();
    expect(b.c.position.value.maxHeight).toBeNull();
    b.stop();
  });
});
