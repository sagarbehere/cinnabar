<script setup lang="ts">
// [UI-63] The Trash (ADR 033): deleted branches, newest first, with Restore and Delete forever.
// Keys ([CMD-32]) come from the command registry through the app, like the list's.
import { trashCountText, trashSubtasksText } from '@cinnabar/core';
import { nextTick, ref, useId, watch } from 'vue';
import { chosenByPointer } from '../logic/chosen-by-pointer';
import { SCREEN_ICONS } from '../logic/icons';
import { useCommand } from '../logic/key-hints';
import type { MenuItem } from '../logic/menu';
import CommandButton from './CommandButton.vue';
import ContextMenu from './ContextMenu.vue';
import PhoneScreenTop from './PhoneScreenTop.vue';
import ScreenHeader from './ScreenHeader.vue';

export interface TrashRow {
  id: string;
  title: string;
  /** Subtasks deleted with it. */
  subtasks: number;
  /** "Today 14:05", "Mon 28 Sep". */
  when: string;
}

// `menuOpen` defaults to undefined, not false: Vue reads an omitted boolean prop as false, which would close the menu (B-69)
const props = withDefaults(
  defineProps<{
    rows: readonly TrashRow[];
    selected: string | null;
    /** [UI-63] A row's commands with their keys, from the registry: its buttons and, for the selected row, the right-click menu (R-26). */
    commands: readonly MenuItem[];
    /** [UI-87] B-67: false when its owner (the store's `menu`) has closed the row's menu, as Back does; left out, the menu keeps its own state. */
    menuOpen?: boolean | undefined;
    /** [UI-50] [UI-83] B-149: a long-press on a row: resolves once it is selected and, on the phone, painted so; its menu opens then. Left out, at once. */
    beforeMenu?: ((id: string) => Promise<void>) | undefined;
    /** [UI-63] [UI-87] The phone: the phone's bar (ADR 264), "‹" going Back beside the Trash's icon and title, as Settings' and Help's. */
    phone?: boolean | undefined;
  }>(),
  { menuOpen: undefined, beforeMenu: undefined, phone: false },
);
const emit = defineEmits<{ select: [id: string]; menu: [open: boolean] }>();
// [UI-61] A row's buttons and its menu run the command their key belongs to, on that row (ADR 101).
const { run } = useCommand();

const list = ref<HTMLElement>();
/** The list takes the keyboard focus, so the app's keys (↑ ↓ R Backspace Esc) apply to it. */
function focus() {
  list.value?.focus();
}
defineExpose({ focus });

/** Text that follows the title on the same line, after a space; nothing stays nothing. */
const spaced = (text: string) => (text ? ` ${text}` : '');

// [UI-63] The listbox keeps the focus and points at the selected row, so a screen reader announces each
// row as ↑ ↓ reach it (R-82, as the task list does with its tree).
const listId = useId();
const rowId = (id: string) => `${listId}-row-${id}`;

// Keep the selected row in sight when the keys move it; a row the pointer selected is under it, and stays put (B-89's class).
const pointer = chosenByPointer();
const selectByPointer = (id: string) => {
  pointer.mark(id);
  emit('select', id);
};
/** B-149: a long-press's row, selected (by the pointer: under the finger) before its menu opens; off the rows, nothing to wait for. */
function rowReady(target: EventTarget): Promise<void> | undefined {
  const id = (target as Element).closest('[data-id]')?.getAttribute('data-id');
  if (!id || !props.beforeMenu) return undefined;
  pointer.mark(id);
  return props.beforeMenu(id);
}
watch(
  () => props.selected,
  async (id) => {
    if (pointer.takes(id) || !id) return; // every change read, a null one too, so the mark goes with it
    await nextTick();
    list.value?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  },
);
</script>

<template>
  <section class="trash" aria-label="Trash">
    <template v-if="phone">
      <!-- [UI-63] ADR 264 decision 5: the count in the bar's line, starting under "Trash" as a view's date and count does -->
      <PhoneScreenTop title="Trash" :icon="SCREEN_ICONS.trash">
        <template #line>
          <p class="phone-count subtitle-text">{{ trashCountText(rows.length) }}</p>
        </template>
      </PhoneScreenTop>
      <div v-if="rows.length" class="phone-under">
        <CommandButton v-slot="{ label }" command="trash.empty" class="button button-small">{{ label }}</CommandButton>
      </div>
    </template>
    <ScreenHeader v-else title="Trash" :subtitle="trashCountText(rows.length)" :icon="SCREEN_ICONS.trash">
      <template #actions
        ><CommandButton v-if="rows.length" v-slot="{ label }" command="trash.empty" class="button button-small">{{
          label
        }}</CommandButton></template
      >
    </ScreenHeader>

    <ContextMenu
      label="Deleted task actions"
      :items="selected ? commands : []"
      :open="menuOpen"
      :before-menu="rowReady"
      @select="(id) => selected && run(id, { row: selected })"
      @closed="focus()"
      @toggled="(o) => emit('menu', o)"
    >
      <div
        ref="list"
        class="rows"
        role="listbox"
        aria-label="Deleted tasks"
        tabindex="0"
        :aria-activedescendant="selected ? rowId(selected) : undefined"
      >
        <div
          v-for="r in rows"
          :key="r.id"
          :id="rowId(r.id)"
          :data-id="r.id"
          class="row"
          role="option"
          :aria-selected="r.id === selected ? 'true' : 'false'"
          @click="(selectByPointer(r.id), focus())"
          @contextmenu="selectByPointer(r.id)"
        >
          <span class="name"
            ><span class="task-title">{{ r.title }}</span
            ><span class="more">{{ spaced(trashSubtasksText(r.subtasks)) }}</span></span
          >
          <span class="actions">
            <CommandButton
              v-for="c in commands"
              :key="c.id"
              :command="c.id"
              :label="c.label"
              :row="r.id"
              class="button button-small"
              >{{ c.label }}</CommandButton
            >
          </span>
          <span class="when">{{ r.when }}</span>
        </div>
        <div v-if="!rows.length" class="nothing">Nothing in the Trash</div>
      </div>
    </ContextMenu>
  </section>
</template>

<style scoped>
.trash {
  container: trash / inline-size;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.phone-under {
  padding: 0 var(--margin-screen); /* "Empty trash", on its own line at the screen's edge */
}

.phone-count {
  margin: 0;
}

.rows {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--space-3) calc(var(--margin-screen) - var(--row-pad)) var(--space-8); /* the list's edges */
  outline: none;
}

.row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--row-h);
  padding: 0 var(--space-3);
  border-radius: var(--radius-row);
  cursor: default; /* no text selection: the list holding the rows is the menu's trigger, `.no-select` (ContextMenu) */
}

.row[aria-selected='true'] {
  background: var(--row-sel);
}

.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-body);
}

.more,
.when {
  color: var(--mute);
}

.when {
  flex-shrink: 0;
  font-size: var(--text-note);
}

.actions {
  display: none;
  gap: var(--space-2);
}

.row:hover .actions,
.row[aria-selected='true'] .actions {
  display: flex;
}

.nothing {
  padding: var(--space-6) var(--space-3);
  color: var(--mute);
}

/* B-97: too narrow for a row's buttons beside its title and date (the phone: the date went past the edge): the buttons
   take a line of their own under them. */
@container trash (width < 560px) {
  .rows {
    padding-inline: var(--row-pad);
  }

  .row {
    flex-wrap: wrap;
  }

  .row .actions {
    order: 1; /* after the date, which follows them in the row */
    flex-basis: 100%;
    justify-content: flex-end;
    padding-bottom: var(--space-2);
  }
}
</style>
