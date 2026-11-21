// [UI-68] What the entry field asks of the app while its text is typed: what a typed repeat will do ([CMD-60]), and the
// option the entry row's group gives a new task ([CMD-29]). Each is asked when what it reads changes, not at every
// keystroke; the last answer stays shown meanwhile, and an answer to older text is dropped (`latestAnswer`).
import { repeatPlanInputs, type EntryGroupValue, type QuickEntry, type TypedRepeatPreview } from '@cinnabar/core';
import { computed, ref, watch, type Ref } from 'vue';
import { latestAnswer } from './latest-answer';
import {
  clearOf,
  repeatRefused,
  type GroupValuer,
  type OwnTint,
  type RepeatPreviewer,
  type RowOwn,
} from './quick-entry';

/** What the field's questions read. */
export interface EntryAsked {
  parsed: Readonly<Ref<QuickEntry>>;
  /** Editing a task: its own values, and those not removed yet. */
  own: () => RowOwn | undefined;
  ownLeft: Readonly<Ref<readonly OwnTint[]>>;
  repeatPreview: () => RepeatPreviewer | undefined;
  groupValue: () => GroupValuer | undefined;
  /** Editing a task: its saved title (a row edit asks no group). */
  saved: () => string | undefined;
}

/** The two answers, and whether Enter is refused for a repeat the write would refuse ([CMD-60]). */
export function useEntryAnswers(a: EntryAsked) {
  // [CMD-60] Asked when what its plan reads changes (core's `repeatPlanInputs`; where the row is, which the app's previewer holds).
  const repeatAnswer = ref<TypedRepeatPreview | null | undefined>(undefined);
  const repeatAsk = computed(() => {
    const { values, title } = a.parsed.value;
    const clear = clearOf(a.own()?.tints ?? [], a.ownLeft.value);
    const inputs = repeatPlanInputs(values, clear);
    return inputs && { key: JSON.stringify(inputs), title, values, clear };
  });
  const askRepeat = latestAnswer<TypedRepeatPreview | null>();
  watch(
    [() => repeatAsk.value?.key ?? null, a.repeatPreview],
    () => {
      // a new previewer: the entry row moved (Tab)
      const typed = repeatAsk.value;
      const previewer = a.repeatPreview();
      return askRepeat(
        async () =>
          typed && previewer
            ? previewer({ title: typed.title, values: typed.values, clear: typed.clear, id: a.own()?.id })
            : null,
        (answer) => (repeatAnswer.value = answer),
      );
    },
    { immediate: true },
  );
  /** [CMD-60] Enter saves nothing while the summary shows a repeat the write would refuse. */
  const refused = computed(() => repeatRefused(a.parsed.value, repeatAnswer.value));

  // [CMD-29] ADR 212: asked when the row moves (a new valuer for another place), a refresh lands, or the properties typed
  // change (core's plan says none once its property is typed); after a change typed, none is shown until the answer.
  const groupAnswer = ref<EntryGroupValue | undefined>(undefined);
  const askGroup = latestAnswer<EntryGroupValue | undefined>();
  const typedKeys = computed(() => Object.keys(a.parsed.value.values.props).sort().join('\n'));
  watch(
    [a.groupValue, typedKeys],
    ([valuer, keys], was) => {
      // a refresh's valuer for the same place keeps the line until it answers; a move or a change typed doesn't
      if (was && (keys !== was[1] || valuer?.place !== was[0]?.place)) groupAnswer.value = undefined;
      const typed = a.parsed.value.values.props;
      return askGroup(
        async () => (valuer && a.saved() === undefined ? valuer.ask(typed) : undefined),
        (answer) => (groupAnswer.value = answer),
      );
    },
    { immediate: true },
  );

  return { repeatAnswer, groupAnswer, refused };
}
