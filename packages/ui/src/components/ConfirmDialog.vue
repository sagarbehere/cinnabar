<script setup lang="ts">
// A small modal question with a few answers, each with its key ([TREE-11], ADR 044; [UI-67], ADR 105): Enter
// picks the default one, or with none the focused answer; a letter picks its answer, Esc cancels. [UI-93] It may say
// more under the question (`detail`) and offer *Export first* (`QUESTION_KEYS.exportFirst`, [EXP-01]'s export) before an
// answer that removes data.
import {
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui';
import { computed, onMounted, ref } from 'vue';
import { keyName, QUESTION_KEYS, type AnswerLetter } from '@cinnabar/core';
import { useCommand, useKeyNotation, useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';
import ExportFirstButton from './ExportFirstButton.vue';

export interface ConfirmChoice {
  value: string;
  label: string;
  /** A letter that picks it (declared in core's `QUESTION_KEYS`); the default choice is Enter, and Cancel is Esc. */
  key?: AnswerLetter;
  default?: boolean;
  /** It throws something away (the editor's "Discard", ADR 105): drawn as a destructive answer. */
  danger?: boolean;
}

const props = defineProps<{
  title: string;
  message: string;
  choices: readonly ConfirmChoice[];
  /** What cancelling says ("Keep editing"); "Cancel" by default. */
  cancelLabel?: string | undefined;
  /** [UI-93] Paragraphs under the question, in the body's weight. */
  detail?: readonly string[];
  /** [UI-93] Offers *Export first*, which runs data.export and leaves the question open. */
  exportFirst?: boolean;
}>();
const emit = defineEmits<{ choose: [value: string]; cancel: [] }>();

const buttons = ref<HTMLButtonElement[]>([]);
const cancelButton = ref<HTMLButtonElement>();
/** The default answer's button, found by its value (Vue doesn't promise a `v-for` ref list's order). */
const defaultButton = () => buttons.value.find((b) => b.dataset.value === props.choices.find((c) => c.default)?.value);
// The default answer has the focus; with none, cancelling does (the editor's "Keep editing", [UI-67]).
const focusDefault = () => (defaultButton() ?? cancelButton.value)?.focus();
onMounted(focusDefault);

// [CMD-07] Each key as this platform shows it (ADR 102 decision 5).
const keyText = useKeyText();
const notation = useKeyNotation(); // a choice's own letter, which this dialog binds from the same field (ADR 165)
const keyLabel = (c: ConfirmChoice) => (c.default ? keyText(QUESTION_KEYS.choose) : c.key && notation(c.key));
const escape = computed(() => keyText(QUESTION_KEYS.cancel)); // [UI-86] goes after a touch, back with a key
const { run } = useCommand();

// Its keys (ADR 102): a modal scope from the start, so a key pressed before the focus reaches it is
// still its own, and none reaches the list behind it. A button moved to with Tab presses on Enter.
// Its keys are `QUESTION_KEYS`: as typed, Shift or not; with Mod, Ctrl or Alt none is its own.
const answer = (choice: ConfirmChoice | undefined) => (choice ? () => emit('choose', choice.value) : undefined);
useKeymap({
  layer: 'dialog',
  modal: true,
  inFields: true,
  run: bindKeys(QUESTION_KEYS, {
    cancel: () => () => emit('cancel'),
    // Another of its buttons moved to with Tab presses itself; else Enter is the default answer (review F1 of d1fe46b).
    choose: () =>
      enterRunsDefault(document.activeElement?.closest('.cf-dialog'), defaultButton())
        ? answer(props.choices.find((c) => c.default))
        : undefined,
    letter: (keys) => answer(props.choices.find((c) => c.key === keyName(keys))),
    exportFirst: () => (props.exportFirst ? () => run('data.export', {}) : undefined), // [EXP-01] ADR 164, as its button
  }),
});
</script>

<template>
  <AlertDialogRoot :open="true">
    <AlertDialogPortal>
      <AlertDialogOverlay class="modal-overlay" />
      <!-- Focus goes to the default answer, not (as reka would) to the first button, Cancel. -->
      <AlertDialogContent
        class="cf-dialog modal-dialog"
        @escape-key-down.prevent
        @open-auto-focus.prevent="focusDefault"
      >
        <AlertDialogTitle class="visually-hidden">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="cf-message">{{ message }}</AlertDialogDescription>
        <p v-for="d in detail" :key="d" class="cf-detail">{{ d }}</p>
        <div class="modal-actions">
          <ExportFirstButton v-if="exportFirst" class="modal-actions-left" :keys="QUESTION_KEYS.exportFirst" />
          <button
            ref="cancelButton"
            type="button"
            class="button dialog-button"
            :title="withKey(cancelLabel ?? 'Cancel', escape)"
            @click="emit('cancel')"
          >
            {{ cancelLabel ?? 'Cancel' }} <kbd v-if="escape">{{ escape }}</kbd>
          </button>
          <button
            v-for="c in choices"
            :key="c.value"
            ref="buttons"
            :data-value="c.value"
            type="button"
            class="button dialog-button"
            :class="{ 'button-primary': c.default && !c.danger, 'button-danger': c.danger }"
            :title="withKey(c.label, keyLabel(c))"
            @click="emit('choose', c.value)"
          >
            {{ c.label }} <kbd v-if="keyLabel(c)">{{ keyLabel(c) }}</kbd>
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style>
.cf-dialog {
  --dialog-top: 22vh;
}

.cf-message {
  margin: 0; /* the buttons' row keeps its own 18px above it */
  font-size: var(--text-body);
  font-weight: var(--weight-strong);
  line-height: var(--leading-text);
}

.cf-detail {
  margin: var(--space-3) 0 0;
  font-size: var(--text-body);
  line-height: var(--leading-text);
}
</style>
