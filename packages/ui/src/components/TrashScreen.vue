<script setup lang="ts">
// [UI-63] The Trash (ADR 033): deleted branches, newest first, with Restore and Delete forever.
// Keys ([CMD-32]) come from the command registry through the app, like the list's.
import { trashCountText, trashSubtasksText } from '@cinnabar/core';
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuTrigger } from 'reka-ui';
import { nextTick, ref, watch } from 'vue';
import { useCommand } from '../logic/key-hints';
import { useMenuKeys } from '../logic/keymap';
import CommandButton from './CommandButton.vue';
import Icon from './Icon.vue';

export interface TrashRow {
  id: string;
  title: string;
  /** Subtasks deleted with it. */
  subtasks: number;
  /** "Today 14:05", "Mon 28 Sep". */
  when: string;
}

const menuOpened = useMenuKeys(); // [UI-50] the menu's keys are its own while it's open (ADR 102)
const props = defineProps<{ rows: readonly TrashRow[]; selected: string | null }>();
const emit = defineEmits<{ select: [id: string]; empty: [] }>();
// [UI-61] A row's buttons and its menu run the command their key belongs to, on that row (ADR 101).
const { keyOf, run } = useCommand();
const ROW_COMMANDS = [{ command: 'trash.restore', label: 'Restore' }, { command: 'trash.purge', label: 'Delete forever' }] as const;

const list = ref<HTMLElement>();
/** The list takes the keyboard focus, so the app's keys (↑ ↓ R Backspace Esc) apply to it. */
function focus() {
  list.value?.focus();
}
defineExpose({ focus });

/** Text that follows the title on the same line, after a space; nothing stays nothing. */
const spaced = (text: string) => (text ? ` ${text}` : '');

// Keep the selected row in sight when the keys move it.
watch(() => props.selected, (id) => nextTick(() => {
  if (id) list.value?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
}));

</script>

<template>
  <section class="trash" aria-label="Trash">
    <header class="header">
      <div class="titles">
        <div class="title-row">
          <span class="glyph"><Icon name="trash" :size="26" :stroke="1.5" /></span>
          <h1 class="title">Trash</h1>
        </div>
        <div class="subtitle">{{ trashCountText(rows.length) }}</div>
      </div>
      <button v-if="rows.length" type="button" class="empty-button" @click="emit('empty')">Empty trash</button>
    </header>

    <ContextMenuRoot @update:open="menuOpened">
      <ContextMenuTrigger as-child>
        <div ref="list" class="rows" role="listbox" aria-label="Deleted tasks" tabindex="0">
          <div
            v-for="r in rows"
            :key="r.id"
            :data-id="r.id"
            class="row"
            role="option"
            :aria-selected="r.id === selected ? 'true' : 'false'"
            @click="emit('select', r.id), focus()"
            @contextmenu="emit('select', r.id)"
          >
            <span class="name"><span class="task-title">{{ r.title }}</span><span class="more">{{ spaced(trashSubtasksText(r.subtasks)) }}</span></span>
            <span class="actions">
              <CommandButton v-for="c in ROW_COMMANDS" :key="c.command" :command="c.command" :label="c.label" :row="r.id" class="act" :class="{ danger: c.command === 'trash.purge' }">{{ c.label }}</CommandButton>
            </span>
            <span class="when">{{ r.when }}</span>
          </div>
          <div v-if="!rows.length" class="nothing">Nothing in the Trash</div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuPortal>
        <ContextMenuContent v-if="selected" class="cm-menu" aria-label="Deleted task actions" @close-auto-focus.prevent="focus()">
          <ContextMenuItem v-for="c in ROW_COMMANDS" :key="c.command" class="cm-item" @select="run(c.command, { row: selected })"><span>{{ c.label }}</span><span class="cm-keys">{{ keyOf(c.command) }}</span></ContextMenuItem>
        </ContextMenuContent>
      </ContextMenuPortal>
    </ContextMenuRoot>
  </section>
</template>

<style scoped>
.trash {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.header {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding: 44px 48px 8px;
}

.titles {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.glyph {
  display: flex;
  color: var(--mute);
}

.title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.subtitle {
  padding-left: 38px;
  font-size: 14px;
  color: var(--mute);
}

.empty-button,
.act {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.rows {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px 36px 32px;
  outline: none;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: var(--row-h);
  padding: 0 12px;
  border-radius: var(--radius-row);
  cursor: default;
  user-select: none;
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
  font-size: 15px;
}

.more,
.when {
  color: var(--mute);
}

.when {
  flex-shrink: 0;
  font-size: 13px;
}

.actions {
  display: none;
  gap: 6px;
}

.row:hover .actions,
.row[aria-selected='true'] .actions {
  display: flex;
}

.act {
  height: 26px;
  padding: 0 10px;
  font-size: 12.5px;
}

.act.danger {
  color: var(--red);
}

.nothing {
  padding: 24px 12px;
  color: var(--mute);
}
</style>
