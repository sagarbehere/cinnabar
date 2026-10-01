<script setup lang="ts">
import { computed } from 'vue';
import Icon, { type IconName } from './Icon.vue';

const props = defineProps<{
  name: string; icon: IconName; tone?: string | undefined; count?: number | undefined; active: boolean; filled?: boolean | undefined;
  needsRepair?: boolean | undefined;
  /** [PROP-12] Why it needs repair, for the tooltip. */
  repairNote?: string | undefined;
  /** [VIEW-17] The task the view follows is done, or in the Trash: the view is shown muted. */
  finished?: { state: 'done' | 'trash'; title: string } | undefined;
  /** [UI-19] While a task is dragged: a drop target, not one, or the one under the pointer. */
  drop?: 'target' | 'blocked' | 'over' | undefined;
  viewId?: string | undefined;
  /** [UI-61] Its ⌘1–9 key, for the tooltip. */
  keys?: string | undefined;
}>();
defineEmits<{ select: [] }>();

const finishedText = computed(() =>
  props.finished ? `“${props.finished.title}” ${props.finished.state === 'done' ? 'is done' : 'is in the Trash'}` : undefined);
const tooltip = computed(() => [props.keys ? `${props.name} (${props.keys})` : null, finishedText.value].filter(Boolean).join(' · ') || undefined);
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
    <span class="glyph" :class="tone"><Icon :name="icon" :size="17" :filled="filled" /></span>
    <span class="name">{{ name }}</span>
    <Icon v-if="finished" :name="finished.state === 'done' ? 'tick' : 'trash'" :size="13" class="finished-icon" :aria-label="finishedText" />
    <span v-if="needsRepair" class="repair" :title="`Needs repair: ${repairNote ?? 'it refers to a property that was deleted'}`" aria-label="needs repair" />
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

/* [VIEW-17] A view whose task is done or in the Trash. */
.link.finished .name,
.finished-icon {
  color: var(--mute);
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
