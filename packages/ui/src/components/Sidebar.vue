<script setup lang="ts">
// [UI-03] 248px: Quick find, built-in views, user sidebar groups, then "New view", sync status and the
// Help, Trash and Settings icons ([UI-62]). Only the views scroll.
import { formatKeys } from '@cinnabar/core';
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal, ContextMenuRoot, ContextMenuSeparator, ContextMenuTrigger } from 'reka-ui';
import { useKeyHint } from '../logic/key-hints';
import Icon, { type IconName } from './Icon.vue';
import SidebarLink from './SidebarLink.vue';

export interface SidebarView {
  id: string;
  name: string;
  icon: IconName;
  tone?: string | undefined;
  filled?: boolean | undefined;
  count?: number | undefined;
  /** [PROP-12] The view refers to something that no longer exists. */
  needsRepair?: boolean | undefined;
  /** [PROP-12] Why it needs repair. */
  repairNote?: string | undefined;
  /** [VIEW-17] The task the view follows is done, or in the Trash. */
  finished?: { state: 'done' | 'trash'; title: string } | undefined;
  /** [UI-61] Its ⌘1–9 key, if it has one. */
  keys?: string | undefined;
}
export interface SidebarGroup {
  id: string;
  name: string;
  views: SidebarView[];
}

/** [UI-19] While a task is dragged: which views take it, and the one under the pointer. */
export interface SidebarDrop {
  targets: Readonly<Record<string, boolean>>;
  overId: string | null;
}

const props = defineProps<{
  builtin: SidebarView[]; groups: SidebarGroup[]; activeId: string | null; syncLabel: string; platform: 'mac' | 'other';
  drop?: SidebarDrop | null | undefined;
  /** [UI-57] The right-click menu for the view right-clicked last (a separator before an item if set). */
  menu?: readonly { id: string; label: string; separator?: boolean }[] | undefined;
  /** [UI-62] How many rows the Trash holds (its badge). */
  trashCount?: number | undefined;
  /** [UI-62] The screen open from the footer, if any: its icon is highlighted. */
  screen?: 'help' | 'trash' | 'settings' | null | undefined;
}>();
const hint = useKeyHint(); // [UI-61]
const badge = (n: number) => (n > 99 ? '99+' : String(n));
const dropOf = (id: string) =>
  !props.drop ? undefined : props.drop.overId === id && props.drop.targets[id] ? 'over' : props.drop.targets[id] ? 'target' : 'blocked';
const emit = defineEmits<{ select: [id: string]; 'quick-find': []; 'new-view': []; settings: []; help: []; trash: []; context: [id: string]; command: [id: string] }>();

// [UI-57] Only a right-click on a view opens the menu, and it opens that view first.
function onContextMenu(e: MouseEvent) {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-view-id]')?.dataset.viewId;
  if (id) return emit('context', id);
  e.preventDefault();
  e.stopPropagation();
}
</script>

<template>
  <aside class="sidebar" aria-label="Views">
    <button type="button" class="quick-find" @click="emit('quick-find')">
      <Icon name="search" :size="15" />
      <span class="label">Quick find</span>
      <span class="keys">{{ formatKeys('Mod+K', platform) }}</span>
    </button>
    <ContextMenuRoot>
    <ContextMenuTrigger as-child>
    <nav class="views" @contextmenu.capture="onContextMenu">
      <SidebarLink
        v-for="v in builtin"
        :key="v.id"
        :name="v.name"
        :icon="v.icon"
        :tone="v.tone"
        :filled="v.filled"
        :count="v.count"
        :active="v.id === activeId"
        :view-id="v.id"
        :keys="v.keys"
        :drop="dropOf(v.id)"
        @select="emit('select', v.id)"
      />
      <template v-for="g in groups" :key="g.id">
        <div class="section">{{ g.name }}</div>
        <SidebarLink
          v-for="v in g.views"
          :key="v.id"
          :name="v.name"
          :icon="v.icon"
          :tone="v.tone"
          :count="v.count"
          :needs-repair="v.needsRepair"
          :repair-note="v.repairNote"
          :finished="v.finished"
          :active="v.id === activeId"
          :view-id="v.id"
          :keys="v.keys"
          :drop="dropOf(v.id)"
          @select="emit('select', v.id)"
        />
      </template>
    </nav>
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <!-- A chosen item may open the editor: don't pull focus back to the sidebar when the menu closes. -->
      <ContextMenuContent class="cm-menu" aria-label="View actions" @close-auto-focus.prevent>
        <template v-for="item in menu ?? []" :key="item.id">
          <ContextMenuSeparator v-if="item.separator" class="cm-separator" />
          <ContextMenuItem class="cm-item" @select="emit('command', item.id)">{{ item.label }}</ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
    </ContextMenuRoot>
    <div class="footer">
      <button type="button" class="new-view" @click="emit('new-view')"><Icon name="plus" :size="15" />New view</button>
      <div class="sync">
        <span class="dot" />{{ syncLabel }}
        <span class="icons">
          <button type="button" class="icon-button" :class="{ on: screen === 'help' }" aria-label="Help" :title="hint('Help', 'help.shortcuts')" @click="emit('help')">
            <Icon name="help" :size="15" />
          </button>
          <button
            type="button" class="icon-button" :class="{ on: screen === 'trash' }" :aria-label="trashCount ? `Trash, ${trashCount} ${trashCount === 1 ? 'item' : 'items'}` : 'Trash'"
            title="Trash" @click="emit('trash')"
          >
            <Icon name="trash" :size="15" />
            <span v-if="trashCount" class="badge" aria-hidden="true">{{ badge(trashCount) }}</span>
          </button>
          <button type="button" class="icon-button" :class="{ on: screen === 'settings' }" aria-label="Settings" :title="`Settings (${formatKeys('Mod+,', platform)})`" @click="emit('settings')">
            <Icon name="settings" :size="15" />
          </button>
        </span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: 248px;
  flex-shrink: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 24px 12px 16px;
  background: var(--side);
  border-right: 1px solid var(--line);
}

.quick-find {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 10px;
  margin-bottom: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  color: var(--mute);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.quick-find .label {
  flex: 1;
  text-align: left;
}

.quick-find .keys {
  font-size: 12px;
}

.views {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}

.section {
  padding: 20px 10px 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 10px 0;
  border-top: 1px solid var(--line);
}

.new-view {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.sync {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--mute);
}

.icons {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.icon-button {
  position: relative;
  display: flex;
  padding: 3px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.icon-button.on {
  background: var(--nav-sel);
  color: var(--ink);
}

/* [UI-62] The Trash's count: small and grey, not an alert. */
.badge {
  position: absolute;
  top: -5px;
  right: -7px;
  min-width: 14px;
  height: 14px;
  padding: 0 3px;
  box-sizing: border-box;
  border-radius: 7px;
  background: var(--mute);
  color: var(--side);
  box-shadow: 0 0 0 2px var(--side);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 14px;
  text-align: center;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--sync-ok);
}
</style>
