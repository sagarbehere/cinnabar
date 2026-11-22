<script setup lang="ts">
// [UI-03] 248px: Quick find, built-in views, user sidebar groups, then "New view", sync status ([UI-76]) and the
// Help, Trash and Settings icons ([UI-62]). Only the views scroll.
import { type BareCommandId, type SyncShown, trashCountText } from '@cinnabar/core';
import { useCommand } from '../logic/key-hints';
import type { MenuItem } from '../logic/menu';
import CommandButton from './CommandButton.vue';
import ContextMenu from './ContextMenu.vue';
import type { IconName, ViewTone } from '../logic/icons';
import Icon from './Icon.vue';
import SidebarLink from './SidebarLink.vue';
import SyncStatus from './SyncStatus.vue';

interface SidebarView {
  id: string;
  name: string;
  icon: IconName;
  tone?: ViewTone | undefined;
  filled?: boolean | undefined;
  count?: number | undefined;
  /** [PROP-12] Why the view needs repair; only when it does. */
  repairNote?: string | undefined;
  /** [VIEW-17] The task the view follows is done, or in the Trash. */
  finished?: { state: 'done' | 'trash'; text: string } | undefined;
  /** [UI-61] Its Mod+1…9 key, if it has one. */
  keys?: string | undefined;
}
interface SidebarGroup {
  /** The sidebar group's id; null for Saved views, a heading with no menu ([UI-114]). */
  id: string | null;
  name: string;
  views: SidebarView[];
}

/** [UI-19] While a task is dragged: which views take it, and the one under the pointer. */
interface SidebarDrop {
  targets: Readonly<Record<string, boolean>>;
  overId: string | null;
}

// `menuOpen` defaults to undefined, not false: Vue reads an omitted boolean prop as false, which would close the menu (B-69)
const props = withDefaults(
  defineProps<{
    builtin: SidebarView[];
    groups: SidebarGroup[];
    activeId: string | null;
    /** [UI-76] The sync status, as core words it. */
    sync: SyncShown;
    drop?: SidebarDrop | null | undefined;
    /** [UI-57] The right-click menu for the view right-clicked last (a separator before an item if set). */
    menu?: readonly MenuItem[] | undefined;
    /** [UI-62] How many rows the Trash holds (its badge). */
    trashCount?: number | undefined;
    /** [UI-62] The screen open from the footer, if any: its icon is highlighted. */
    screen?: 'help' | 'trash' | 'settings' | null | undefined;
    /** [UI-87] B-67: false when its owner (the store's `menu`) has closed the view's menu, as Back does; left out, the menu keeps its own state. */
    menuOpen?: boolean | undefined;
  }>(),
  { drop: undefined, menu: undefined, trashCount: undefined, screen: undefined, menuOpen: undefined },
);
/** [UI-62] The Trash icon's name is its command's title, with its count (Q77). */
const { titleOf } = useCommand();
const badge = (n: number) => (n > 99 ? '99+' : String(n));
const dropOf = (id: string) =>
  !props.drop
    ? undefined
    : props.drop.overId === id && props.drop.targets[id]
      ? 'over'
      : props.drop.targets[id]
        ? 'target'
        : 'blocked';
// [UI-61] [UI-62] Quick find, New view and the footer's icons run the command their tooltip names (ADR 101).
const emit = defineEmits<{
  select: [id: string];
  context: [id: string];
  /** [UI-114] A right-click (a long-press) on a sidebar group's heading. */
  'group-context': [id: string];
  command: [id: BareCommandId];
  menu: [open: boolean];
}>();

// [UI-57] [UI-114] Only a right-click on a view (which opens that view first) or on a sidebar group's heading opens the menu.
function onContextMenu(e: MouseEvent) {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-view-id]')?.dataset.viewId;
  if (id) return emit('context', id);
  const group = (e.target as HTMLElement).closest<HTMLElement>('[data-group-id]')?.dataset.groupId;
  if (group) return emit('group-context', group); // [UI-114] its menu, nothing opened
  e.preventDefault();
  e.stopPropagation();
}
</script>

<template>
  <aside class="sidebar" aria-label="Views">
    <CommandButton v-slot="{ keys }" command="palette.open" label="Quick find" class="quick-find">
      <Icon name="search" :size="15" />
      <span class="label">Quick find</span>
      <span class="keys">{{ keys }}</span>
    </CommandButton>
    <ContextMenu
      label="View actions"
      :items="menu ?? []"
      :open="menuOpen"
      @select="(id) => emit('command', id)"
      @toggled="(o) => emit('menu', o)"
    >
      <nav class="views" @contextmenu.capture="onContextMenu">
        <SidebarLink
          v-for="v in builtin"
          :key="v.id"
          :name="v.name"
          :icon="v.icon"
          :tone="v.tone"
          :filled="v.filled"
          :count="v.count"
          :repair-note="v.repairNote"
          :active="v.id === activeId"
          :view-id="v.id"
          :keys="v.keys"
          :drop="dropOf(v.id)"
          @select="emit('select', v.id)"
        />
        <template v-for="g in groups" :key="g.id ?? g.name">
          <div v-if="g.id !== null" class="section section-label group-heading" :data-group-id="g.id" :title="g.name">
            {{ g.name }}
          </div>
          <div v-else class="section section-label">{{ g.name }}</div>
          <SidebarLink
            v-for="v in g.views"
            :key="v.id"
            :name="v.name"
            :icon="v.icon"
            :tone="v.tone"
            :count="v.count"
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
    </ContextMenu>
    <div class="footer">
      <CommandButton command="view.new" label="New view" class="new-view bare-button press-box"
        ><Icon name="plus" :size="15" />New view</CommandButton
      >
      <div class="sync">
        <SyncStatus :sync="sync" class="sidebar-sync" /><!-- [UI-76] -->
        <span class="icons">
          <CommandButton
            command="help.open"
            icon
            class="footer-icon bare-button press-box"
            :class="{ on: screen === 'help' }"
          >
            <Icon name="help" :size="15" />
          </CommandButton>
          <CommandButton
            command="trash.open"
            class="footer-icon bare-button press-box"
            :class="{ on: screen === 'trash' }"
            :aria-label="trashCount ? `${titleOf('trash.open')}, ${trashCountText(trashCount)}` : titleOf('trash.open')"
          >
            <Icon name="trash" :size="15" />
            <span v-if="trashCount" class="badge" aria-hidden="true">{{ badge(trashCount) }}</span>
          </CommandButton>
          <CommandButton
            command="settings.open"
            label="Settings"
            icon
            class="footer-icon bare-button press-box"
            :class="{ on: screen === 'settings' }"
          >
            <Icon name="settings" :size="15" />
          </CommandButton>
        </span>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-w);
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
  height: max(var(--quick-find-h), var(--press-min)); /* [UI-32] a finger's press under one (L3, B-78) */
  padding: 0 10px;
  margin-bottom: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--mute);
  font: inherit;
  font-size: var(--text-note);
  cursor: pointer;
}

.quick-find .label {
  flex: 1;
  text-align: left;
}

.quick-find .keys {
  font-size: var(--text-key);
}

.views {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}

.section {
  padding: 20px 10px 6px;
}

/* [UI-114] A sidebar group's heading: its menu by a right-click; its name cut with an ellipsis (set in capitals, it runs wide). */
.group-heading {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: context-menu;
}

@media (hover: hover) {
  .group-heading:hover {
    color: var(--ink);
  }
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
  justify-content: flex-start; /* its words at the left, its press a finger's under one (`.press-box`) */
  gap: 8px;
  padding: 0;
  font: inherit;
  font-size: var(--text-note);
}

.sync {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-hint);
  color: var(--mute);
}

.icons {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.footer-icon {
  position: relative;
  padding: 3px;
  border-radius: var(--radius-control);
}

.footer-icon.on {
  background: var(--nav-sel);
  color: var(--ink);
}

/* [UI-62] The Trash's count: small and grey, not an alert. */
.badge {
  position: absolute;
  /* by the icon's middle: on the desktop's 21px box 5px over its top and 7px past its edge, as it was; on a finger's 44px box still by the icon */
  top: calc(50% - 15.5px);
  right: calc(50% - 17.5px);
  min-width: 1lh;
  height: 1lh;
  padding: 0 3px;
  box-sizing: border-box;
  border-radius: var(--radius-pill);
  background: var(--mute);
  color: var(--side);
  box-shadow: var(--ring-cutout);
  font-size: var(--text-badge);
  font-weight: 600;
  line-height: 1.4; /* 14px at its 10px; it scales with the text (R-333) */
  text-align: center;
}

.sidebar-sync {
  margin-left: -4px; /* the dot lines up with New view's icon; the padding makes it easy to hit */
}
</style>
