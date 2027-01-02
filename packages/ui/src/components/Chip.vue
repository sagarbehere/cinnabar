<script setup lang="ts">
import { computed } from 'vue';
import { chipTitle, chipTone, progressShare, type Chip } from '../logic/format';
import { useCommand } from '../logic/key-hints';
import { useMinute } from '../logic/minute';
import Icon from './Icon.vue';

const props = defineProps<{
  chip: Chip;
  /** [UI-24] [UI-66] A tag drawn as text, not a link: a row's under a finger (the phone, D79; an iPad, B-78), where a tap on it is the row's. */
  plain?: boolean | undefined;
}>();
const { run } = useCommand(); // [UI-66] ADR 164: a tag chip runs tag.show itself
const minute = useMinute();
/** [UI-99] [UI-100] Only a chip that turns red at a minute reads the minute, so only it is redrawn as the minute moves. */
const tone = computed(() => (props.chip.redFrom === undefined ? props.chip.tone : chipTone(props.chip, minute.value)));
/** [UI-10] ADR 262: a progress chip's bar, filled with the share done. */
const share = computed(() =>
  props.chip.counts?.kind === 'progress' ? progressShare(props.chip.counts.progress) : undefined,
);
</script>

<template>
  <!-- [UI-10] Open subtasks at all levels: a plain number; the full meaning is in the tooltip and for screen readers. -->
  <span v-if="chip.kind === 'open'" class="count" :title="chip.label"
    ><span aria-hidden="true">{{ chip.text }}</span
    ><span class="visually-hidden">{{ chip.label }}</span></span
  >
  <!-- [UI-10] ADR 262: progress, "4/9" with a small bar before it filling with the share done; the words as the count's. -->
  <span v-else-if="chip.kind === 'progress'" class="progress" :title="chip.label"
    ><span class="bar" aria-hidden="true"><span class="fill" :style="{ inlineSize: share }"></span></span
    ><span class="done" aria-hidden="true">{{ chip.text }}</span
    ><span class="visually-hidden">{{ chip.label }}</span></span
  >
  <span v-else-if="chip.kind === 'tag' && plain" class="tag">{{ chip.text }}</span>
  <!-- [UI-66] A link to the tag's tasks. The click stops here: it doesn't select the row or open the task. -->
  <button
    v-else-if="chip.kind === 'tag'"
    type="button"
    tabindex="-1"
    class="tag text-button"
    :title="chip.label"
    @click.stop="chip.tag !== undefined && run('tag.show', { args: { tag: chip.tag } })"
    @dblclick.stop
  >
    {{ chip.text }}
  </button>
  <span
    v-else-if="chip.kind === 'deadline'"
    class="deadline"
    :class="{ red: chip.tone === 'red', inherited: chip.inherited }"
    :title="chipTitle(chip)"
  >
    <Icon name="flag" size="xs" :stroke="2" />{{ chip.text }}
  </span>
  <!-- [PROP-13] ADR 190: a built-in field's chip is its icon alone; its words ("Has notes") are its tooltip and name -->
  <span
    v-else-if="chip.kind === 'builtin' && chip.icon"
    class="icon-chip"
    :class="{ muted: chip.tone === 'muted' }"
    role="img"
    :title="chip.label"
    :aria-label="chip.label"
    ><Icon :name="chip.icon" size="xs"
  /></span>
  <span
    v-else
    class="chip"
    :class="{ red: tone === 'red', muted: tone === 'muted', inherited: chip.inherited }"
    :title="chipTitle(chip)"
    >{{ chip.text }}</span
  >
</template>

<style scoped>
.icon-chip {
  display: inline-flex;
  align-items: center;
  color: var(--mute);
}

.count {
  min-width: var(--chip-count-min);
  font-size: var(--text-chip);
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--mute);
  white-space: nowrap;
}

.progress {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-chip);
  color: var(--mute);
  white-space: nowrap;
}

.progress .bar {
  inline-size: var(--progress-width);
  block-size: var(--progress-height);
  border-radius: var(--radius-pill);
  background: var(--progress-track);
  overflow: hidden;
}

.progress .fill {
  display: block;
  block-size: 100%;
  background: var(--progress-fill);
}

.progress .done {
  min-inline-size: var(--progress-text-min);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.chip {
  max-width: var(--chip-max-w); /* [UI-75] a long value is cut short; the pane has it all */
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: var(--text-chip);
  padding: var(--space-half) var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--chip);
  color: var(--mute);
  white-space: nowrap;
}

.chip.red {
  color: var(--red);
}

.chip.inherited,
.chip.muted,
.icon-chip.muted,
.deadline.inherited {
  opacity: 0.55;
}

.tag {
  font-size: var(--text-chip);
  color: var(--acc);
  white-space: nowrap;
}

button.tag:hover {
  text-decoration: underline;
}

.deadline {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-chip);
  white-space: nowrap;
}

.deadline.red {
  color: var(--red);
}
</style>
