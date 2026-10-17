<script setup lang="ts">
// [UI-65] Settings → Tags: every tag and a panel for the selected one, like Settings → Views
// ([UI-58]). Rename (into an existing tag: merge), delete, and show its tasks (ADR 038).
import { deleteTagTitle, tagUsageText } from '@cinnabar/core';
import { normalizeTag } from '@cinnabar/filter';
import { computed } from 'vue';
import { useDraft } from '../logic/draft';
import ConfirmButton from './ConfirmButton.vue';
import Icon from './Icon.vue';
import SettingsBox from './SettingsBox.vue';
import SettingsList from './SettingsList.vue';
import SettingsPanel from './SettingsPanel.vue';

/** One tag: how many tasks outside the Trash have it, and how many of those are done. */
export interface SettingsTag {
  tag: string;
  tasks: number;
  done: number;
}

const props = defineProps<{
  tags: readonly SettingsTag[];
  selected: string | null;
  /** The views whose filter or drop rules mention the selected tag. */
  views: readonly string[];
  /** Why the last rename failed. */
  error: string | null;
}>();
const emit = defineEmits<{
  select: [tag: string];
  /** `merge`: the button said "Merge into", so merging is what was chosen (ADR 077, R10). */
  rename: [from: string, to: string, merge: boolean];
  show: [tag: string];
}>();

const current = computed(() => props.tags.find((t) => t.tag === props.selected) ?? null); // [UI-74] the app keeps it on the list

// The rename field starts with the name; choosing another tag starts it again, dropping what was typed: Rename
// saves it, never a change of tag (`useDraft` without a save, R-79).
const draft = useDraft({ source: () => current.value?.tag ?? '', key: () => current.value?.tag });
const target = computed(() => normalizeTag(draft.text.value));
/** Renaming into another existing tag merges them. */
const mergesInto = computed(() => (target.value !== current.value?.tag && props.tags.some((t) => t.tag === target.value) ? target.value : null));
const canRename = computed(() => target.value !== '' && target.value !== current.value?.tag);
function rename() {
  if (current.value && canRename.value) emit('rename', current.value.tag, draft.text.value, mergesInto.value !== null);
}
</script>

<template>
  <div class="settings-tags">
    <SettingsList label="Tags" :selected="current?.tag ?? null">
      <p v-if="!tags.length" class="empty">No tags yet. Select a task and press # to add one.</p>
      <button
        v-for="t in tags" :key="t.tag" type="button" class="item" :class="{ active: t.tag === current?.tag }" :data-tag="t.tag"
        :aria-current="t.tag === current?.tag ? 'true' : undefined" @click="emit('select', t.tag)"
      >
        <span class="name">#{{ t.tag }}</span>
        <span class="count">{{ t.tasks }}</span>
      </button>
    </SettingsList>

    <SettingsPanel v-if="current" label="Tag" eyebrow="Tag">
      <h2 class="title">#{{ current.tag }}</h2>
      <div class="usage">
        {{ tagUsageText(current) }}
        <button type="button" class="button" @click="emit('show', current.tag)"><Icon name="search" :size="14" />Show tasks</button>
      </div>
      <div>
        <div class="label">Used in views</div>
        <div v-if="views.length" class="views">
          <span v-for="v in views" :key="v" class="view">{{ v }}</span>
        </div>
        <div v-else class="none">No view mentions it.</div>
      </div>

      <div class="boxes">
        <SettingsBox title="Rename" grow>
          <p>On every task that has it, the Trash included. Views keep the old name<template v-if="views.length">: edit them afterwards</template>.</p>
          <form class="rename" @submit.prevent="rename">
            <span class="hash">#</span>
            <input v-model="draft.text.value" class="field" aria-label="New name" spellcheck="false" autocomplete="off" />
            <button type="submit" class="button strong" :disabled="!canRename">{{ mergesInto ? `Merge into #${mergesInto}` : 'Rename' }}</button>
          </form>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </SettingsBox>
        <SettingsBox title="Delete tag">
          <p>Removes it from every task that has it, not the tasks. Can be undone.</p>
          <template #action><ConfirmButton command="tag.delete" label="Delete…" :armed-label="deleteTagTitle(current.tag, current.tasks)" :subject="current.tag" :args="{ tag: current.tag }" /></template>
        </SettingsBox>
      </div>
    </SettingsPanel>
  </div>
</template>

<style scoped>
.settings-tags {
  display: flex;
  height: 100%;
  min-height: 0;
}

.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--acc);
}

.count {
  flex-shrink: 0;
  font-size: var(--text-note);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--mute);
}

.title {
  color: var(--acc); /* a tag's name, as tags are shown elsewhere (ADR 106) */
  overflow-wrap: anywhere;
}

.usage {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: var(--text-body);
}

.label {
  margin-bottom: 8px;
  font-size: var(--text-note);
  color: var(--mute);
}

.views {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.view {
  padding: 6px 12px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: var(--text-ui);
}

.none {
  font-size: var(--text-ui);
  color: var(--mute);
}

.button {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  color: var(--ink);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}

.button.strong {
  font-weight: 600;
}

.button:disabled {
  color: var(--mute);
  cursor: default;
}

.boxes {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rename {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.hash {
  color: var(--acc);
}

.field {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--ink);
  font: inherit;
}

.error {
  color: var(--red);
}

</style>
