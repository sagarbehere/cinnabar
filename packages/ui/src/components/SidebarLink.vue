<script setup lang="ts">
import Icon, { type IconName } from './Icon.vue';

defineProps<{
  name: string; icon: IconName; tone?: string | undefined; count?: number | undefined; active: boolean; filled?: boolean | undefined;
  needsRepair?: boolean | undefined;
  /** [UI-19] While a task is dragged: a drop target, not one, or the one under the pointer. */
  drop?: 'target' | 'blocked' | 'over' | undefined;
  viewId?: string | undefined;
  /** [UI-61] Its ⌘1–9 key, for the tooltip. */
  keys?: string | undefined;
}>();
defineEmits<{ select: [] }>();
</script>

<template>
  <button
    type="button"
    class="link"
    :class="[{ active }, drop]"
    :data-view-id="viewId"
    :aria-current="active ? 'page' : undefined"
    :title="keys ? `${name} (${keys})` : undefined"
    @click="$emit('select')"
  >
    <span class="glyph" :class="tone"><Icon :name="icon" :size="17" :filled="filled" /></span>
    <span class="name">{{ name }}</span>
    <span v-if="needsRepair" class="repair" title="Needs repair: it refers to a property that was deleted" aria-label="needs repair" />
    <Icon v-if="drop === 'blocked'" name="blocked" :size="15" class="blocked-icon" aria-label="can’t drop here" />
    <span v-else-if="count" class="count">{{ count }}</span>
  </button>
</template>

<style scoped>
.link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}

.link {
  position: relative;
}

.link.blocked {
  opacity: 0.38;
}

.link.over {
  outline: 2px solid var(--acc);
  outline-offset: -2px;
}

.blocked-icon {
  color: var(--mute);
}

.link.active {
  background: var(--nav-sel);
  font-weight: 600;
}

.name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.repair {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--red);
}

.count {
  font-size: 12px;
  color: var(--mute);
}

/* ui.md → Deviations: muted text on --nav-sel falls below 4.5:1 in the light theme. */
.link.active .count {
  color: var(--ink);
}

.glyph {
  display: flex;
  color: var(--mute);
}

.glyph.acc { color: var(--acc); }
.glyph.star { color: var(--star); }
.glyph.red { color: var(--red); }
.glyph.ok { color: var(--ok); }
.glyph.anytime { color: var(--icon-anytime); }
.glyph.someday { color: var(--icon-someday); }
.glyph.logbook { color: var(--icon-logbook); }
</style>
