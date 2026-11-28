<script setup lang="ts">
import { needsRepairText } from '@cinnabar/core';
import { computed } from 'vue';
import { VIEW_ICON_SIZE, type IconName, type ViewTone } from '../logic/icons';
import { withKey } from '../logic/key-hints';
import Icon from './Icon.vue';

const props = defineProps<{
  name: string;
  icon: IconName;
  tone?: ViewTone | undefined;
  count?: number | undefined;
  active: boolean;
  filled?: boolean | undefined;
  /** [PROP-12] Why the view needs repair, for the tooltip; only when it does. */
  repairNote?: string | undefined;
  /** [VIEW-17] The task the view follows is done, or in the Trash: the view is shown muted. */
  finished?: { state: 'done' | 'trash'; text: string } | undefined;
  /** [UI-19] While a task is dragged: a drop target, not one, or the one under the pointer. */
  drop?: 'target' | 'blocked' | 'over' | undefined;
  viewId?: string | undefined;
  /** [UI-61] Its Mod+1…9 key, for the tooltip. */
  keys?: string | undefined;
}>();
defineEmits<{ select: [] }>();

const tooltip = computed(
  () =>
    [props.keys ? withKey(props.name, props.keys) : null, props.finished?.text].filter(Boolean).join(' · ') ||
    undefined,
);
</script>

<template>
  <button
    type="button"
    class="link"
    :class="[{ active, finished: finished !== undefined }, drop]"
    :data-view-id="viewId"
    :aria-current="active ? 'page' : undefined"
    :title="tooltip"
    @click="$emit('select')"
  >
    <span class="glyph" :class="`tone-${tone ?? 'mute'}`"
      ><Icon :name="icon" :size="VIEW_ICON_SIZE" :filled="filled"
    /></span>
    <span class="name">{{ name }}</span>
    <Icon
      v-if="finished"
      :name="finished.state === 'done' ? 'tick' : 'trash'"
      size="xs"
      class="finished-icon"
      :aria-label="finished.text"
    />
    <span v-if="repairNote" class="repair" :title="needsRepairText(repairNote)" aria-label="needs repair" />
    <Icon v-if="drop === 'blocked'" name="blocked" size="s" class="blocked-icon" aria-label="can’t drop here" />
    <span v-else-if="count" class="count">{{ count }}</span>
  </button>
</template>

<style scoped>
.link {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  height: max(var(--sidebar-link-h), var(--press-min)); /* [UI-32] a finger's press under one (L3, B-78) */
  padding: 0 var(--space-2);
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: var(--text-ui);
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
  font-weight: var(--weight-strong);
}

.name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* [VIEW-17] A view whose task is done or in the Trash. */
.link.finished .name,
.finished-icon {
  color: var(--mute);
}

.repair {
  width: var(--status-dot);
  height: var(--status-dot);
  border-radius: 50%;
  background: var(--red);
}

.count {
  font-size: var(--text-count);
  color: var(--mute);
}

/* ui.md → Deviations: muted text on --nav-sel falls below 4.5:1 in the light theme. */
.link.active .count {
  color: var(--ink);
}

.glyph {
  display: flex;
}
</style>
