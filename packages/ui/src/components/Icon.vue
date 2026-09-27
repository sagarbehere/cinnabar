<script setup lang="ts">
import {
  Archive, Bot, Calendar, CalendarDays, Check, ChevronDown, ChevronRight, CircleCheck, CornerDownLeft, Ellipsis, Flag,
  Funnel, Inbox, Layers, Plus, Search, SlidersHorizontal, Star, X,
} from '@lucide/vue';

const ICONS = {
  inbox: Inbox, star: Star, calendar: Calendar, week: CalendarDays, layers: Layers, archive: Archive, check: CircleCheck,
  search: Search, plus: Plus, filter: Funnel, options: SlidersHorizontal, 'chevron-down': ChevronDown,
  'chevron-right': ChevronRight, flag: Flag, tick: Check, more: Ellipsis, bot: Bot, close: X, enter: CornerDownLeft,
} as const;
export type IconName = keyof typeof ICONS;

withDefaults(defineProps<{ name: IconName; size?: number; filled?: boolean; stroke?: number }>(), { size: 16, filled: false, stroke: 1.75 });
</script>

<template>
  <component :is="ICONS[name]" :size="size" :stroke-width="stroke" :fill="filled ? 'currentColor' : 'none'" aria-hidden="true" class="icon" />
</template>

<style scoped>
.icon {
  flex-shrink: 0;
}
</style>
