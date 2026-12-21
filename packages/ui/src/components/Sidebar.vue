<script setup lang="ts">
// [UI-03] 248px: Quick find, built-in views, user sidebar groups, then "New view", sync status ([UI-76]) and the
// Help, Trash and Settings icons ([UI-62]). Only the views scroll.
import { type Arranged, type BareCommandId, type SyncShown, trashCountText } from '@cinnabar/core';
import { onBeforeUnmount, ref } from 'vue';
import { useCommand } from '../logic/key-hints';
import { scrollSurface } from '../logic/list-surface';
import {
  createSidebarPress,
  pressedItem,
  SIDEBAR_SECTION,
  type DrawnPart,
  type SidebarMark,
} from '../logic/sidebar-drag';
import type { MenuItem } from '../logic/menu';
import CommandButton from './CommandButton.vue';
import ContextMenu from './ContextMenu.vue';
import { SCREEN_ICONS, type IconName, type ViewTone } from '../logic/icons';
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
    /** [UI-115] The phone's arrangement or a finger (core's `touchFirst`), where no view or group's heading drags; unknown, none drags. */
    touchFirst?: boolean | undefined;
    /** [UI-115] While a view or a group is dragged: where its drop would land. */
    arrange?: SidebarMark | null | undefined;
  }>(),
  {
    drop: undefined,
    menu: undefined,
    trashCount: undefined,
    screen: undefined,
    menuOpen: undefined,
    touchFirst: undefined,
    arrange: undefined,
  },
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
  /** [UI-115] A press on a view or a group's heading moved far enough to drag it. */
  'drag-start': [item: Arranged, e: PointerEvent];
}>();

// [UI-115] A mouse's press that moves far enough drags the view or the heading; the views scroll at their edges meanwhile.
const press = createSidebarPress({
  drags: () => props.touchFirst === false,
  started: (item, e) => emit('drag-start', item, e),
  win: window,
});
onBeforeUnmount(press.dispose);
const nav = ref<HTMLElement>();
/** [UI-115] Its parts as drawn, each with its views' and heading's boxes: what a drag over it is over (`sidebarSpotAt`). */
function parts(): DrawnPart[] {
  return [...(nav.value?.querySelectorAll<HTMLElement>('[data-sidebar-part]') ?? [])].map((part) => ({
    box: part.getBoundingClientRect(),
    items: [...part.querySelectorAll<HTMLElement>('[data-view-id], [data-heading]')].map((el) => ({
      on: el.dataset.viewId !== undefined ? { view: el.dataset.viewId } : { heading: el.dataset.heading || null },
      box: el.getBoundingClientRect(),
    })),
  }));
}
defineExpose({ ...scrollSurface(() => nav.value), parts }); // review F3 of eab814b: as the task list exposes `hitTest`
/** [UI-115] The mark's line at a view's edge or a section's (`key`), or the heading outlined (`headingOn`). */
function lineAt(key: 'view' | 'section', id: string): string | undefined {
  const m = props.arrange;
  if (!m || 'heading' in m) return undefined;
  const [kind, at] = 'view' in m ? ['view', m.view] : ['section', m.section];
  return kind === key && at === id ? `line-${m.edge}` : undefined;
}
const headingOn = (id: string | null) => !!props.arrange && 'heading' in props.arrange && props.arrange.heading === id;

// [UI-57] [UI-114] Only a right-click on a view (which opens that view first) or on a sidebar group's heading opens the menu.
function onContextMenu(e: MouseEvent) {
  const item = pressedItem(e.target as Element | null); // what a press here is on, as the drag reads it (R-520)
  if (item && 'view' in item) return emit('context', item.view);
  if (item) return emit('group-context', item.group); // [UI-114] its menu, nothing opened
  e.preventDefault();
  e.stopPropagation();
}
</script>

<template>
  <aside class="sidebar" aria-label="Views">
    <CommandButton v-slot="{ keys }" command="palette.open" label="Quick find" class="quick-find">
      <Icon name="search" size="s" />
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
      <nav ref="nav" class="views" @contextmenu.capture="onContextMenu" @pointerdown="press.down">
        <div
          class="part"
          :class="lineAt('section', SIDEBAR_SECTION.builtin)"
          :data-sidebar-part="SIDEBAR_SECTION.builtin"
        >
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
            :class="lineAt('view', v.id)"
            @select="emit('select', v.id)"
          />
        </div>
        <div
          v-for="g in groups"
          :key="g.id ?? g.name"
          class="part"
          :class="lineAt('section', g.id ?? SIDEBAR_SECTION.saved)"
          :data-sidebar-part="g.id ?? SIDEBAR_SECTION.saved"
        >
          <div
            v-if="g.id !== null"
            class="section section-label group-heading"
            :class="{ 'drop-on': headingOn(g.id) }"
            :data-group-id="g.id"
            :data-heading="g.id"
            :title="g.name"
          >
            {{ g.name }}
          </div>
          <div v-else class="section section-label" :class="{ 'drop-on': headingOn(null) }" data-heading="">
            {{ g.name }}
          </div>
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
            :class="lineAt('view', v.id)"
            @select="emit('select', v.id)"
          />
        </div>
      </nav>
    </ContextMenu>
    <div class="footer">
      <CommandButton command="view.new" label="New view" class="new-view bare-button press-box"
        ><Icon name="plus" size="s" />New view</CommandButton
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
            <Icon :name="SCREEN_ICONS.help" size="s" />
          </CommandButton>
          <CommandButton
            command="trash.open"
            class="footer-icon bare-button press-box"
            :class="{ on: screen === 'trash' }"
            :aria-label="trashCount ? `${titleOf('trash.open')}, ${trashCountText(trashCount)}` : titleOf('trash.open')"
          >
            <Icon :name="SCREEN_ICONS.trash" size="s" />
            <span v-if="trashCount" class="badge" aria-hidden="true">{{ badge(trashCount) }}</span>
          </CommandButton>
          <CommandButton
            command="settings.open"
            label="Settings"
            icon
            class="footer-icon bare-button press-box"
            :class="{ on: screen === 'settings' }"
          >
            <Icon :name="SCREEN_ICONS.settings" size="s" />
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
  gap: var(--space-half);
  padding: var(--space-6) var(--sidebar-pad) var(--space-4);
  background: var(--side);
  border-right: 1px solid var(--line);
}

.quick-find {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: max(var(--quick-find-h), var(--press-min)); /* [UI-32] a finger's press under one (L3, B-78) */
  padding: 0 var(--space-2);
  margin-bottom: var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--mute);
  font: inherit;
  font-size: var(--text-field);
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
  gap: var(--space-half);
  overflow-y: auto;
}

.section {
  padding: var(--space-5) var(--space-2) var(--space-1);
}

/* [UI-115] A section's part (its heading and its views), drawn as before; a drag's drop line at its edge, or at a view's. */
.part {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-half);
}

.part.line-top::before,
.part.line-bottom::after,
.views :deep(.link.line-top)::before,
.views :deep(.link.line-bottom)::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  height: var(--drop-line);
  background: var(--acc);
  pointer-events: none;
}

.part.line-top::before,
.views :deep(.link.line-top)::before {
  top: 0; /* inside its box: the first view's would be cut off at the top of the scrolled views (review F2 of eab814b) */
}

.part.line-bottom::after,
.views :deep(.link.line-bottom)::after {
  bottom: 0;
}

.section.drop-on {
  outline: var(--drop-line) solid var(--acc);
  outline-offset: calc(var(--drop-line) * -1);
  border-radius: var(--radius-control);
  color: var(--ink);
}

/* [UI-114] A sidebar group's heading: its menu by a right-click; its name cut with an ellipsis (set in capitals, it runs wide). */
.group-heading {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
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
  gap: var(--space-3);
  padding: var(--space-3) var(--space-2) 0;
  border-top: 1px solid var(--line);
}

.new-view {
  justify-content: flex-start; /* its words at the left, its press a finger's under one (`.press-box`) */
  gap: var(--space-2);
  padding: 0;
  font: inherit;
  font-size: var(--text-control-small);
}

.sync {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-hint);
  color: var(--mute);
}

.icons {
  display: flex;
  gap: var(--space-2);
  margin-left: auto;
}

.footer-icon {
  position: relative;
  padding: var(--space-1);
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
  padding: 0 var(--space-1);
  box-sizing: border-box;
  border-radius: var(--radius-pill);
  background: var(--mute);
  color: var(--side);
  box-shadow: var(--ring-cutout);
  font-size: var(--text-badge);
  font-weight: var(--weight-strong);
  line-height: var(--leading-text);
  text-align: center;
}

.sidebar-sync {
  /* its padding undone: the dot lines up with New view's icon, the padding easy to hit */
  margin-left: calc(-1 * var(--space-1));
}
</style>
