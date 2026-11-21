<script setup lang="ts">
// [UI-21] [PROP-14] The view editor's "Show on each row" (ADR 100): the default chips, shown muted, or the
// chips chosen for this view as pills in row order (drag or Option-arrows to move, under a finger its arrows; Backspace to remove) with
// "+ Add", the shared combobox in a popover. It edits the editor's session.
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import { computed, nextTick, ref, useId } from 'vue';
import { useKeyGlyphs, useKeyHint } from '../logic/key-hints';
import { useShownPadding } from '../logic/keyboard-inset';
import { useDismissOnPressOutside } from '../logic/layer-dismiss';
import { CHIP_KEYS, findPropertyByKey } from '@cinnabar/core';
import { bindKeys, useFieldKeys } from '../logic/keymap';
import type { ViewEditorSession } from '../logic/view-editor';
import Combobox from './Combobox.vue';
import Icon from './Icon.vue';

const props = defineProps<{
  session: ViewEditorSession;
  /** Properties that can be shown as row chips; `byDefault`: one of the default chips (core's `chipChoices`). */
  chipOptions: { key: string; name: string; byDefault: boolean }[];
}>();
const e = props.session;
const shown = useShownPadding(); // [UI-88] K1: placed within what is shown, above the keyboard
const s = e.state;
const hint = useKeyHint(); // [UI-61]
const glyphs = useKeyGlyphs();
const root = ref<HTMLElement>();
const radios = useId(); // one radio group per editor, however many are on the page

const defaultOptions = computed(() => props.chipOptions.filter((p) => p.byDefault));
const defaultKeys = computed(() => defaultOptions.value.map((p) => p.key));
const chosenOptions = computed(() =>
  s.draft.chip_props.map(
    (key) =>
      findPropertyByKey({ properties: props.chipOptions }, key, { flagged: false }) ?? {
        key,
        name: key,
        byDefault: false,
      },
  ),
);
const addable = computed(() =>
  props.chipOptions.filter((p) => !s.draft.chip_props.includes(p.key)).map((p) => ({ pick: p.key, label: p.name })),
);
const adding = ref(false);
useDismissOnPressOutside(
  () => adding.value,
  () => (adding.value = false),
); // [UI-50] B-107: a press elsewhere only closes it
const dragged = ref<string | null>(null);
// [UI-86] a tooltip of keys alone: none while the glyphs are hidden
const chipKeys = computed(() =>
  glyphs()
    ? `${hint('Move earlier', CHIP_KEYS.earlier)}, ${hint('later', CHIP_KEYS.later)}, ${hint('remove', CHIP_KEYS.remove)}`
    : undefined,
);
const focusChip = (key: string | undefined) =>
  nextTick(() => key && root.value?.querySelector<HTMLElement>(`[data-chip="${key}"]`)?.focus());
function addChip(key: string) {
  e.addChip(key);
  adding.value = false;
}
/** A dragged chip takes the place of the one it's dropped on. */
function dropChip(onto: string) {
  if (dragged.value) e.moveChip(dragged.value, { index: s.draft.chip_props.indexOf(onto) });
  dragged.value = null;
}
/**
 * Option-Left and Option-Right move the focused chip; Backspace or Delete removes it, and the focus goes
 * to its neighbour. The chips' scope (ADR 102), inside the editor's.
 */
const focusedChip = () => document.activeElement?.closest<HTMLElement>('[data-chip]')?.dataset.chip;
const moveChip = (delta: number) => {
  const key = focusedChip();
  return key === undefined
    ? undefined
    : async () => {
        e.moveChip(key, { delta });
        await focusChip(key);
      };
};
useFieldKeys(
  'field',
  () => root.value,
  bindKeys(CHIP_KEYS, {
    earlier: () => moveChip(-1),
    later: () => moveChip(1),
    remove: () => {
      const key = focusedChip();
      if (key === undefined) return undefined;
      const i = s.draft.chip_props.indexOf(key);
      return async () => {
        e.removeChip(key);
        await focusChip(s.draft.chip_props[Math.min(i, s.draft.chip_props.length - 1)]);
      };
    },
  }),
);
</script>

<template>
  <section ref="root" aria-label="Show on each row">
    <div class="label section-label">Show on each row</div>
    <div class="chip-modes" role="radiogroup" aria-label="Chips">
      <label class="check"
        ><input
          type="radio"
          :name="radios"
          :checked="s.draft.chips === 'default'"
          @change="e.setChips('default', defaultKeys)"
        />Default chips</label
      >
      <label class="check"
        ><input
          type="radio"
          :name="radios"
          :checked="s.draft.chips === 'chosen'"
          @change="e.setChips('chosen', defaultKeys)"
        />Chosen for this view</label
      >
    </div>
    <div v-if="s.draft.chips === 'default'" class="chip-list">
      <div class="pills">
        <span v-for="p in defaultOptions" :key="p.key" class="pill-chip muted">{{ p.name }}</span>
        <span v-if="!defaultOptions.length" class="mute">None yet.</span>
      </div>
      <p class="mute">The fields set to “Show as a chip by default” in Settings → Properties.</p>
    </div>
    <div v-else class="chip-list pills">
      <span v-if="chosenOptions.length" role="list" aria-label="Chips, in row order" class="pills">
        <span
          v-for="(p, i) in chosenOptions"
          :key="p.key"
          class="pill-chip"
          :data-chip="p.key"
          role="listitem"
          :aria-label="p.name"
          tabindex="0"
          draggable="true"
          :title="chipKeys"
          @dragstart="dragged = p.key"
          @dragover.prevent
          @drop.prevent="dropChip(p.key)"
        >
          <Icon name="grip" :size="12" class="grip" />{{ p.name }}
          <!-- [UI-21] B-93: a finger has neither a drag nor the Option-arrow keys; under one, each chip moves by its arrows -->
          <button
            type="button"
            class="move bare-button press-box"
            :aria-label="`Move ${p.name} earlier`"
            :disabled="i === 0"
            @click="e.moveChip(p.key, { delta: -1 })"
          >
            <Icon name="chevron-left" :size="12" />
          </button>
          <button
            type="button"
            class="move bare-button press-box"
            :aria-label="`Move ${p.name} later`"
            :disabled="i === chosenOptions.length - 1"
            @click="e.moveChip(p.key, { delta: 1 })"
          >
            <Icon name="chevron-right" :size="12" />
          </button>
          <button
            type="button"
            class="x bare-button press-box"
            :aria-label="`Remove ${p.name}`"
            @click="e.removeChip(p.key)"
          >
            <Icon name="close" :size="12" />
          </button>
        </span>
      </span>
      <span v-else class="mute">No chips.</span>
      <PopoverRoot v-model:open="adding">
        <PopoverTrigger class="text-button add-button" :disabled="!addable.length">+ Add</PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            class="popover pk-popover"
            align="start"
            :side-offset="6"
            :collision-padding="shown()"
            prioritize-position
            sticky="always"
          >
            <Combobox
              label="Add a chip"
              placeholder="Find a property"
              :items="addable"
              @pick="addChip"
              @escape="adding = false"
            />
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </div>
  </section>
</template>

<style scoped>
.label {
  margin-bottom: 12px;
}

.mute {
  font-size: var(--text-note);
  color: var(--mute);
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--press-min); /* [UI-32] its radio pressed through its words, a finger's height under one */
  font-size: var(--text-ui);
}

.check input {
  accent-color: var(--acc);
}

.chip-modes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

/* [UI-21] Under the choice, lined up with its labels (the radio and the gap). */
.chip-list {
  margin-left: 24px;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pill-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 4px 4px 8px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: var(--text-note);
  cursor: grab;
}

.pill-chip:focus-visible {
  outline: 2px solid var(--acc);
  outline-offset: 1px;
}

.pill-chip.muted {
  padding: 4px 10px;
  color: var(--mute);
  cursor: default;
}

.pill-chip .grip {
  color: var(--mute);
}

.pill-chip .move {
  display: var(--finger-only);
  padding: 2px;
}

.pill-chip .move:disabled {
  color: var(--line);
  cursor: default;
}

.pill-chip .x {
  margin-left: 0;
  padding: 2px;
}

.chip-list .add-button {
  padding: 4px 6px;
  font-size: var(--text-note);
}

.chip-list .add-button:disabled {
  color: var(--mute);
  cursor: default;
}
</style>
