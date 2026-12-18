<script setup lang="ts">
import {
  Archive,
  Ban,
  Bell,
  BookOpen,
  Bookmark,
  Bot,
  Briefcase,
  Calendar,
  CalendarClock,
  CalendarDays,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Code,
  CornerDownLeft,
  Dumbbell,
  Ellipsis,
  Flag,
  Funnel,
  Gift,
  GraduationCap,
  GripVertical,
  Heart,
  HeartPulse,
  House,
  Inbox,
  Info,
  Layers,
  Lightbulb,
  List,
  ListFilter,
  Mail,
  MonitorSmartphone,
  Music,
  PawPrint,
  Phone,
  Plane,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Sprout,
  Star,
  StickyNote,
  Target,
  Trash2,
  TriangleAlert,
  User,
  Users,
  Utensils,
  Wallet,
  Wrench,
  X,
} from '@lucide/vue';
import type { Component } from 'vue';
import type { IconName, IconStep } from '../logic/icons';

const ICONS = {
  inbox: Inbox,
  bell: Bell,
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
  // [VIEW-01] ADR 228: a view's icons for everyday areas (`VIEW_ICONS`)
  home: House,
  briefcase: Briefcase,
  money: Wallet,
  cart: ShoppingCart,
  heart: Heart,
  health: HeartPulse,
  book: BookOpen,
  school: GraduationCap,
  plane: Plane,
  car: Car,
  phone: Phone,
  mail: Mail,
  people: Users,
  person: User,
  gift: Gift,
  music: Music,
  camera: Camera,
  code: Code,
  tools: Wrench,
  garden: Sprout,
  pet: PawPrint,
  'calendar-clock': CalendarClock,
  bookmark: Bookmark,
  lightbulb: Lightbulb,
  fitness: Dumbbell,
  food: Utensils,
  goal: Target,
} as const satisfies Record<IconName, Component>;

withDefaults(defineProps<{ name: IconName; size?: IconStep; filled?: boolean; stroke?: number }>(), {
  size: 's',
  filled: false,
  stroke: 1.75,
});
</script>

<template>
  <component
    :is="ICONS[name]"
    :style="{ '--icon-size': `var(--icon-${size})` }"
    :stroke-width="stroke"
    :fill="filled ? 'currentColor' : 'none'"
    aria-hidden="true"
    class="icon"
    :data-icon="name"
  />
</template>

<style scoped>
.icon {
  flex-shrink: 0;
}
</style>
