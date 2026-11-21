<script setup lang="ts">
import {
  Archive,
  Ban,
  Bot,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleDashed,
  CornerDownLeft,
  CircleHelp,
  Ellipsis,
  Flag,
  Funnel,
  GripVertical,
  Inbox,
  Info,
  Layers,
  List,
  ListFilter,
  MonitorSmartphone,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Trash2,
  StickyNote,
  TriangleAlert,
  X,
} from '@lucide/vue';
import type { Component } from 'vue';
import type { IconName } from '../logic/icons';

const ICONS = {
  inbox: Inbox,
  star: Star,
  calendar: Calendar,
  week: CalendarDays,
  layers: Layers,
  archive: Archive,
  check: CircleCheck,
  search: Search,
  plus: Plus,
  filter: Funnel,
  options: SlidersHorizontal,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  flag: Flag,
  tick: Check,
  more: Ellipsis,
  bot: Bot,
  close: X,
  enter: CornerDownLeft,
  project: CircleDashed,
  blocked: Ban,
  grip: GripVertical,
  settings: Settings,
  trash: Trash2,
  'chevron-up': ChevronUp,
  list: List,
  'list-filter': ListFilter,
  help: CircleHelp,
  sync: RefreshCw,
  devices: MonitorSmartphone,
  warning: TriangleAlert,
  info: Info,
  notes: StickyNote, // [PROP-13] ADR 190: the notes chip
  repeat: RotateCw, // [UI-103] ADR 204: ↻, a task's repeat (sync's RefreshCw has two arrows)
} as const satisfies Record<IconName, Component>;

withDefaults(defineProps<{ name: IconName; size?: number; filled?: boolean; stroke?: number }>(), {
  size: 16,
  filled: false,
  stroke: 1.75,
});
</script>

<template>
  <component
    :is="ICONS[name]"
    :size="size"
    :style="{ '--icon-size': `${size}px` }"
    :stroke-width="stroke"
    :fill="filled ? 'currentColor' : 'none'"
    aria-hidden="true"
    class="icon"
  />
</template>

<style scoped>
.icon {
  flex-shrink: 0;
}
</style>
