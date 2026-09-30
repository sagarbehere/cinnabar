<script setup lang="ts">
// [UI-58] Settings → Views: a list of every view and a panel for the selected one, like
// Settings → Properties ([PROP-19]).
import { computed, nextTick, ref, watch } from 'vue';
import Icon from './Icon.vue';

/** One view in the list. */
export interface SettingsView {
  id: string;
  name: string;
  /** The filter as the header's pill shows it. */
  summary: string;
  builtin: boolean;
  pinned: boolean;
  /** Where it sits in the sidebar: "in the “Projects” group", "⌘2". */
  where?: string | undefined;
}
/** Each sidebar group of your views, then the built-in ones. */
export interface SettingsViewGroup {
  name: string;
  /** The built-in views' group. */
  builtin?: boolean | undefined;
  views: SettingsView[];
}

const props = defineProps<{ views: SettingsViewGroup[]; selectedId: string | null }>();
const emit = defineEmits<{
  select: [id: string];
  new: [];
  edit: [id: string];
  pin: [id: string, pinned: boolean];
  reset: [id: string];
  delete: [id: string];
  restore: [];
}>();

const yours = computed(() => props.views.filter((g) => !g.builtin));
const builtins = computed(() => props.views.filter((g) => g.builtin).flatMap((g) => g.views));
const all = computed(() => props.views.flatMap((g) => g.views));
/** The selected view, or the first one when none is (or the selected one went). */
const selected = computed(() => all.value.find((v) => v.id === props.selectedId) ?? all.value[0] ?? null);

// Reset and Delete ask once more; moving to another view forgets that.
const confirming = ref<'reset' | 'delete' | null>(null);
watch(() => selected.value?.id, () => (confirming.value = null));

const list = ref<HTMLElement>();
/** `↑ ↓` move through the list; focus follows, so the keys keep working. */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const ids = all.value.map((v) => v.id);
  const i = selected.value ? ids.indexOf(selected.value.id) : -1;
  const next = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
  if (!next) return;
  emit('select', next);
  void nextTick(() => list.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus());
}
</script>

<template>
  <div class="settings-views">
    <nav ref="list" class="list" aria-label="Views" @keydown="onKey">
      <div class="section">Yours</div>
      <p v-if="!yours.length" class="empty">Views you make appear here: “New view” in the sidebar, or “Pin as view” on a task.</p>
      <template v-for="g in yours" :key="g.name">
        <div class="sub">{{ g.name }}</div>
        <button
          v-for="v in g.views" :key="v.id" type="button" class="item" :class="{ active: v.id === selected?.id }" :data-id="v.id"
          :aria-current="v.id === selected?.id ? 'true' : undefined" @click="emit('select', v.id)"
        >
          <span class="name">{{ v.name }}</span><span v-if="!v.pinned" class="off">not in sidebar</span>
        </button>
      </template>
      <button type="button" class="link" @click="emit('new')"><Icon name="plus" :size="16" />New view</button>
      <div class="section">Built-in</div>
      <button
        v-for="v in builtins" :key="v.id" type="button" class="item" :class="{ active: v.id === selected?.id }" :data-id="v.id"
        :aria-current="v.id === selected?.id ? 'true' : undefined" @click="emit('select', v.id)"
      >
        <span class="name">{{ v.name }}</span><span v-if="!v.pinned" class="off">not in sidebar</span>
      </button>
      <!-- [VIEW-02] Built-in views can be deleted; this brings them back. -->
      <button type="button" class="link" @click="emit('restore')">↺ Restore built-in views</button>
    </nav>

    <section v-if="selected" class="panel" aria-label="View">
      <div class="eyebrow">{{ selected.builtin ? 'Built-in view' : 'Your view' }}</div>
      <h2 class="title">{{ selected.name }}</h2>
      <div>
        <div class="label">Shows</div>
        <div class="filter">{{ selected.summary }}</div>
      </div>
      <label class="pin">
        <input
          type="checkbox" role="switch" class="switch" :checked="selected.pinned" :aria-label="`${selected.name} in sidebar`"
          @change="emit('pin', selected.id, ($event.target as HTMLInputElement).checked)"
        />
        <span>In sidebar</span>
        <span v-if="selected.pinned && selected.where" class="where">{{ selected.where }}</span>
      </label>
      <button type="button" class="button" @click="emit('edit', selected.id)">Edit view…</button>

      <div class="boxes">
        <div v-if="selected.builtin" class="box">
          <div>
            <strong>Reset view</strong>
            <p>Puts back the filter, sort and display the app first gave it.</p>
          </div>
          <button v-if="confirming !== 'reset'" type="button" class="button" @click="confirming = 'reset'">Reset…</button>
          <button v-else type="button" class="button strong" @click="(confirming = null), emit('reset', selected.id)">Reset {{ selected.name }}</button>
        </div>
        <div class="box">
          <div>
            <strong>Delete view</strong>
            <p>Deletes the view, not its tasks. Can be undone<template v-if="selected.builtin">; “Restore built-in views” brings it back</template>.</p>
          </div>
          <button v-if="confirming !== 'delete'" type="button" class="delete" @click="confirming = 'delete'">Delete…</button>
          <button v-else type="button" class="delete confirm" @click="(confirming = null), emit('delete', selected.id)">Delete {{ selected.name }}</button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.settings-views {
  display: flex;
  height: 100%;
  min-height: 0;
}

.list {
  width: 262px;
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 8px 16px 24px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.section {
  padding: 18px 12px 8px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.sub {
  padding: 10px 12px 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--mute);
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
  justify-content: space-between;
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
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.off {
  flex-shrink: 0;
  font-size: 12.5px;
  font-weight: 400;
  color: var(--mute);
}

.link {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  cursor: pointer;
}

.panel {
  flex: 1;
  min-width: 0;
  max-width: 760px;
  box-sizing: border-box;
  padding: 8px 40px 32px;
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
}

.label {
  margin-bottom: 8px;
  font-size: 13px;
  color: var(--mute);
}

.filter {
  display: inline-block;
  padding: 8px 12px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-size: 14px;
}

.pin {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 15px;
  cursor: pointer;
}

.where {
  font-size: 13px;
  color: var(--mute);
}

.switch {
  appearance: none;
  position: relative;
  width: 40px;
  height: 22px;
  margin: 0;
  border-radius: 11px;
  background: var(--line);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--bg);
  transition: left 0.12s;
}

.switch:checked {
  background: var(--acc);
}

.switch:checked::after {
  left: 21px;
}

.button {
  align-self: flex-start;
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

.box .button {
  align-self: center;
}

.box p {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--mute);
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
