<script setup lang="ts">
// [UI-65] Settings → Tags: every tag and a panel for the selected one, like Settings → Views
// ([UI-58]). Rename (into an existing tag: merge), delete, and show its tasks (ADR 038).
import { plural } from '@cinnabar/core';
import { normalizeTag, tagProblem } from '@cinnabar/filter';
import { computed, nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';

/** One tag: how many tasks outside the Trash have it, and how many of those are done. */
export interface SettingsTag {
  tag: string;
  tasks: number;
  done: number;
}

const props = defineProps<{
  tags: SettingsTag[];
  selected: string | null;
  /** The views whose filter or drop rules mention the selected tag. */
  views: string[];
  /** Why the last rename failed. */
  error: string | null;
}>();
const emit = defineEmits<{
  select: [tag: string];
  /** `merge`: the button said "Merge into", so merging is what was chosen (ADR 077, R10). */
  rename: [from: string, to: string, merge: boolean];
  delete: [tag: string];
  show: [tag: string];
}>();

const current = computed(() => props.tags.find((t) => t.tag === props.selected) ?? props.tags[0] ?? null);

// The rename field starts with the name; choosing another tag resets it, and forgets a pending delete.
const draft = ref('');
const confirming = ref(false);
watch(() => current.value?.tag, (t) => {
  draft.value = t ?? '';
  confirming.value = false;
}, { immediate: true });
const target = computed(() => normalizeTag(draft.value));
/** Renaming into another existing tag merges them. */
const mergesInto = computed(() => (target.value !== current.value?.tag && props.tags.some((t) => t.tag === target.value) ? target.value : null));
const canRename = computed(() => target.value !== '' && target.value !== current.value?.tag);
function rename() {
  if (current.value && canRename.value) emit('rename', current.value.tag, draft.value, mergesInto.value !== null);
}

const list = ref<HTMLElement>();
/** `↑ ↓` move through the list; focus follows, so the keys keep working. */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const tags = props.tags.map((t) => t.tag);
  const i = current.value ? tags.indexOf(current.value.tag) : -1;
  const next = tags[Math.max(0, Math.min(tags.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (next === undefined) return;
  emit('select', next);
  void nextTick(() => list.value?.querySelector<HTMLElement>(`[data-tag="${CSS.escape(next)}"]`)?.focus());
}
</script>

<template>
  <div class="settings-tags">
    <nav ref="list" class="list" aria-label="Tags" @keydown="onKey">
      <p v-if="!tags.length" class="empty">No tags yet. Select a task and press # to add one.</p>
      <button
        v-for="t in tags" :key="t.tag" type="button" class="item" :class="{ active: t.tag === current?.tag }" :data-tag="t.tag"
        :aria-current="t.tag === current?.tag ? 'true' : undefined" @click="emit('select', t.tag)"
      >
        <span class="name">#{{ t.tag }}</span>
        <span v-if="tagProblem(t.tag)" class="problem">contains {{ tagProblem(t.tag) }}</span>
        <span class="count">{{ t.tasks }}</span>
      </button>
    </nav>

    <section v-if="current" class="panel" aria-label="Tag">
      <div class="eyebrow">Tag</div>
      <h2 class="title">#{{ current.tag }}</h2>
      <div class="usage">
        {{ plural(current.tasks, 'task', 'tasks') }}<template v-if="current.done">, {{ current.done }} of them done</template>
        <button type="button" class="button" @click="emit('show', current.tag)"><Icon name="search" :size="14" />Show tasks</button>
      </div>
      <p v-if="tagProblem(current.tag)" class="warn">
        Tags are one word now, and this one contains {{ tagProblem(current.tag) }}. Rename it to use it as #tag in filters.
      </p>
      <div>
        <div class="label">Used in views</div>
        <div v-if="views.length" class="views">
          <span v-for="v in views" :key="v" class="view">{{ v }}</span>
        </div>
        <div v-else class="none">No view mentions it.</div>
      </div>

      <div class="boxes">
        <div class="box">
          <div class="grow">
            <strong>Rename</strong>
            <p>On every task that has it, the Trash included. Views keep the old name<template v-if="views.length">: edit them afterwards</template>.</p>
            <form class="rename" @submit.prevent="rename">
              <span class="hash">#</span>
              <input v-model="draft" class="field" aria-label="New name" spellcheck="false" autocomplete="off" />
              <button type="submit" class="button strong" :disabled="!canRename">{{ mergesInto ? `Merge into #${mergesInto}` : 'Rename' }}</button>
            </form>
            <p v-if="error" class="error" role="alert">{{ error }}</p>
          </div>
        </div>
        <div class="box">
          <div>
            <strong>Delete tag</strong>
            <p>Removes it from every task that has it, not the tasks. Can be undone.</p>
          </div>
          <button v-if="!confirming" type="button" class="delete" @click="confirming = true">Delete…</button>
          <button v-else type="button" class="delete confirm" @click="(confirming = false), emit('delete', current.tag)">
            Delete #{{ current.tag }} from {{ plural(current.tasks, 'task', 'tasks') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.settings-tags {
  display: flex;
  height: 100%;
  min-height: 0;
}

.list {
  width: 262px;
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 16px 16px 24px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.empty {
  margin: 0;
  padding: 0 12px;
  font-size: 13px;
  color: var(--mute);
}

.item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 15px;
  cursor: pointer;
}

.item.active {
  background: var(--nav-sel);
  font-weight: 600;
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

.problem {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 400;
  color: var(--red);
}

.count {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--mute);
}

.panel {
  flex: 1;
  min-width: 0;
  max-width: 760px;
  box-sizing: border-box;
  padding: 24px 40px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  overflow-y: auto;
}

.eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.title {
  margin: -12px 0 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 500;
  color: var(--acc);
  overflow-wrap: anywhere;
}

.usage {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 15px;
}

.warn {
  margin: 0;
  font-size: 13px;
  color: var(--red);
}

.label {
  margin-bottom: 8px;
  font-size: 13px;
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
  font-size: 14px;
}

.none {
  font-size: 14px;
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

.box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--pane);
}

.box p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--mute);
}

.grow {
  flex: 1;
  min-width: 0;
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

.box p.error {
  color: var(--red);
}

.delete {
  height: 36px;
  padding: 0 16px;
  border: 1px solid var(--red);
  border-radius: var(--radius-control);
  background: none;
  color: var(--red);
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.delete.confirm {
  background: var(--red);
  color: var(--pane);
}
</style>
