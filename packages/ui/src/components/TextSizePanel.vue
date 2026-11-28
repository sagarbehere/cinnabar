<script setup lang="ts">
// [UI-94] The text size panel (ADR 184 decision 2): a slider between a small and a large "A", one pixel a step, the
// app's text following it as it moves; a sample line; *Default*, which forgets the choice; Done. A dialog, a sheet
// on the phone ([UI-88]). The slider takes the four arrows, Home and End itself, as a range input does. Its touch moves stop
// at it: on iOS a modal dialog's scroll lock (Reka's `useBodyScrollLock`, on the document) cancels every move outside a
// scroller, and the knob wouldn't follow a finger (the owner's iPhone, 2026-10-31).
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';
import { TEXT_SIZE_KEYS, TEXT_SIZES } from '@cinnabar/core';
import { computed, ref } from 'vue';
import { useCommand, useKeyText, withKey } from '../logic/key-hints';
import { textSizeText } from '../logic/text-size';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';

defineProps<{
  /** This device's text size now, in pixels. */
  size: number;
  /** Whether a size is kept on this device, the default's own size included (R-270, D73): *Default* forgets it. */
  chosen: boolean;
}>();
const emit = defineEmits<{ close: [] }>();

const { run } = useCommand();
/** [CMD-54] Each step of the slider keeps its size; *Default* keeps none. */
const setSize = (size: number | null) => run('settings.textSize', { args: { size } });

const slider = ref<HTMLInputElement>();
const content = ref<{ $el: HTMLElement }>();
const doneButton = ref<HTMLButtonElement>();
/** The slider takes the focus as the dialog opens, so the arrows move it at once. */
function focusSlider(e: Event) {
  e.preventDefault();
  slider.value?.focus();
}
/** *Default*, which then can't be pressed again: the slider keeps the focus, so the arrows still move it. */
function toDefault() {
  setSize(null);
  slider.value?.focus();
}

useKeymap({
  layer: 'dialog',
  modal: true,
  inFields: true,
  // Enter is Done, but on another button (*Default*, reached by Tab) that button's own (review F3 of 9bd4345)
  run: bindKeys(TEXT_SIZE_KEYS, {
    done: () => (enterRunsDefault(content.value?.$el, doneButton.value) ? () => emit('close') : undefined),
    close: () => () => emit('close'),
  }),
});

const keyText = useKeyText();
const enter = computed(() => keyText(TEXT_SIZE_KEYS.done)); // [UI-86] goes after a touch, back with a key
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        ref="content"
        class="ts-dialog modal-dialog"
        tabindex="-1"
        @escape-key-down.prevent
        @interact-outside.prevent
        @open-auto-focus="focusSlider"
      >
        <DialogTitle class="modal-title">Text size</DialogTitle>
        <DialogDescription class="visually-hidden"
          >The size of a task’s title on this device; the app’s other text follows it.</DialogDescription
        >

        <div class="ts-slider">
          <span class="ts-small" aria-hidden="true">A</span>
          <input
            ref="slider"
            type="range"
            class="ts-range"
            aria-label="Text size"
            :aria-valuetext="textSizeText(size)"
            :min="TEXT_SIZES.min"
            :max="TEXT_SIZES.max"
            step="1"
            :value="size"
            @input="setSize(Number(($event.target as HTMLInputElement).value))"
            @touchmove.stop
          />
          <span class="ts-large" aria-hidden="true">A</span>
        </div>
        <p class="ts-size">{{ textSizeText(size) }}</p>
        <p class="ts-sample">Call the electrician about the inverter</p>

        <div class="modal-actions">
          <button type="button" class="button dialog-button modal-actions-left" :disabled="!chosen" @click="toDefault">
            Default
          </button>
          <button
            ref="doneButton"
            type="button"
            class="button dialog-button button-primary"
            :title="withKey('Done', enter)"
            @click="emit('close')"
          >
            Done <kbd v-if="enter">{{ enter }}</kbd>
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.ts-dialog {
  --dialog-top: 12vh;
}

.ts-slider {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.ts-small {
  font-size: var(--text-control-small);
}

.ts-large {
  font-size: var(--text-panel-title);
}

.ts-range {
  flex: 1;
  min-width: 0;
  min-height: var(--press-min); /* [UI-32] a finger's press area under one */
  accent-color: var(--acc);
}

.ts-size {
  margin: var(--space-1) 0 0;
  text-align: center;
  font-size: var(--text-control-small);
  color: var(--mute);
}

.ts-sample {
  margin: var(--space-4) 0 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  font-size: var(--text-body);
}
</style>
