import { parseQuickEntry, type EntryGroupValue, type TypedRepeatPreview } from '@cinnabar/core';
import { propertyDef as prop } from '@cinnabar/core/testing';
import { asPropKey } from '@cinnabar/filter';
import { FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { computed, effectScope, nextTick, ref, type Ref } from 'vue';
import { useEntryAnswers } from './entry-answers';
import type { GroupValuer, OwnTint, RepeatPreviewer, RowOwn } from './quick-entry';

const properties = [prop('priority', 'Priority', 'select', ['P1', 'P2'], 'a')];
const repeats: TypedRepeatPreview = { ok: true, value: { phrase: 'every Mon', dates: {} } };
const p1: EntryGroupValue = { kind: 'property', key: asPropKey('priority'), option: fixtureOptionId('P1') };

/** Lets the watchers run and the answers they asked for arrive. */
async function settle() {
  for (let i = 0; i < 5; i++) await nextTick();
}

/** The field's text, the previewer and valuer the app gives, and what each was asked. */
function field(o: { saved?: string; own?: RowOwn; ownLeft?: Ref<readonly OwnTint[]> } = {}) {
  const text = ref('');
  const asked: Parameters<RepeatPreviewer>[0][] = [];
  const groupAsked: string[] = [];
  const answers = { repeat: repeats as TypedRepeatPreview | null, group: p1 as EntryGroupValue | undefined };
  const previewer = ref<RepeatPreviewer>(async (typed) => (asked.push(typed), answers.repeat));
  const valuer = (place: string): GroupValuer => ({
    place,
    ask: async (typed) => (groupAsked.push(`${place} ${JSON.stringify(typed)}`), answers.group),
  });
  const groupValuer = ref<GroupValuer | undefined>(valuer('top'));
  const scope = effectScope();
  const got = scope.run(() =>
    useEntryAnswers({
      parsed: computed(() => parseQuickEntry(text.value, { properties, today: FIXTURE_TODAY, weekStart: 1 })),
      own: () => o.own,
      ownLeft: o.ownLeft ?? ref([]),
      repeatPreview: () => previewer.value,
      groupValue: () => groupValuer.value,
      saved: () => o.saved,
    }),
  )!;
  return { text, asked, groupAsked, answers, previewer, groupValuer, valuer, got, stop: () => scope.stop() };
}

describe('what a typed repeat will do, asked of the app', () => {
  it('[UI-68] [CMD-60] with no repeat typed nothing is asked and nothing shows', async () => {
    const f = field();
    f.text.value = 'Water plants';
    await settle();
    expect(f.asked).toEqual([]);
    expect(f.got.repeatAnswer.value).toBeNull();
    f.stop();
  });

  it('[UI-68] [CMD-60] a repeat typed is asked once, with the title and values; typing more of the title asks nothing new', async () => {
    const f = field();
    f.text.value = 'Water every mon';
    await settle();
    expect(f.asked.map((a) => [a.title, a.values.repeat !== undefined, a.id])).toEqual([['Water', true, undefined]]);
    expect(f.got.repeatAnswer.value).toEqual(repeats);
    f.text.value = 'Water the plants every mon';
    await settle();
    expect(f.asked).toHaveLength(1); // the plan reads no title: the last answer stays
    f.text.value = 'Water the plants every tue';
    await settle();
    expect(f.asked).toHaveLength(2);
    f.stop();
  });

  it('[UI-68] [CMD-60] the entry row moved (a new previewer): asked again for the same text', async () => {
    const f = field();
    f.text.value = 'Water every mon';
    await settle();
    f.previewer.value = async (typed) => (f.asked.push(typed), repeats);
    await settle();
    expect(f.asked).toHaveLength(2);
    f.stop();
  });

  it('[UI-68] [CMD-60] a row edit asks with its task’s id', async () => {
    const own = { id: 't1', tints: [] } as unknown as RowOwn;
    const f = field({ own, saved: 'Water' });
    f.text.value = 'Water every mon';
    await settle();
    expect(f.asked[0]?.id).toBe('t1');
    f.stop();
  });

  it('[UI-68] [CMD-60] [CMD-44] removing a row’s own tint asks again with that field cleared, for the same text', async () => {
    const due = { id: 'due_date', field: 'due_date', label: 'due Fri 2 Oct', name: 'Due date' } as OwnTint;
    const own = { id: 't1', tints: [due] } as unknown as RowOwn;
    const ownLeft = ref<readonly OwnTint[]>([due]);
    const f = field({ own, saved: 'Water', ownLeft });
    f.text.value = 'Water every mon';
    await settle();
    expect(f.asked.map((a) => a.clear)).toEqual([undefined]);
    ownLeft.value = [];
    await settle();
    expect(f.asked.map((a) => a.clear)).toEqual([undefined, { tags: [], fields: ['due_date'] }]);
    f.stop();
  });

  it('[CMD-60] Enter is refused while the answer is a refusal of the repeat typed, and not once the repeat is gone', async () => {
    const f = field();
    f.answers.repeat = { ok: false, problem: 'ends before its first date' };
    f.text.value = 'Water every mon';
    await settle();
    expect(f.got.refused.value).toBe(true);
    f.text.value = 'Water';
    await settle();
    expect(f.got.refused.value).toBe(false);
    f.stop();
  });
});

describe('the option the entry row’s group gives a new task', () => {
  it('[CMD-29] asked with the properties typed, and shown', async () => {
    const f = field();
    await settle();
    expect(f.groupAsked).toEqual(['top {}']);
    expect(f.got.groupAnswer.value).toEqual(p1);
    f.stop();
  });

  it('[CMD-29] a row edit asks nothing: it gives no group', async () => {
    const f = field({ saved: 'Water' });
    await settle();
    expect(f.groupAsked).toEqual([]);
    expect(f.got.groupAnswer.value).toBeUndefined();
    f.stop();
  });

  it('[CMD-29] a refresh’s valuer for the same place keeps the line until it answers; a move clears it at once', async () => {
    const f = field();
    await settle();
    f.groupValuer.value = f.valuer('top');
    await nextTick();
    expect(f.got.groupAnswer.value).toEqual(p1); // kept while the new one is asked
    f.groupValuer.value = f.valuer('below t1');
    await nextTick();
    expect(f.got.groupAnswer.value).toBeUndefined(); // another place: the old answer is not this place's
    await settle();
    expect(f.got.groupAnswer.value).toEqual(p1);
    f.stop();
  });

  it('[CMD-29] typing the property clears the line until the answer, and asks with what was typed', async () => {
    const f = field();
    await settle();
    f.answers.group = undefined;
    f.text.value = 'Fix /priority p2';
    await nextTick();
    expect(f.got.groupAnswer.value).toBeUndefined();
    await settle();
    expect(f.groupAsked.at(-1)).toBe(`top {"priority":"${fixtureOptionId('P2')}"}`);
    f.text.value = 'Fix the gutter /priority p2';
    await settle();
    expect(f.groupAsked).toHaveLength(2); // the title changed, not the properties typed: not asked again
    f.stop();
  });
});
